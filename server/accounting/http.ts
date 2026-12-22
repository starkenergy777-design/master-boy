import crypto from 'node:crypto';
import {Router,type RequestHandler,type Request,type Response} from 'express';
import type {Pool} from 'pg';
import type {User} from '../types.js';
import {AccountingError,periodValue,minor,maskedIban,textValue,uuid,encrypt,decrypt,digest,netPay,profitShareMinor,percentageMinor,isFinanceStaff,isAccountant,EXPENSES,RS_URL} from './model.js';
import {bankReadConfig,readBank} from './bank.js';
import {report,employees,tx,audit,openPeriod,assertCurrentFinanceRole,verifyBatchRecipients} from './repository.js';
type AuthReq=Request&{user?:User;sessionToken?:string};
type Options={requireAuth:RequestHandler;pool:()=>Pool;verify:(password:string,hash:string|undefined)=>boolean;rateLimit:(key:string,limit:number,ms:number)=>boolean;convert:(actor:User,phone:string)=>Promise<void>;ai:(message:string,summary:unknown,lang:string)=>Promise<string>};
export function createAccountingRouter(o:Options){
 const r=Router();
 const staff=(u:User)=>u.status==='ACTIVE'&&(isFinanceStaff(u.roles)||u.roles.includes('ADMIN'));
 const handler=(mode:'self'|'finance'|'super',f:(q:AuthReq,s:Response,u:User)=>Promise<unknown>):RequestHandler=>async(q:AuthReq,s)=>{
  s.locals.runtimeSnapshotHandled=true;s.set('Cache-Control','no-store');
  const u=q.user;if(!u||!staff(u)||(mode!=='self'&&!isFinanceStaff(u.roles))||(mode==='super'&&!u.roles.includes('SUPER_ADMIN')))return s.status(403).json({code:'FORBIDDEN'});
  if(!o.rateLimit('accounting:'+u.id,90,60000))return s.status(429).json({code:'ACCOUNTING_RATE_LIMIT'});
  try{await f(q,s,u);}catch(e){if(e instanceof AccountingError)return s.status(e.status).json({code:e.code});console.warn('[MASTER_BOY] Accounting operation failed.');return s.status(503).json({code:'ACCOUNTING_STORAGE_UNAVAILABLE'});}
 };
 const route=(m:'get'|'post'|'put',p:string,mode:'self'|'finance'|'super',fn:Parameters<typeof handler>[1])=>r[m](p,o.requireAuth,handler(mode,fn));
 function reauth(q:AuthReq,u:User){
  if(!o.rateLimit('accounting-reauth:'+u.id,20,15*60*1000))throw new AccountingError('TOO_MANY_ATTEMPTS',429);
  if(typeof q.body?.password!=='string'||!o.verify(q.body.password,u.password))throw new AccountingError('REAUTH_REQUIRED',403);
 }
 async function getSettings(){return (await o.pool().query('SELECT paused,max_minor,tax_regime,taxpayer_code,treasury_code,rule_reference,rule_effective,pending_tax,pending_tax_digest FROM masterboy_accounting.settings WHERE singleton')).rows[0];}
 route('get','/own-account','self',async(q,s,u)=>{
  const a=(await o.pool().query('SELECT last4,version,verified_version FROM masterboy_accounting.accounts WHERE user_id=$1',[u.id])).rows[0];
  s.json({last4:a?.last4??null,verified:!!a?.version&&a.version===a.verified_version,vaultReady:/^[a-f0-9]{64}$/i.test(process.env.ACCOUNTING_VAULT_KEY||'')});
 });
 route('put','/own-account','self',async(q,s,u)=>{
  reauth(q,u);const iban=maskedIban(q.body.iban),name=textValue(q.body.owner,160),bank=textValue(q.body.bank,100),version=crypto.randomUUID();
  const encrypted=encrypt(JSON.stringify({iban,name,bank}),'account:'+u.id);
  await tx(o.pool(),async c=>{
   const row=(await c.query('SELECT status,roles::text[] roles FROM public.users WHERE id=$1 FOR SHARE',[u.id])).rows[0];
   if(!row||row.status!=='ACTIVE'||!row.roles.some((x:string)=>['ADMIN','SUPER_ADMIN','ACCOUNTANT'].includes(x)))throw new AccountingError('FORBIDDEN',403);
   await c.query(`INSERT INTO masterboy_accounting.accounts(user_id,encrypted,last4,version) VALUES($1,$2,$3,$4)
    ON CONFLICT(user_id) DO UPDATE SET encrypted=EXCLUDED.encrypted,last4=EXCLUDED.last4,version=EXCLUDED.version,verified_version=NULL,verified_by=NULL,updated_at=now()`,[u.id,encrypted,iban.slice(-4),version]);
   await audit(c,u.id,'ACCOUNT_CHANGED',u.id);
  });s.json({last4:iban.slice(-4),verified:false});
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
 route('get','/bank-statement','finance',async(q,s,u)=>{if(!o.rateLimit('accounting-bank:'+u.id,1,60000))throw new AccountingError('BANK_READ_RATE_LIMIT',429);const cfg=bankReadConfig();if(!cfg)throw new AccountingError('BANK_API_NOT_CONFIGURED',503);const p=periodValue(q.query.period);const result=await readBank(cfg,p);
   const keys=result.rows.map(x=>'bank:'+x.entryId).filter(x=>x!=='bank:'),journal=keys.length?(await o.pool().query('SELECT source_key,amount_minor,debit,credit FROM masterboy_accounting.entries WHERE period=$1 AND source_key=ANY($2::text[])',[p,keys])).rows:[];
   const matched=result.rows.map(x=>{const j=journal.find(y=>y.source_key==='bank:'+x.entryId);const same=!!j&&((j.debit==='BANK'&&x.creditMinor===Number(j.amount_minor)&&x.debitMinor===0)||(j.credit==='BANK'&&x.debitMinor===Number(j.amount_minor)&&x.creditMinor===0));return {...x,reconciliation:same?'MATCHED':j?'DIFFERENCE':'UNMATCHED'};});
   await audit(o.pool(),u.id,'BANK_STATEMENT_READ',p);s.json({...result,rows:matched,reconciled:result.complete&&matched.every(x=>x.reconciliation==='MATCHED')});});
 route('get','/settings','finance',async(_q,s)=>{const cfg=await getSettings();s.json({...cfg,realTransfersEnabled:false,rsUrl:RS_URL,rsPasswordSaved:!!(await o.pool().query('SELECT 1 FROM masterboy_accounting.rs_secret WHERE singleton')).rowCount});});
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
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await c.query('INSERT INTO masterboy_accounting.rs_secret(singleton,encrypted) VALUES(true,$1) ON CONFLICT(singleton) DO UPDATE SET encrypted=EXCLUDED.encrypted,updated_at=now()',[encrypt(secret,'rs-secret')]);await audit(c,u.id,'RS_SECRET_SAVED','rs')});s.json({saved:true});
 });
 route('post','/rs-secret/reveal','finance',async(q,s,u)=>{reauth(q,u);const row=(await o.pool().query('SELECT encrypted FROM masterboy_accounting.rs_secret WHERE singleton')).rows[0];if(!row)throw new AccountingError('RS_SECRET_NOT_SAVED',404);await audit(o.pool(),u.id,'RS_SECRET_REVEALED','rs');s.json({password:decrypt(row.encrypted,'rs-secret')});});
 route('post','/documents','finance',async(q,s,u)=>{
  const filename=textValue(q.body.filename,150),mime=q.body.mime,data=q.body.data;
  if(!['application/pdf','image/jpeg','image/png','text/csv'].includes(mime)||typeof data!=='string'||data.length>2_000_000||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw new AccountingError('INVALID_DOCUMENT');
  const buf=Buffer.from(data,'base64');if(!buf.length||buf.length>1_500_000)throw new AccountingError('INVALID_DOCUMENT');
  if(mime==='application/pdf'&&!buf.subarray(0,5).equals(Buffer.from('%PDF-'))||mime==='image/jpeg'&&!(buf[0]===255&&buf[1]===216)||mime==='image/png'&&!buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw new AccountingError('INVALID_DOCUMENT');
  const id=crypto.randomUUID();await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await c.query('INSERT INTO masterboy_accounting.documents(id,filename,mime,encrypted,sha256,actor) VALUES($1,$2,$3,$4,$5,$6)',[id,filename,mime,encrypt(buf.toString('base64'),'document:'+id),crypto.createHash('sha256').update(buf).digest('hex'),u.id]);await audit(c,u.id,'DOCUMENT_ADDED',id)});s.json({id,filename});
 });
 route('get','/documents','finance',async(_q,s)=>s.json((await o.pool().query('SELECT id,filename,mime,created_at FROM masterboy_accounting.documents ORDER BY created_at DESC LIMIT 200')).rows));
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
 route('get','/entries','finance',async(q,s)=>{const p=periodValue(q.query.period);s.json((await o.pool().query('SELECT id,date,category,debit,credit,amount_minor,description,document_id,created_at FROM masterboy_accounting.entries WHERE period=$1 ORDER BY date,created_at LIMIT 1000',[p])).rows);});
 route('post','/entries','finance',async(q,s,u)=>{
  const p=periodValue(q.body.period),date=q.body.date,category=q.body.category,amount=minor(q.body.amountMinor),type=q.body.type,doc=q.body.documentId?uuid(q.body.documentId):null;
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date.slice(0,7)!==p||!doc)throw new AccountingError('EVIDENCE_REQUIRED');
  const pairs:Record<string,[string,string]>={EXPENSE_PAID:['EXPENSE','BANK'],EXPENSE_ACCRUED:['EXPENSE','PAYABLE'],PAYABLE_SETTLED:['PAYABLE','BANK'],REVENUE_PAID:['BANK','REVENUE'],REVENUE_ACCRUED:['RECEIVABLE','REVENUE'],RECEIVABLE_SETTLED:['BANK','RECEIVABLE'],REFUND:['REVENUE','BANK'],EXPENSE_REVERSAL:['BANK','EXPENSE'],OWNER_DRAW:['EQUITY','BANK'],OWNER_CONTRIBUTION:['BANK','EQUITY'],DEFERRED_RECEIPT:['BANK','DEFERRED_REVENUE'],REVENUE_RECOGNITION:['DEFERRED_REVENUE','REVENUE']};
  if(!Object.hasOwn(pairs,type)||!([...EXPENSES,'REGISTRATION','TOP15','COLOR','REVENUE','OWNER_DRAW','OWNER_CONTRIBUTION'] as string[]).includes(category))throw new AccountingError('INVALID_ENTRY');
  const [debit,credit]=pairs[type],key=textValue(q.body.sourceKey,160),description=textValue(q.body.description),id=crypto.randomUUID();
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await openPeriod(c,p);await c.query('INSERT INTO masterboy_accounting.entries(id,period,date,category,debit,credit,amount_minor,description,source_key,document_id,actor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[id,p,date,category,debit,credit,amount,description,key,doc,u.id]);await audit(c,u.id,'JOURNAL_ENTRY',id)}).catch(e=>{if(e?.code==='23505')throw new AccountingError('DUPLICATE_SOURCE',409);throw e;});s.status(201).json({id});
 });
 route('get','/tax-drafts','finance',async(q,s)=>s.json((await o.pool().query('SELECT kind,basis_minor,rate_bps,assessed_minor,rule_reference,effective_date,due_date FROM masterboy_accounting.tax_drafts WHERE period=$1 ORDER BY kind',[periodValue(q.query.period)])).rows));
 route('put','/tax-drafts','finance',async(q,s,u)=>{
  const p=periodValue(q.body.period),kind=q.body.kind,base=minor(q.body.basisMinor,true),rate=q.body.rateBps,amount=percentageMinor(base,rate);
  if(!['BUSINESS_INCOME','PAYROLL_WITHHOLDING','VAT','OTHER'].includes(kind)||!/^\d{4}-\d{2}-\d{2}$/.test(q.body.effectiveDate)||!/^\d{4}-\d{2}-\d{2}$/.test(q.body.dueDate))throw new AccountingError('INVALID_TAX_DRAFT');
  const cfg=await getSettings();if(cfg.tax_regime==='UNVERIFIED'||!cfg.rule_reference)throw new AccountingError('TAX_REGIME_UNVERIFIED',409);
  if(cfg.tax_regime==='SMALL_BUSINESS'&&kind==='BUSINESS_INCOME'&&![100,300].includes(rate))throw new AccountingError('TAX_RATE_REQUIRES_REVIEW',409);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await openPeriod(c,p);await c.query(`INSERT INTO masterboy_accounting.tax_drafts(period,kind,basis_minor,rate_bps,assessed_minor,rule_reference,effective_date,due_date,actor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(period,kind) DO UPDATE SET basis_minor=EXCLUDED.basis_minor,rate_bps=EXCLUDED.rate_bps,assessed_minor=EXCLUDED.assessed_minor,rule_reference=EXCLUDED.rule_reference,effective_date=EXCLUDED.effective_date,due_date=EXCLUDED.due_date,actor=EXCLUDED.actor`,[p,kind,base,rate,amount,textValue(q.body.ruleReference),q.body.effectiveDate,q.body.dueDate,u.id]);await audit(c,u.id,'TAX_DRAFT',p+':'+kind)});s.json({assessedMinor:amount});
 });
 route('post','/close-period','super',async(q,s,u)=>{
  reauth(q,u);const p=periodValue(q.body.period);if(q.body.complete!==true)throw new AccountingError('RECONCILIATION_REQUIRED');
  const evidence=textValue(q.body.evidence),basis=minor(q.body.basisMinor,true);
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id,true);await openPeriod(c,p);const summary=await report(c,p);if(summary.missingSources.length)throw new AccountingError('SOURCE_MISSING',409);
   if(Math.max(0,summary.provisionalProfitMinor)!==basis)throw new AccountingError('BASIS_MISMATCH',409);
   const book=(await employees(c)).find(e=>e.role==='ACCOUNTANT');
   if(book&&profitShareMinor(basis)>0&&!summary.payroll.some(x=>x.userId===book.id&&x.grossMinor===profitShareMinor(basis)))throw new AccountingError('ACCOUNTANT_SHARE_MISMATCH',409);

   if((await c.query("SELECT tax_regime FROM masterboy_accounting.settings WHERE singleton")).rows[0]?.tax_regime==='UNVERIFIED')throw new AccountingError('TAX_REGIME_UNVERIFIED',409);
   await c.query("UPDATE masterboy_accounting.periods SET state='CLOSED',approved_basis_minor=$2,source_snapshot=$3,closed_at=now(),closed_by=$4 WHERE period=$1",[p,basis,JSON.stringify({recognizedRevenueMinor:summary.recognizedRevenueMinor,recognizedExpenseMinor:summary.recognizedExpenseMinor,evidence}),u.id]);await audit(c,u.id,'PERIOD_CLOSED',p);
  });s.json({success:true});
 });
 route('put','/payroll/:id','finance',async(q,s,u)=>{
  const p=periodValue(q.body.period),gross=minor(q.body.grossMinor,true),tax=minor(q.body.taxMinor,true),pension=minor(q.body.pensionMinor,true),kind=q.body.kind;
  netPay(gross,tax,pension);if(!['SALARY','OWNER_DRAW','CONTRACTOR'].includes(kind))throw new AccountingError('INVALID_PAYROLL');
  await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);await openPeriod(c,p);const row=(await employees(c)).find(e=>e.id===q.params.id);if(!row)throw new AccountingError('EMPLOYEE_MISSING',404);if(row.role==='ACCOUNTANT'&&(!u.roles.includes('SUPER_ADMIN')))throw new AccountingError('SUPER_APPROVAL_REQUIRED',403);if((kind==='OWNER_DRAW')!==(row.role==='SUPER_ADMIN'))throw new AccountingError('INVALID_PAYROLL_KIND');
   await c.query(`INSERT INTO masterboy_accounting.payroll(period,user_id,kind,gross_minor,withholding_minor,pension_minor,rule_reference) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(period,user_id) DO UPDATE SET kind=EXCLUDED.kind,gross_minor=EXCLUDED.gross_minor,withholding_minor=EXCLUDED.withholding_minor,pension_minor=EXCLUDED.pension_minor,rule_reference=EXCLUDED.rule_reference`,[p,row.id,kind,gross,tax,pension,textValue(q.body.ruleReference)]);await audit(c,u.id,'PAYROLL_DRAFT',row.id);
  });s.json({success:true});
 });
 route('post','/batches','finance',async(q,s,u)=>{
  const p=periodValue(q.body.period),requestKey=uuid(q.body.requestKey),kind=q.body.kind;if(!['PAYROLL','TREASURY'].includes(kind))throw new AccountingError('INVALID_BATCH');
  const result=await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id);const prior=(await c.query('SELECT id,period,kind,state,digest,total_minor FROM masterboy_accounting.batches WHERE request_key=$1',[requestKey])).rows[0];if(prior){if(prior.period!==p||prior.kind!==kind)throw new AccountingError('IDEMPOTENCY_CONFLICT',409);return prior;}
   const summary=await report(c,p);if(summary.periodState!=='CLOSED'||summary.approvedBasisMinor===null)throw new AccountingError('PERIOD_NOT_CLOSED',409);
   const settings=(await c.query('SELECT * FROM masterboy_accounting.settings WHERE singleton FOR SHARE')).rows[0];if(settings.paused||!settings.max_minor)throw new AccountingError('PAYOUTS_PAUSED',409);
   let payload:any;let total=0;
   if(kind==='PAYROLL'){
    const lines=[];for(const pay of summary.payroll){if(!pay.netMinor)continue;const employee=(await employees(c)).find(e=>e.id===pay.userId);if(!employee?.verified)throw new AccountingError('RECIPIENT_UNVERIFIED',409);if(employee.role==='ACCOUNTANT'&&pay.grossMinor!==summary.accountantShareMinor)throw new AccountingError('ACCOUNTANT_SHARE_MISMATCH',409);
     const a=(await c.query('SELECT version,last4 FROM masterboy_accounting.accounts WHERE user_id=$1 FOR SHARE',[employee.id])).rows[0];lines.push({userId:employee.id,nickname:employee.nickname,accountVersion:a.version,last4:a.last4,amountMinor:pay.netMinor,kind:pay.kind});total+=pay.netMinor;}
    payload={period:p,kind,lines};
   }else{if(settings.tax_regime==='UNVERIFIED'||!settings.taxpayer_code||!settings.treasury_code||!settings.rule_reference)throw new AccountingError('TAX_REGIME_UNVERIFIED',409);const taxes=(await c.query('SELECT kind,assessed_minor,rule_reference,due_date FROM masterboy_accounting.tax_drafts WHERE period=$1 ORDER BY kind',[p])).rows;if(!taxes.length)throw new AccountingError('TAX_DRAFT_REQUIRED',409);total=taxes.reduce((sum,t)=>sum+Number(t.assessed_minor),0);minor(total);payload={period:p,kind,treasuryCode:settings.treasury_code,taxpayerCode:settings.taxpayer_code,reason:textValue(q.body.reason),ruleReference:settings.rule_reference,taxes};}
   minor(total);if(total>Number(settings.max_minor))throw new AccountingError('PAYOUT_LIMIT',409);
   const id=crypto.randomUUID(),hash=digest(payload);await c.query("INSERT INTO masterboy_accounting.batches(id,request_key,period,kind,state,payload,digest,total_minor,actor) VALUES($1,$2,$3,$4,'DRAFT',$5,$6,$7,$8)",[id,requestKey,p,kind,JSON.stringify(payload),hash,total,u.id]);await audit(c,u.id,'BATCH_CREATED',id);return {id,digest:hash,total_minor:total,state:'DRAFT'};
  }).catch(e=>{if(e?.code==='23505')throw new AccountingError('DUPLICATE_BATCH',409);throw e;});s.json(result);
 });
 route('get','/batches','finance',async(q,s)=>s.json((await o.pool().query('SELECT id,period,kind,state,payload,digest,total_minor,created_at FROM masterboy_accounting.batches WHERE period=$1 ORDER BY created_at DESC',[periodValue(q.query.period)])).rows));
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
  reauth(q,u);const id=uuid(q.params.id);await tx(o.pool(),async c=>{await assertCurrentFinanceRole(c,u.id,true);const b=(await c.query('SELECT * FROM masterboy_accounting.batches WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!b||b.state!=='APPROVED'||q.body.digest!==b.digest||digest(b.payload)!==b.digest)throw new AccountingError('BATCH_CHANGED',409);await verifyBatchRecipients(c,b.payload);
   const cfg=(await c.query('SELECT paused,max_minor FROM masterboy_accounting.settings WHERE singleton FOR SHARE')).rows[0];if(cfg.paused||Number(b.total_minor)>Number(cfg.max_minor))throw new AccountingError('PAYOUTS_PAUSED',409);
   const starting=Number(process.env.MB_ACCOUNTING_SIMULATED_BALANCE_MINOR??0),fee=Number(process.env.MB_ACCOUNTING_SIMULATED_FEE_MINOR??0);
   minor(starting,true);minor(fee,true);await c.query('INSERT INTO masterboy_accounting.simulation_balance(singleton,available_minor) VALUES(true,$1) ON CONFLICT DO NOTHING',[starting]);
   const balance=Number((await c.query('SELECT available_minor FROM masterboy_accounting.simulation_balance WHERE singleton FOR UPDATE')).rows[0].available_minor);
   const amount=minor(Number(b.total_minor)),remaining=balance-amount-fee;if(remaining<0)throw new AccountingError('SIMULATED_INSUFFICIENT_BALANCE',409);
   await c.query('UPDATE masterboy_accounting.simulation_balance SET available_minor=$1 WHERE singleton',[remaining]);
   await c.query('INSERT INTO masterboy_accounting.simulated_receipts(batch_id,amount_minor,fee_minor,remaining_minor) VALUES($1,$2,$3,$4)',[id,amount,fee,remaining]);
   await c.query("UPDATE masterboy_accounting.batches SET state='SIMULATED' WHERE id=$1",[id]);await audit(c,u.id,'BATCH_SIMULATED',id);
  });s.json({success:true,simulated:true,realTransfersEnabled:false});
 });
 route('get','/audit','finance',async(_q,s)=>s.json((await o.pool().query('SELECT action,target,created_at FROM masterboy_accounting.audit ORDER BY created_at DESC LIMIT 200')).rows));
 route('post','/jarvis','finance',async(q,s,u)=>{
  if(!o.rateLimit('accounting-ai:'+u.id,10,60_000))throw new AccountingError('ACCOUNTING_RATE_LIMIT',429);
  const p=periodValue(q.body.period),message=textValue(q.body.message,1500),summary=await report(o.pool(),p);
  const safe={period:p,provisional:summary.periodState!=='CLOSED',recognizedRevenueMinor:summary.recognizedRevenueMinor,recognizedExpenseMinor:summary.recognizedExpenseMinor,approvedBasisMinor:summary.approvedBasisMinor,suggestedAccountantShareMinor:summary.suggestedAccountantShareMinor,accountantShareMinor:summary.accountantShareMinor,observedReceipts:summary.observedReceipts,missingSources:summary.missingSources,payrollTotals:summary.payroll.map(x=>({kind:x.kind,grossMinor:x.grossMinor,taxMinor:x.taxMinor,pensionMinor:x.pensionMinor,netMinor:x.netMinor}))};
  // Do not forward an unrestricted free-text field containing possible passwords to a remote provider.
  if(/(?:პაროლ|password|secret|token|\bGE\d{2}|\b\d{11}\b)/i.test(message))throw new AccountingError('SENSITIVE_AI_INPUT');
  s.json({message:await o.ai(message,safe,q.get('Accept-Language')||'ka'),summary:safe,realTransfersEnabled:false});
 });
 return r;
}
