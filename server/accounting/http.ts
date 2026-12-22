import crypto from 'node:crypto';
import {Router,type RequestHandler,type Request,type Response} from 'express';
import type {Pool} from 'pg';
import type {User} from '../types.js';
import {AccountingError,periodValue,minor,maskedIban,textValue,uuid,encrypt,decrypt,digest,netPay,profitShareMinor,percentageMinor,isFinanceStaff,isAccountant,EXPENSES,RS_URL} from './model.js';
import {bankReadConfig,readBank} from './bank.js';
import {report,employees,tx,audit,openPeriod,assertCurrentFinanceRole,verifyBatchRecipients,reconcileBank,bankSnapshot} from './repository.js';
type AuthReq=Request&{user?:User;sessionToken?:string};
type Options={requireAuth:RequestHandler;pool:()=>Pool;verify:(password:string,hash:string|undefined)=>boolean;rateLimit:(key:string,limit:number,ms:number)=>boolean;convert:(actor:User,phone:string)=>Promise<void>;ai:(message:string,summary:unknown,lang:string)=>Promise<string>};
export function createAccountingRouter(o:Options){
 const r=Router();
 const staff=(u:User)=>u.status==='ACTIVE'&&(isFinanceStaff(u.roles)||u.roles.includes('ADMIN'));
 const handler=(mode:'self'|'finance'|'super',f:(q:AuthReq,s:Response,u:User)=>Promise<unknown>):RequestHandler=>async(q:AuthReq,s)=>{
  s.locals.runtimeSnapshotHandled=true;s.set('Cache-Control','no-store');
  const u=q.user;if(!u||!staff(u)||(mode!=='self'&&!isFinanceStaff(u.roles))||(mode==='super'&&!u.roles.includes('SUPER_ADMIN')))return s.status(403).json({code:'FORBIDDEN'});
  if(!o.rateLimit('accounting:'+u.id,180,60000))return s.status(429).json({code:'ACCOUNTING_RATE_LIMIT'});
  try{await f(q,s,u);}catch(e){if(e instanceof AccountingError)return s.status(e.status).json({code:e.code});console.warn('[MASTER_BOY] Accounting operation failed.');return s.status(503).json({code:'ACCOUNTING_STORAGE_UNAVAILABLE'});}
 };
 const route=(m:'get'|'post'|'put',p:string,mode:'self'|'finance'|'super',fn:Parameters<typeof handler>[1])=>r[m](p,o.requireAuth,handler(mode,fn));
 const failedReauth=new Map<string,{count:number,until:number}>();
 function reauth(q:AuthReq,u:User){
  const now=Date.now();for(const [id,a] of failedReauth)if(a.until<=now)failedReauth.delete(id);
  const a=failedReauth.get(u.id);if(a&&a.count>=5)throw new AccountingError('TOO_MANY_ATTEMPTS',429);
  if(typeof q.body?.password!=='string'||!o.verify(q.body.password,u.password)){failedReauth.set(u.id,{count:(a?.count??0)+1,until:a?.until??now+15*60_000});throw new AccountingError('REAUTH_REQUIRED',403);}
  failedReauth.delete(u.id);
 }
 async function getSettings(){return (await o.pool().query('SELECT paused,max_minor,tax_regime,taxpayer_code,treasury_code,rule_reference,rule_effective,pending_tax,pending_tax_digest FROM masterboy_accounting.settings WHERE singleton')).rows[0];}
 async function ownAccountRole(c:any,u:User){
  const row=(await c.query('SELECT status,roles::text[] roles FROM public.users WHERE id=$1 FOR UPDATE',[u.id])).rows[0];
  if(!row||row.status!=='ACTIVE'||!row.roles.some((x:string)=>['ADMIN','SUPER_ADMIN','ACCOUNTANT'].includes(x)))throw new AccountingError('FORBIDDEN',403);
 }
 route('get','/own-account','self',async(q,s,u)=>{
  const a=(await o.pool().query('SELECT encrypted,last4,version,verified_version FROM masterboy_accounting.accounts WHERE user_id=$1',[u.id])).rows[0];
  const vaultReady=/^[a-f0-9]{64}$/i.test(process.env.ACCOUNTING_VAULT_KEY||'');
  const details=a&&vaultReady?JSON.parse(decrypt(a.encrypted,'account:'+u.id)):null;
  s.json({last4:a?.last4??null,owner:details?.name??null,bank:details?.bank??null,version:a?.version??null,verified:!!a?.version&&a.version===a.verified_version,vaultReady});
 });
 route('put','/own-account','self',async(q,s,u)=>{
  reauth(q,u);const iban=maskedIban(q.body.iban),name=textValue(q.body.owner,160),bank=textValue(q.body.bank,100),version=crypto.randomUUID();
  const encrypted=encrypt(JSON.stringify({iban,name,bank}),'account:'+u.id);
  await tx(o.pool(),async c=>{
   await ownAccountRole(c,u);
   const a=(await c.query('SELECT version FROM masterboy_accounting.accounts WHERE user_id=$1 FOR UPDATE',[u.id])).rows[0];
   if(q.body.expectedVersion!==undefined&&(a?.version??null)!==q.body.expectedVersion)throw new AccountingError('RECIPIENT_CHANGED',409);
   await c.query(`INSERT INTO masterboy_accounting.accounts(user_id,encrypted,last4,version) VALUES($1,$2,$3,$4)
    ON CONFLICT(user_id) DO UPDATE SET encrypted=EXCLUDED.encrypted,last4=EXCLUDED.last4,version=EXCLUDED.version,verified_version=NULL,verified_by=NULL,updated_at=now()`,[u.id,encrypted,iban.slice(-4),version]);
   await audit(c,u.id,'ACCOUNT_CHANGED',u.id);
  });s.json({last4:iban.slice(-4),owner:name,bank,version,verified:false,vaultReady:true});
 });
 route('post','/own-account/delete','self',async(q,s,u)=>{
  reauth(q,u);const version=uuid(q.body.version);
  await tx(o.pool(),async c=>{
   await ownAccountRole(c,u);
   const result=await c.query('DELETE FROM masterboy_accounting.accounts WHERE user_id=$1 AND version=$2',[u.id,version]);
   if(result.rowCount!==1)throw new AccountingError('RECIPIENT_CHANGED',409);
   await audit(c,u.id,'ACCOUNT_REMOVED',u.id);
  });s.json({last4:null,owner:null,bank:null,version:null,verified:false,vaultReady:/^[a-f0-9]{64}$/i.test(process.env.ACCOUNTING_VAULT_KEY||'')});
 });
 route('get','/employees','finance',async(_q,s)=>s.json(await employees(o.pool())));
 route('post','/employees/:id/account-review','finance',async(q,s,u)=>{
  reauth(q,u);const id=q.params.id;
  const a=(await o.pool().query('SELECT encrypted,version FROM masterboy_accounting.accounts WHERE user_id=$1',[id])).rows[0];
  if(!a||!(await employees(o.pool())).some(e=>e.id===id))throw new AccountingError('ACCOUNT_MISSING',404);
  await audit(o.pool(),u.id,'ACCOUNT_REVIEW',id);
  s.json({...JSON.parse(decrypt(a.encrypted,'account:'+id)),version:a.version});
 });
 route('post','/employees/:id/verify-account','finance',async(q,s,u)=>{
  reauth(q,u);const id=q.params.id,version=uuid(q.body.version);
  if(id===u.id)throw new AccountingError('INDEPENDENT_APPROVAL_REQUIRED',403);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);const row=(await employees(c)).find(e=>e.id===id);if(!row)throw new AccountingError('ACCOUNT_MISSING',404);
   if(row.role==='ACCOUNTANT'&&!u.roles.includes('SUPER_ADMIN'))throw new AccountingError('SUPER_APPROVAL_REQUIRED',403);
   const result=await c.query('UPDATE masterboy_accounting.accounts SET verified_version=version,verified_by=$3 WHERE user_id=$1 AND version=$2',[id,version,u.id]);
   if(result.rowCount!==1)throw new AccountingError('RECIPIENT_CHANGED',409);await audit(c,u.id,'ACCOUNT_VERIFIED',id);
  });s.json({success:true});
 });
 route('post','/convert-admin','super',async(q,s,u)=>{reauth(q,u);await o.convert(u,textValue(q.body.phone,32));s.json({success:true});});
 route('get','/report','finance',async(q,s)=>s.json(await report(o.pool(),periodValue(q.query.period))));
 route('get','/bank-statement','finance',async(q,s,u)=>{const cfg=bankReadConfig();if(!cfg)throw new AccountingError('BANK_API_NOT_CONFIGURED',503);const p=periodValue(q.query.period);if(!o.rateLimit('accounting-bank:'+digest(cfg.iban),1,60000))throw new AccountingError('BANK_READ_RATE_LIMIT',429);const result=await readBank(cfg,p);
   const rec=await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await openPeriod(c,p);const earlier=(await c.query("SELECT period,payload FROM masterboy_accounting.bank_snapshots ORDER BY period LIMIT 1")).rows[0];if(earlier&&earlier.payload.accountFingerprint!==result.accountFingerprint)throw new AccountingError('BANK_ACCOUNT_CHANGED',409);if((await c.query("SELECT 1 FROM masterboy_accounting.periods WHERE state='CLOSED' AND period>$1",[p])).rows.length)throw new AccountingError('PERIOD_ORDER_REQUIRED',409);await c.query("INSERT INTO masterboy_accounting.bank_snapshots(period,payload,digest) VALUES($1,$2,$3) ON CONFLICT(period) DO UPDATE SET payload=EXCLUDED.payload,digest=EXCLUDED.digest,fetched_at=now()",[p,JSON.stringify(result),digest(result)]);await audit(c,u.id,'BANK_STATEMENT_READ',p);return reconcileBank(c,p,result);});s.json(rec);});
 route('get','/reconciliation','finance',async(q,s)=>s.json(await bankSnapshot(o.pool(),periodValue(q.query.period))));
 route('get','/settings','finance',async(_q,s)=>{const cfg=await getSettings();const rs=(await o.pool().query('SELECT encrypted FROM masterboy_accounting.rs_secret WHERE singleton')).rows[0];s.json({...cfg,simulationEnabled:process.env.NODE_ENV!=='production'&&process.env.MB_ACCOUNTING_SIMULATION==='true',realTransfersEnabled:false,rsUrl:RS_URL,rsPasswordSaved:!!rs,rsVersion:rs?digest(rs.encrypted):null});});
 route('put','/settings','super',async(q,s,u)=>{
  reauth(q,u);const paused=q.body.paused;if(typeof paused!=='boolean')throw new AccountingError('INVALID_SWITCH');
  const cap=minor(q.body.maxMinor,true);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id,true);await c.query('UPDATE masterboy_accounting.settings SET paused=$1,max_minor=$2,changed_at=now() WHERE singleton',[paused,cap]);await audit(c,u.id,'PAYOUT_SWITCH','settings')});s.json({success:true,realTransfersEnabled:false});
 });
 function taxInput(body:any){
  const {taxRegime,taxpayerCode,treasuryCode,ruleReference,ruleEffective}=body||{};
  if(!['UNVERIFIED','SMALL_BUSINESS','GENERAL','OTHER'].includes(taxRegime)||typeof taxpayerCode!=='string'||!/^\d{9,11}$/.test(taxpayerCode)||typeof treasuryCode!=='string'||!/^\d{9}$/.test(treasuryCode)||typeof ruleEffective!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(ruleEffective))throw new AccountingError('INVALID_TAX_SETTINGS');
  return {taxRegime,taxpayerCode,treasuryCode,ruleReference:textValue(ruleReference),ruleEffective};
 }
 route('put','/tax-settings/propose','finance',async(q,s,u)=>{
  reauth(q,u);const draft=taxInput(q.body);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await c.query('UPDATE masterboy_accounting.settings SET pending_tax=$1,pending_tax_digest=$2,pending_tax_actor=$3,changed_at=now() WHERE singleton',[JSON.stringify(draft),digest(draft),u.id]);await audit(c,u.id,'TAX_SETTINGS_PROPOSED','settings')});s.json({success:true,digest:digest(draft)});
 });
 route('put','/tax-settings','super',async(q,s,u)=>{
  reauth(q,u);const draft=taxInput(q.body);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id,true);await c.query('UPDATE masterboy_accounting.settings SET tax_regime=$1,taxpayer_code=$2,treasury_code=$3,rule_reference=$4,rule_effective=$5,confirmed_by=$6,pending_tax=NULL,pending_tax_digest=NULL,pending_tax_actor=NULL,changed_at=now() WHERE singleton',[draft.taxRegime,draft.taxpayerCode,draft.treasuryCode,draft.ruleReference,draft.ruleEffective,u.id]);await audit(c,u.id,'TAX_SETTINGS','settings')});s.json({success:true});
 });
 route('post','/tax-settings/approve','super',async(q,s,u)=>{
  reauth(q,u);await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id,true);const row=(await c.query('SELECT pending_tax,pending_tax_digest,pending_tax_actor FROM masterboy_accounting.settings WHERE singleton FOR UPDATE')).rows[0];if(!row?.pending_tax||row.pending_tax_digest!==q.body.digest||digest(row.pending_tax)!==row.pending_tax_digest||row.pending_tax_actor===u.id)throw new AccountingError('TAX_SETTINGS_CHANGED',409);
   const d=taxInput(row.pending_tax);await c.query('UPDATE masterboy_accounting.settings SET tax_regime=$1,taxpayer_code=$2,treasury_code=$3,rule_reference=$4,rule_effective=$5,confirmed_by=$6,pending_tax=NULL,pending_tax_digest=NULL,pending_tax_actor=NULL,changed_at=now() WHERE singleton',[d.taxRegime,d.taxpayerCode,d.treasuryCode,d.ruleReference,d.ruleEffective,u.id]);await audit(c,u.id,'TAX_SETTINGS_APPROVED','settings');
  });s.json({success:true});
 });
 route('put','/rs-secret','finance',async(q,s,u)=>{
  reauth(q,u);const secret=textValue(q.body.rsPassword,1024);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await c.query('SELECT singleton FROM masterboy_accounting.settings WHERE singleton FOR UPDATE');const prior=(await c.query('SELECT encrypted FROM masterboy_accounting.rs_secret WHERE singleton')).rows[0];if(q.body.expectedVersion!==undefined&&(prior?digest(prior.encrypted):null)!==q.body.expectedVersion)throw new AccountingError('RS_SECRET_CHANGED',409);await c.query('INSERT INTO masterboy_accounting.rs_secret(singleton,encrypted) VALUES(true,$1) ON CONFLICT(singleton) DO UPDATE SET encrypted=EXCLUDED.encrypted,updated_at=now()',[encrypt(secret,'rs-secret')]);await audit(c,u.id,'RS_SECRET_SAVED','rs')});s.json({saved:true});
 });
 route('post','/rs-secret/delete','finance',async(q,s,u)=>{
  reauth(q,u);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await c.query('SELECT singleton FROM masterboy_accounting.settings WHERE singleton FOR UPDATE');const prior=(await c.query('SELECT encrypted FROM masterboy_accounting.rs_secret WHERE singleton')).rows[0];if(!prior||q.body.version!==digest(prior.encrypted))throw new AccountingError('RS_SECRET_CHANGED',409);const removed=await c.query('DELETE FROM masterboy_accounting.rs_secret WHERE singleton');if(removed.rowCount!==1)throw new AccountingError('RS_SECRET_NOT_SAVED',404);await audit(c,u.id,'RS_SECRET_REMOVED','rs')});s.json({saved:false});
 });
 route('post','/rs-secret/reveal','finance',async(q,s,u)=>{reauth(q,u);const row=(await o.pool().query('SELECT encrypted FROM masterboy_accounting.rs_secret WHERE singleton')).rows[0];if(!row)throw new AccountingError('RS_SECRET_NOT_SAVED',404);await audit(o.pool(),u.id,'RS_SECRET_REVEALED','rs');s.json({password:decrypt(row.encrypted,'rs-secret')});});
 route('post','/documents','finance',async(q,s,u)=>{
  const period=periodValue(q.body.period),filename=textValue(q.body.filename,150),mime=q.body.mime,data=q.body.data;
  if(!['application/pdf','image/jpeg','image/png','text/csv'].includes(mime)||typeof data!=='string'||data.length>2_000_000||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw new AccountingError('INVALID_DOCUMENT');
  const buf=Buffer.from(data,'base64');if(!buf.length||buf.length>1_500_000)throw new AccountingError('INVALID_DOCUMENT');
  if(mime==='application/pdf'&&!buf.subarray(0,5).equals(Buffer.from('%PDF-'))||mime==='image/jpeg'&&!(buf[0]===255&&buf[1]===216)||mime==='image/png'&&!buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw new AccountingError('INVALID_DOCUMENT');
  const id=crypto.randomUUID();await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await openPeriod(c,period);await c.query('INSERT INTO masterboy_accounting.documents(id,filename,mime,encrypted,sha256,actor,period) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,filename,mime,encrypt(buf.toString('base64'),'document:'+id),crypto.createHash('sha256').update(buf).digest('hex'),u.id,period]);await audit(c,u.id,'DOCUMENT_ADDED',id)});s.json({id,filename});
 });
 route('get','/documents','finance',async(_q,s)=>s.json((await o.pool().query('SELECT id,filename,mime,period,reviewed_by,review_note,created_at FROM masterboy_accounting.documents ORDER BY created_at DESC LIMIT 200')).rows));
 route('post','/documents/:id/review','super',async(q,s,u)=>{reauth(q,u);const id=uuid(q.params.id),note=textValue(q.body.note);await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id,true);const doc=(await c.query('SELECT period,actor FROM masterboy_accounting.documents WHERE id=$1',[id])).rows[0];if(!doc||doc.actor===u.id)throw new AccountingError('INDEPENDENT_APPROVAL_REQUIRED',403);await openPeriod(c,doc.period);await c.query('UPDATE masterboy_accounting.documents SET review_note=$2,reviewed_by=$3 WHERE id=$1',[id,note,u.id]);await audit(c,u.id,'DOCUMENT_REVIEWED',id);});s.json({success:true});});
 route('post','/documents/:id/download','finance',async(q,s,u)=>{reauth(q,u);const id=uuid(q.params.id),row=(await o.pool().query('SELECT filename,mime,encrypted,sha256 FROM masterboy_accounting.documents WHERE id=$1',[id])).rows[0];if(!row)throw new AccountingError('DOCUMENT_MISSING',404);const data=decrypt(row.encrypted,'document:'+id);if(crypto.createHash('sha256').update(Buffer.from(data,'base64')).digest('hex')!==row.sha256)throw new AccountingError('DOCUMENT_INTEGRITY',409);await audit(o.pool(),u.id,'DOCUMENT_READ',id);s.json({filename:row.filename,mime:row.mime,data});});
 route('get','/ledger-timeline','finance',async(q,s)=>{
  const group=q.query.group,year=q.query.year;
  if(!['day','month','quarter','year'].includes(String(group))||typeof year!=='string'||!/^20\d{2}$/.test(year))throw new AccountingError('INVALID_REPORT_RANGE');
  const rows=(await o.pool().query(`SELECT date_trunc($1,date::timestamp)::date AS period,
  coalesce(sum(amount_minor) FILTER(WHERE credit='REVENUE'),0)-coalesce(sum(amount_minor) FILTER(WHERE debit='REVENUE'),0) AS revenue_minor,
  coalesce(sum(amount_minor) FILTER(WHERE debit='EXPENSE'),0)-coalesce(sum(amount_minor) FILTER(WHERE credit='EXPENSE'),0) AS expense_minor,
  coalesce(sum(amount_minor) FILTER(WHERE debit='BANK'),0) AS cash_in_minor,
  coalesce(sum(amount_minor) FILTER(WHERE credit='BANK'),0) AS cash_out_minor
  FROM masterboy_accounting.entries WHERE date >= $2::date AND date < $3::date GROUP BY 1 ORDER BY 1`,[group,year+'-01-01',(Number(year)+1)+'-01-01'])).rows;
  s.json(rows);
 });
 route('get','/entries','finance',async(q,s)=>{const p=periodValue(q.query.period);s.json((await o.pool().query('SELECT id,date,category,debit,credit,amount_minor,description,source_key,document_id,created_at FROM masterboy_accounting.entries WHERE period=$1 ORDER BY date,created_at LIMIT 1000',[p])).rows);});
 route('post','/entries','finance',async(q,s,u)=>{
  const p=periodValue(q.body.period),date=q.body.date,category=q.body.category,amount=minor(q.body.amountMinor),type=q.body.type,doc=q.body.documentId?uuid(q.body.documentId):null;
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date.slice(0,7)!==p||!doc)throw new AccountingError('EVIDENCE_REQUIRED');
  const pairs:Record<string,[string,string]>={EXPENSE_PAID:['EXPENSE','BANK'],EXPENSE_ACCRUED:['EXPENSE','PAYABLE'],PAYABLE_SETTLED:['PAYABLE','BANK'],REVENUE_PAID:['BANK','REVENUE'],REVENUE_ACCRUED:['RECEIVABLE','REVENUE'],RECEIVABLE_SETTLED:['BANK','RECEIVABLE'],REFUND:['REVENUE','BANK'],EXPENSE_REVERSAL:['BANK','EXPENSE'],OWNER_DRAW:['EQUITY','BANK'],OWNER_CONTRIBUTION:['BANK','EQUITY'],DEFERRED_RECEIPT:['BANK','DEFERRED_REVENUE'],REVENUE_RECOGNITION:['DEFERRED_REVENUE','REVENUE']};
  if(!Object.hasOwn(pairs,type)||!([...EXPENSES,'REGISTRATION','TOP15','COLOR','REVENUE','OWNER_DRAW','OWNER_CONTRIBUTION'] as string[]).includes(category))throw new AccountingError('INVALID_ENTRY');
  const [debit,credit]=pairs[type],key=textValue(q.body.sourceKey,160),description=textValue(q.body.description),id=crypto.randomUUID();
  if(key.startsWith('obligation:')||key.startsWith('correction:'))throw new AccountingError('INVALID_ENTRY');
  if((debit==='BANK'||credit==='BANK')!==key.startsWith('bank:'))throw new AccountingError('BANK_REFERENCE_REQUIRED',409);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await openPeriod(c,p);if(key.startsWith('bank:')){const b=await bankSnapshot(c,p);const x=b?.rows.find((x:any)=>'bank:'+x.entryId===key);if(!b?.complete||!b.balancesVerified||!x||x.entryDate!==date||(debit==='BANK'?x.creditMinor!==amount||x.debitMinor!==0:x.debitMinor!==amount||x.creditMinor!==0))throw new AccountingError('BANK_REFERENCE_MISMATCH',409);}await c.query('INSERT INTO masterboy_accounting.entries(id,period,date,category,debit,credit,amount_minor,description,source_key,document_id,actor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[id,p,date,category,debit,credit,amount,description,key,doc,u.id]);await audit(c,u.id,'JOURNAL_ENTRY',id)}).catch(e=>{if(e?.code==='23505')throw new AccountingError('DUPLICATE_SOURCE',409);throw e;});s.status(201).json({id});
 });
 // Append-only reclassification: the original BANK line never changes. Correct
 // the other side with an evidence-linked, independently approved entry.
 route('get','/corrections','finance',async(q,s)=>s.json((await o.pool().query("SELECT id,original_id,period,replacement_account,reason,actor,approved_by FROM masterboy_accounting.corrections WHERE period=$1 ORDER BY created_at",[periodValue(q.query.period)])).rows));
 route('post','/corrections','finance',async(q,s,u)=>{
  const p=periodValue(q.body.period),originalId=uuid(q.body.originalId),doc=uuid(q.body.documentId),replacement=textValue(q.body.replacementAccount,40),reason=textValue(q.body.reason);
  if(!['REVENUE','EXPENSE','RECEIVABLE','PAYABLE','DEFERRED_REVENUE','EQUITY'].includes(replacement))throw new AccountingError('INVALID_ENTRY');
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await openPeriod(c,p);const original=(await c.query("SELECT * FROM masterboy_accounting.entries WHERE id=$1",[originalId])).rows[0];if(!original||original.period>p||!['BANK'].includes(original.debit)&&!['BANK'].includes(original.credit)||replacement===(original.debit==='BANK'?original.credit:original.debit))throw new AccountingError('INVALID_ENTRY');const id=crypto.randomUUID();await c.query("INSERT INTO masterboy_accounting.corrections(id,original_id,period,replacement_account,document_id,reason,actor) VALUES($1,$2,$3,$4,$5,$6,$7)",[id,originalId,p,replacement,doc,reason,u.id]);await audit(c,u.id,'CORRECTION_PROPOSED',id);});s.json({success:true});
 });
 route('post','/corrections/:id/approve','super',async(q,s,u)=>{
  reauth(q,u);const id=uuid(q.params.id);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id,true);const draft=(await c.query("SELECT * FROM masterboy_accounting.corrections WHERE id=$1 FOR UPDATE",[id])).rows[0];if(!draft||draft.approved_by||draft.actor===u.id)throw new AccountingError('INDEPENDENT_APPROVAL_REQUIRED',403);await openPeriod(c,draft.period);const original=(await c.query("SELECT * FROM masterboy_accounting.entries WHERE id=$1",[draft.original_id])).rows[0];
   if((await c.query("SELECT 1 FROM masterboy_accounting.corrections WHERE original_id=$1 AND approved_by IS NOT NULL",[original.id])).rows.length)throw new AccountingError('DUPLICATE_SOURCE',409);
   const debit=original.debit==='BANK'?original.credit:draft.replacement_account,credit=original.debit==='BANK'?draft.replacement_account:original.debit;
   await c.query("INSERT INTO masterboy_accounting.entries(id,period,date,category,debit,credit,amount_minor,description,source_key,document_id,actor) VALUES($1,$2,$3,'OTHER',$4,$5,$6,$7,$8,$9,$10)",[crypto.randomUUID(),draft.period,draft.period+'-01',debit,credit,original.amount_minor,draft.reason,'correction:'+original.id,draft.document_id,u.id]);await c.query("UPDATE masterboy_accounting.corrections SET approved_by=$2 WHERE id=$1",[id,u.id]);await audit(c,u.id,'CORRECTION_APPROVED',id);
  });s.json({success:true});
 });
 route('get','/tax-drafts','finance',async(q,s)=>s.json((await o.pool().query('SELECT kind,basis_minor,rate_bps,assessed_minor,rule_reference,effective_date,due_date FROM masterboy_accounting.tax_drafts WHERE period=$1 ORDER BY kind',[periodValue(q.query.period)])).rows.map(row=>({...row,editDigest:digest(row)}))));
 route('put','/tax-drafts','finance',async(q,s,u)=>{
  const p=periodValue(q.body.period),kind=q.body.kind,base=minor(q.body.basisMinor,true),rate=q.body.rateBps,amount=percentageMinor(base,rate);
  if(!['BUSINESS_INCOME','PAYROLL_WITHHOLDING','VAT','OTHER'].includes(kind)||!/^\d{4}-\d{2}-\d{2}$/.test(q.body.effectiveDate)||!/^\d{4}-\d{2}-\d{2}$/.test(q.body.dueDate))throw new AccountingError('INVALID_TAX_DRAFT');
  const cfg=await getSettings();if(cfg.tax_regime==='UNVERIFIED'||!cfg.rule_reference)throw new AccountingError('TAX_REGIME_UNVERIFIED',409);
  if(cfg.tax_regime==='SMALL_BUSINESS'&&kind==='BUSINESS_INCOME'&&![100,300].includes(rate))throw new AccountingError('TAX_RATE_REQUIRES_REVIEW',409);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await openPeriod(c,p);if(q.body.expectedDigest!==undefined){const old=(await c.query('SELECT kind,basis_minor,rate_bps,assessed_minor,rule_reference,effective_date,due_date FROM masterboy_accounting.tax_drafts WHERE period=$1 AND kind=$2',[p,kind])).rows[0];if(!old||digest(old)!==q.body.expectedDigest)throw new AccountingError('DRAFT_CHANGED',409);}await c.query(`INSERT INTO masterboy_accounting.tax_drafts(period,kind,basis_minor,rate_bps,assessed_minor,rule_reference,effective_date,due_date,actor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(period,kind) DO UPDATE SET basis_minor=EXCLUDED.basis_minor,rate_bps=EXCLUDED.rate_bps,assessed_minor=EXCLUDED.assessed_minor,rule_reference=EXCLUDED.rule_reference,effective_date=EXCLUDED.effective_date,due_date=EXCLUDED.due_date,actor=EXCLUDED.actor`,[p,kind,base,rate,amount,textValue(q.body.ruleReference),q.body.effectiveDate,q.body.dueDate,u.id]);await audit(c,u.id,'TAX_DRAFT',p+':'+kind)});s.json({assessedMinor:amount});
 });
 route('post','/tax-drafts/remove','finance',async(q,s,u)=>{
  reauth(q,u);const p=periodValue(q.body.period),kind=q.body.kind;if(!['BUSINESS_INCOME','PAYROLL_WITHHOLDING','VAT','OTHER'].includes(kind))throw new AccountingError('INVALID_TAX_DRAFT');
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await openPeriod(c,p);const existing=(await c.query('SELECT kind,basis_minor,rate_bps,assessed_minor,rule_reference,effective_date,due_date FROM masterboy_accounting.tax_drafts WHERE period=$1 AND kind=$2',[p,kind])).rows[0];if(!existing||digest(existing)!==q.body.digest)throw new AccountingError('DRAFT_CHANGED',409);await c.query('DELETE FROM masterboy_accounting.tax_drafts WHERE period=$1 AND kind=$2',[p,kind]);await audit(c,u.id,'TAX_DRAFT_REMOVED',p+':'+kind)});s.json({success:true});
 });
 route('post','/close-period','super',async(q,s,u)=>{
  reauth(q,u);const p=periodValue(q.body.period);if(q.body.complete!==true)throw new AccountingError('RECONCILIATION_REQUIRED');
  const evidence=textValue(q.body.evidence),basis=minor(q.body.basisMinor,true);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id,true);await openPeriod(c,p);const summary=await report(c,p);if(summary.missingSources.length)throw new AccountingError('SOURCE_MISSING',409);
   if((await c.query("SELECT 1 FROM masterboy_accounting.periods WHERE period<$1 AND state='OPEN'",[p])).rows.length)throw new AccountingError('PERIOD_ORDER_REQUIRED',409);
   if((await c.query("SELECT 1 FROM masterboy_accounting.documents d WHERE d.period=$1 AND d.reviewed_by IS NULL AND NOT EXISTS(SELECT 1 FROM masterboy_accounting.entries e WHERE e.document_id=d.id AND e.period=$1) AND NOT EXISTS(SELECT 1 FROM masterboy_accounting.corrections x WHERE x.document_id=d.id AND x.period=$1 AND x.approved_by IS NOT NULL)",[p])).rows.length)throw new AccountingError('DOCUMENT_REVIEW_REQUIRED',409);
   if((await c.query('SELECT 1 FROM masterboy_accounting.corrections WHERE period=$1 AND approved_by IS NULL',[p])).rows.length)throw new AccountingError('CORRECTION_PENDING',409);
   const bank=await bankSnapshot(c,p);
   if(!bank?.reconciled||!bank.periodComplete)throw new AccountingError('RECONCILIATION_REQUIRED',409);
   if(process.env.NODE_ENV==='production'&&p>=new Date(Date.now()+4*3600_000).toISOString().slice(0,7))throw new AccountingError('PERIOD_NOT_FINISHED',409);
   const taxRows=(await c.query('SELECT kind,assessed_minor FROM masterboy_accounting.tax_drafts WHERE period=$1',[p])).rows;
   if(!['BUSINESS_INCOME','PAYROLL_WITHHOLDING','VAT','OTHER'].every(k=>taxRows.some(t=>t.kind===k)))throw new AccountingError('TAX_DRAFT_REQUIRED',409);
   if(taxRows.some(t=>['VAT','OTHER'].includes(t.kind)&&Number(t.assessed_minor)>0)||summary.payroll.some(x=>x.pensionMinor>0))throw new AccountingError('STATUTORY_CLASSIFICATION_REQUIRED',409);
   if(summary.bookedTaxMinor!==0||summary.bookedPayrollMinor!==0)throw new AccountingError('OBLIGATIONS_REQUIRE_REVIEW',409);
   if(Number(taxRows.find(t=>t.kind==='PAYROLL_WITHHOLDING').assessed_minor)!==summary.payroll.reduce((n,x)=>n+x.taxMinor,0))throw new AccountingError('WITHHOLDING_MISMATCH',409);
   if(Math.max(0,summary.provisionalProfitMinor)!==basis)throw new AccountingError('BASIS_MISMATCH',409);
   if(summary.payroll.some(x=>x.grossMinor>0&&!x.approvedBy))throw new AccountingError('SUPER_APPROVAL_REQUIRED',409);
   const book=(await employees(c)).find(e=>e.role==='ACCOUNTANT');
   if(book&&profitShareMinor(basis)>0&&!summary.payroll.some(x=>x.userId===book.id&&x.grossMinor===profitShareMinor(basis)&&x.approvedBy))throw new AccountingError('ACCOUNTANT_SHARE_MISMATCH',409);

   if((await c.query("SELECT tax_regime FROM masterboy_accounting.settings WHERE singleton")).rows[0]?.tax_regime==='UNVERIFIED')throw new AccountingError('TAX_REGIME_UNVERIFIED',409);
   const endDate=new Date(Date.UTC(Number(p.slice(0,4)),Number(p.slice(5,7)),0)).toISOString().slice(0,10);
   const accrue=async(category:string,amount:number,key:string,description:string)=>{if(amount>0)await c.query("INSERT INTO masterboy_accounting.entries(id,period,date,category,debit,credit,amount_minor,description,source_key,actor) VALUES($1,$2,$3,$4,'EXPENSE','PAYABLE',$5,$6,$7,$8)",[crypto.randomUUID(),p,endDate,category,amount,description,key,u.id]);};
   await accrue('TAX',summary.businessTaxMinor,'obligation:tax:'+p,'Verified business income tax accrual');
   for(const pay of summary.payroll){if(pay.kind!=='OWNER_DRAW')await accrue(pay.userId===book?.id?'ACCOUNTANT_COMPENSATION':'PAYROLL',pay.grossMinor,'obligation:payroll:'+p+':'+pay.userId,'Verified compensation accrual');}
   await c.query("UPDATE masterboy_accounting.periods SET state='CLOSED',approved_basis_minor=$2,source_snapshot=$3,closed_at=now(),closed_by=$4 WHERE period=$1",[p,basis,JSON.stringify({recognizedRevenueMinor:summary.recognizedRevenueMinor,recognizedExpenseMinor:summary.recognizedExpenseMinor,evidence,distributableProfitMinor:summary.provisionalProfitMinor,bankDigest:digest(bank),businessTaxMinor:summary.businessTaxMinor,staffPayrollMinor:summary.staffPayrollMinor,taxAdjustmentMinor:summary.taxAdjustmentMinor,payrollAdjustmentMinor:summary.payrollAdjustmentMinor,taxRows,payroll:summary.payroll}),u.id]);await audit(c,u.id,'PERIOD_CLOSED',p);
  });s.json({success:true});
 });
 route('put','/payroll/:id','finance',async(q,s,u)=>{
  const p=periodValue(q.body.period),gross=minor(q.body.grossMinor,true),tax=minor(q.body.taxMinor,true),pension=minor(q.body.pensionMinor,true),kind=q.body.kind;
  netPay(gross,tax,pension);if(!['SALARY','OWNER_DRAW','CONTRACTOR'].includes(kind))throw new AccountingError('INVALID_PAYROLL');
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await openPeriod(c,p);const row=(await employees(c)).find(e=>e.id===q.params.id);if(!row)throw new AccountingError('EMPLOYEE_MISSING',404);if(row.role==='ACCOUNTANT'&&gross!==profitShareMinor((await report(c,p)).provisionalProfitMinor))throw new AccountingError('ACCOUNTANT_SHARE_MISMATCH',409);if((kind==='OWNER_DRAW')!==(row.role==='SUPER_ADMIN'))throw new AccountingError('INVALID_PAYROLL_KIND');if(q.body.expectedDigest!==undefined){const old=(await report(c,p)).payroll.find(x=>x.userId===row.id);if(!old||old.approvalDigest!==q.body.expectedDigest)throw new AccountingError('DRAFT_CHANGED',409);}
   await c.query(`INSERT INTO masterboy_accounting.payroll(period,user_id,kind,gross_minor,withholding_minor,pension_minor,rule_reference,proposed_by,approved_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,NULL) ON CONFLICT(period,user_id) DO UPDATE SET kind=EXCLUDED.kind,gross_minor=EXCLUDED.gross_minor,withholding_minor=EXCLUDED.withholding_minor,pension_minor=EXCLUDED.pension_minor,rule_reference=EXCLUDED.rule_reference,proposed_by=EXCLUDED.proposed_by,approved_by=NULL`,[p,row.id,kind,gross,tax,pension,textValue(q.body.ruleReference),u.id]);await audit(c,u.id,'PAYROLL_DRAFT',row.id);
  });s.json({success:true});
 });
 route('post','/payroll/:id/remove','finance',async(q,s,u)=>{
  reauth(q,u);const p=periodValue(q.body.period);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await openPeriod(c,p);const pay=(await report(c,p)).payroll.find(x=>x.userId===q.params.id);if(!pay||pay.approvalDigest!==q.body.digest||pay.approvedBy)throw new AccountingError('DRAFT_CHANGED',409);await c.query('DELETE FROM masterboy_accounting.payroll WHERE period=$1 AND user_id=$2 AND approved_by IS NULL',[p,q.params.id]);await audit(c,u.id,'PAYROLL_DRAFT_REMOVED',q.params.id)});s.json({success:true});
 });
 route('post','/payroll/:id/approve','super',async(q,s,u)=>{
  reauth(q,u);const p=periodValue(q.body.period);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id,true);await openPeriod(c,p);const pay=(await report(c,p)).payroll.find(x=>x.userId===q.params.id);if(!pay||pay.approvalDigest!==q.body.digest||pay.proposedBy===u.id)throw new AccountingError('INDEPENDENT_APPROVAL_REQUIRED',403);await c.query('UPDATE masterboy_accounting.payroll SET approved_by=$3 WHERE period=$1 AND user_id=$2',[p,q.params.id,u.id]);await audit(c,u.id,'PAYROLL_APPROVED',q.params.id);});s.json({success:true});
 });
 route('post','/batches','finance',async(q,s,u)=>{
  const p=periodValue(q.body.period),requestKey=uuid(q.body.requestKey),kind=q.body.kind;if(!['PAYROLL','TREASURY'].includes(kind))throw new AccountingError('INVALID_BATCH');
  const result=await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);const prior=(await c.query('SELECT id,period,kind,state,digest,total_minor FROM masterboy_accounting.batches WHERE request_key=$1',[requestKey])).rows[0];if(prior){if(prior.period!==p||prior.kind!==kind)throw new AccountingError('IDEMPOTENCY_CONFLICT',409);return prior;}
   await c.query('SELECT period FROM masterboy_accounting.periods WHERE period=$1 FOR UPDATE',[p]);const summary=await report(c,p);if(summary.periodState!=='CLOSED'||summary.approvedBasisMinor===null)throw new AccountingError('PERIOD_NOT_CLOSED',409);
   const settings=(await c.query('SELECT * FROM masterboy_accounting.settings WHERE singleton FOR SHARE')).rows[0];if(settings.paused||!settings.max_minor)throw new AccountingError('PAYOUTS_PAUSED',409);
   let payload:any;let total=0;
   if(kind==='PAYROLL'){
    const lines=[],blocked=[];const completed=(await c.query("SELECT s.completed_user_ids FROM masterboy_accounting.batches b JOIN masterboy_accounting.simulated_receipts s ON s.batch_id=b.id WHERE b.period=$1 AND b.kind='PAYROLL' AND b.state='SIMULATED'",[p])).rows.flatMap(x=>x.completed_user_ids);for(const pay of summary.payroll){if(!pay.netMinor||completed.includes(pay.userId))continue;const employee=(await employees(c)).find(e=>e.id===pay.userId);if(!employee?.verified){blocked.push({userId:pay.userId,nickname:employee?.nickname??pay.userId,amountMinor:pay.netMinor,reason:'RECIPIENT_UNVERIFIED'});continue;}if(employee.role==='ACCOUNTANT'&&pay.grossMinor!==summary.accountantShareMinor)throw new AccountingError('ACCOUNTANT_SHARE_MISMATCH',409);
     const a=(await c.query('SELECT version,last4 FROM masterboy_accounting.accounts WHERE user_id=$1 FOR SHARE',[employee.id])).rows[0];lines.push({userId:employee.id,nickname:employee.nickname,accountVersion:a.version,last4:a.last4,amountMinor:pay.netMinor,kind:pay.kind});total+=pay.netMinor;}
    if(!lines.length)throw new AccountingError(blocked.length?'RECIPIENT_UNVERIFIED':'NO_UNPAID_OBLIGATIONS',409);payload={period:p,kind,lines,blocked};
   }else{if(settings.tax_regime==='UNVERIFIED'||!settings.taxpayer_code||!settings.treasury_code||!settings.rule_reference)throw new AccountingError('TAX_REGIME_UNVERIFIED',409);const taxes=(await c.query('SELECT kind,assessed_minor,rule_reference,due_date FROM masterboy_accounting.tax_drafts WHERE period=$1 ORDER BY kind',[p])).rows;if(!taxes.length)throw new AccountingError('TAX_DRAFT_REQUIRED',409);total=taxes.reduce((sum,t)=>sum+Number(t.assessed_minor),0);minor(total);payload={period:p,kind,treasuryCode:settings.treasury_code,taxpayerCode:settings.taxpayer_code,reason:textValue(q.body.reason),ruleReference:settings.rule_reference,taxes};}
   minor(total);if(total>Number(settings.max_minor))throw new AccountingError('PAYOUT_LIMIT',409);
   const id=crypto.randomUUID(),hash=digest(payload);await c.query("INSERT INTO masterboy_accounting.batches(id,request_key,period,kind,state,payload,digest,total_minor,actor) VALUES($1,$2,$3,$4,'DRAFT',$5,$6,$7,$8)",[id,requestKey,p,kind,JSON.stringify(payload),hash,total,u.id]);await audit(c,u.id,'BATCH_CREATED',id);return {id,digest:hash,total_minor:total,state:'DRAFT',payload};
  }).catch(e=>{if(e?.code==='23505')throw new AccountingError('DUPLICATE_BATCH',409);throw e;});s.json(result);
 });
 route('get','/batches','finance',async(q,s)=>s.json((await o.pool().query('SELECT b.id,b.period,b.kind,b.state,b.payload,b.digest,b.total_minor,b.created_at,s.outcome,s.completed_user_ids,s.amount_minor AS simulated_amount_minor,s.fee_minor,s.remaining_minor FROM masterboy_accounting.batches b LEFT JOIN masterboy_accounting.simulated_receipts s ON s.batch_id=b.id WHERE b.period=$1 ORDER BY b.created_at DESC',[periodValue(q.query.period)])).rows));
 route('post','/batches/:id/approve','super',async(q,s,u)=>{
  reauth(q,u);const id=uuid(q.params.id);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id,true);const b=(await c.query('SELECT * FROM masterboy_accounting.batches WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!b||b.state!=='DRAFT'||b.digest!==q.body.digest||digest(b.payload)!==b.digest)throw new AccountingError('BATCH_CHANGED',409);if(b.actor===u.id)throw new AccountingError('INDEPENDENT_APPROVAL_REQUIRED',403);await verifyBatchRecipients(c,b.payload);
   const cfg=(await c.query('SELECT * FROM masterboy_accounting.settings WHERE singleton FOR SHARE')).rows[0];if(cfg.paused||Number(b.total_minor)>Number(cfg.max_minor)||b.kind==='TREASURY'&&(cfg.treasury_code!==b.payload.treasuryCode||cfg.taxpayer_code!==b.payload.taxpayerCode||cfg.rule_reference!==b.payload.ruleReference))throw new AccountingError('PAYOUTS_PAUSED_OR_CHANGED',409);
   await c.query("UPDATE masterboy_accounting.batches SET state='APPROVED',approved_by=$2,approved_at=now() WHERE id=$1",[id,u.id]);await audit(c,u.id,'BATCH_APPROVED',id);
  });s.json({success:true,realTransfersEnabled:false});
 });
 route('post','/batches/:id/cancel','finance',async(q,s,u)=>{reauth(q,u);const id=uuid(q.params.id);await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);const b=(await c.query('SELECT actor,state FROM masterboy_accounting.batches WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!b||!['DRAFT','APPROVED'].includes(b.state)||(b.actor!==u.id&&!u.roles.includes('SUPER_ADMIN')))throw new AccountingError('BATCH_CHANGED',409);await c.query("UPDATE masterboy_accounting.batches SET state='CANCELLED' WHERE id=$1",[id]);await audit(c,u.id,'BATCH_CANCELLED',id);});s.json({success:true});});
 // Deliberately no bank write or signing operation. Only isolated simulations can finalize a mock document.
 route('post','/batches/:id/simulate','super',async(q,s,u)=>{
  if(process.env.NODE_ENV==='production'||process.env.MB_ACCOUNTING_SIMULATION!=='true')throw new AccountingError('REAL_TRANSFERS_DISABLED',409);
  reauth(q,u);const id=uuid(q.params.id),outcome=q.body.outcome??'SUCCESS';
  if(!['SUCCESS','FAILED','UNKNOWN','PARTIAL'].includes(outcome))throw new AccountingError('INVALID_BATCH');
  const result=await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id,true);const b=(await c.query('SELECT * FROM masterboy_accounting.batches WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!b||!['APPROVED','SIMULATION_REVIEW'].includes(b.state)||q.body.digest!==b.digest||digest(b.payload)!==b.digest)throw new AccountingError('BATCH_CHANGED',409);await verifyBatchRecipients(c,b.payload);
   const cfg=(await c.query('SELECT paused,max_minor,treasury_code,taxpayer_code,rule_reference FROM masterboy_accounting.settings WHERE singleton FOR SHARE')).rows[0];if(cfg.paused||Number(b.total_minor)>Number(cfg.max_minor)||b.kind==='TREASURY'&&(cfg.treasury_code!==b.payload.treasuryCode||cfg.taxpayer_code!==b.payload.taxpayerCode||cfg.rule_reference!==b.payload.ruleReference))throw new AccountingError('PAYOUTS_PAUSED_OR_CHANGED',409);
   if(outcome==='UNKNOWN'||outcome==='FAILED'){const state=outcome==='UNKNOWN'?'SIMULATION_REVIEW':'SIMULATION_FAILED';await c.query('UPDATE masterboy_accounting.batches SET state=$2 WHERE id=$1',[id,state]);await audit(c,u.id,state,id);return {state,outcome};}
   if(outcome==='PARTIAL'&&(b.kind!=='PAYROLL'||b.payload.lines.length<2))throw new AccountingError('PARTIAL_SIMULATION_REQUIRES_MULTIPLE',409);
   const starting=Number(process.env.MB_ACCOUNTING_SIMULATED_BALANCE_MINOR??0),fee=Number(process.env.MB_ACCOUNTING_SIMULATED_FEE_MINOR??0);
   minor(starting,true);minor(fee,true);await c.query('INSERT INTO masterboy_accounting.simulation_balance(singleton,available_minor) VALUES(true,$1) ON CONFLICT DO NOTHING',[starting]);
   const balance=Number((await c.query('SELECT available_minor FROM masterboy_accounting.simulation_balance WHERE singleton FOR UPDATE')).rows[0].available_minor);
   const completed=b.kind==='PAYROLL'?(outcome==='PARTIAL'?b.payload.lines.slice(0,1):b.payload.lines):[];
   const amount=minor(outcome==='PARTIAL'?completed.reduce((sum:number,l:any)=>sum+l.amountMinor,0):Number(b.total_minor)),remaining=balance-amount-fee;
   if(remaining<0)throw new AccountingError('SIMULATED_INSUFFICIENT_BALANCE',409);
   await c.query('UPDATE masterboy_accounting.simulation_balance SET available_minor=$1 WHERE singleton',[remaining]);
   await c.query('INSERT INTO masterboy_accounting.simulated_receipts(batch_id,amount_minor,fee_minor,remaining_minor,completed_user_ids,outcome) VALUES($1,$2,$3,$4,$5,$6)',[id,amount,fee,remaining,JSON.stringify(completed.map((x:any)=>x.userId)),outcome]);
   await c.query("UPDATE masterboy_accounting.batches SET state='SIMULATED' WHERE id=$1",[id]);await audit(c,u.id,'BATCH_SIMULATED',id);return {state:'SIMULATED',outcome,amountMinor:amount,feeMinor:fee,remainingMinor:remaining};
  });s.json({success:true,simulated:true,...result,realTransfersEnabled:false});
 });
 route('get','/audit','finance',async(_q,s)=>s.json((await o.pool().query('SELECT action,target,created_at FROM masterboy_accounting.audit ORDER BY created_at DESC LIMIT 200')).rows));
 route('post','/jarvis','finance',async(q,s,u)=>{
  if(!o.rateLimit('accounting-ai:'+u.id,10,60_000))throw new AccountingError('ACCOUNTING_RATE_LIMIT',429);
  const p=periodValue(q.body.period),message=textValue(q.body.message,1500),summary=await report(o.pool(),p);
  const safe={period:p,provisional:summary.periodState!=='CLOSED',recognizedRevenueMinor:summary.recognizedRevenueMinor,recognizedExpenseMinor:summary.recognizedExpenseMinor,approvedBasisMinor:summary.approvedBasisMinor,businessTaxMinor:summary.businessTaxMinor,staffPayrollMinor:summary.staffPayrollMinor,distributableProfitMinor:summary.provisionalProfitMinor,netProfitAfterAccountantMinor:summary.netProfitAfterAccountantMinor,suggestedAccountantShareMinor:summary.suggestedAccountantShareMinor,accountantShareMinor:summary.accountantShareMinor,observedReceipts:summary.observedReceipts,missingSources:summary.missingSources,payrollTotals:summary.payroll.map(x=>({kind:x.kind,grossMinor:x.grossMinor,taxMinor:x.taxMinor,pensionMinor:x.pensionMinor,netMinor:x.netMinor}))};
  // Do not forward an unrestricted free-text field containing possible passwords to a remote provider.
  if(/(?:პაროლ|password|secret|token|\bGE\d{2}|\b\d{11}\b)/i.test(message))throw new AccountingError('SENSITIVE_AI_INPUT');
  let response:string;let aiAvailable=true;const lang=q.get('Accept-Language')||'ka';try{response=await o.ai(message,safe,lang);}catch{aiAvailable=false;const m=(v:number|null)=>v===null?'—':(v/100).toFixed(2)+' GEL';const labels=lang.startsWith('ka')?['AI დროებით მიუწვდომელია. სისტემის გადამოწმებადი გამოთვლა:','შემოსავალი','ხარჯი','გადასახადის დარიცხვა','სხვა თანამშრომლების დარიცხვა','წინასწარი გასანაწილებელი მოგება','20% (წინასწარი)','დამტკიცებული 20%']:lang.startsWith('ru')?['AI недоступен. Проверяемый расчёт:','Доход','Расход','Налог','Начисления сотрудникам','Предварительная прибыль','20% (предварительно)','Утверждённые 20%']:['AI unavailable. Verified arithmetic:','Revenue','Expense','Tax accrual','Staff accrual','Provisional distributable profit','20% (provisional)','Approved 20%'];response=[labels[0],... [summary.recognizedRevenueMinor,summary.recognizedExpenseMinor,summary.businessTaxMinor,summary.staffPayrollMinor,summary.provisionalProfitMinor,summary.suggestedAccountantShareMinor,summary.accountantShareMinor].map((v,i)=>labels[i+1]+': '+m(v))].join('\n');}
  s.json({message:response,aiAvailable,summary:safe,realTransfersEnabled:false});
 });
 return r;
}
