import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {createBankCheckout,readBogReceipt,type BogEnvironment} from './bank-gateway.js';
import {bogCheckoutConnection,getBogEnvironment,isBogCheckoutAvailable} from './bog-checkout-flow.js';
import {storage} from './storage.js';
import {COLOR_TERMS_VERSION} from './card-color-terms.js';

export type ColorKind='craftsman'|'restaurant';
type Query=Pick<Pool,'query'>|Pick<PoolClient,'query'>;
const schema='masterboy_card_color';
const idPattern=/^[a-zA-Z0-9_-]{1,64}$/;
const uuidPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export class ColorError extends Error {constructor(readonly status:number,readonly code:string){super(code);}}
function reject(status:number,code:string):never{throw new ColorError(status,code);}
export function validColorKind(kind:unknown):kind is ColorKind{return kind==='craftsman'||kind==='restaurant';}
export function validColorId(id:unknown):id is string{return typeof id==='string'&&idPattern.test(id);}
export const colorOrderId=(id:unknown):id is string=>typeof id==='string'&&uuidPattern.test(id);
async function tx<T>(pool:Pool,work:(client:PoolClient)=>Promise<T>):Promise<T>{
 const client=await pool.connect();
 try{await client.query('BEGIN');const result=await work(client);await client.query('COMMIT');return result;}
 catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
async function lock(client:PoolClient,kind:ColorKind,id:string){
 await client.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',['masterboy_card_color:'+kind,id]);
}
async function staff(q:Query,actor:string){
 if(!(await q.query("SELECT 1 FROM public.users WHERE id=$1 AND status='ACTIVE' AND 'SUPER_ADMIN'=ANY(roles::text[])",[actor])).rows.length)reject(403,'COLOR_FORBIDDEN');
}
// Same eligibility as the existing public membership, plus valid listing for
// the represented profession. Read the current term, never trust a client timer.
export async function colorMembership(q:Query,kind:ColorKind,id:string){
 if(!validColorId(id))reject(400,'COLOR_INVALID_ID');
 const result=kind==='craftsman'?await q.query(`SELECT m.id,c.user_id AS owner_id,m.expires_at AS ends_at,c.id AS subject_id
 FROM public.top15_memberships m JOIN public.craftsmen c ON c.id=m.craftsman_id
 JOIN public.users u ON u.id=c.user_id
 WHERE m.id=$1 AND m.status='ACTIVE' AND m.starts_at<=clock_timestamp() AND m.expires_at>clock_timestamp()
 AND c.city_id=m.city_id AND c.status IN ('ACTIVE','EXPIRED') AND u.status='ACTIVE' AND 'CRAFTSMAN'=ANY(u.roles::text[])
 AND ((m.profession_id=c.profession_id AND EXISTS(SELECT 1 FROM public.craftsman_listings l WHERE l.craftsman_id=c.id AND l.status='ACTIVE' AND l.expires_at>clock_timestamp()))
 OR (m.profession_id<>c.profession_id AND EXISTS(SELECT 1 FROM public.craftsman_additional_professions l WHERE l.craftsman_id=c.id AND l.profession_id=m.profession_id AND l.status='ACTIVE' AND l.expires_at>clock_timestamp())))`,[id])
 :await q.query(`SELECT o.id::text,r.owner_user_id AS owner_id,o.ends_at,r.id AS subject_id,r.city_id
 FROM masterboy_restaurant_top15.orders o JOIN public.restaurants r ON r.id=o.restaurant_id
 JOIN public.users u ON u.id=r.owner_user_id JOIN public.cities c ON c.id=r.city_id
 WHERE o.id::text=$1 AND o.state='ACTIVE' AND o.starts_at<=clock_timestamp() AND o.ends_at>clock_timestamp()
 AND o.city_id=r.city_id AND r.status='ACTIVE' AND c.is_active AND u.status='ACTIVE' AND 'RESTAURANT_OWNER'=ANY(u.roles::text[])`,[id]);
 return result.rows[0] as {id:string;owner_id:string;ends_at:Date;subject_id:string;city_id?:string}|undefined;
}
async function cityColorReady(q:Query){
 return (await q.query("SELECT to_regclass('masterboy_card_color.restaurant_city_prices') IS NOT NULL AS ready")).rows[0]?.ready===true;
}
export async function restaurantColorFees(q:Query, cityIds:string[]):Promise<Array<{cityId:string;amountMinor:number|null;overridden:boolean}>>{
 const ready=await cityColorReady(q);
 const {rows}=await q.query(`SELECT c.id AS "cityId", ${ready?'CASE WHEN p.city_id IS NOT NULL THEN p.amount_minor ELSE g.amount_minor END':'g.amount_minor'} AS "amountMinor",
 ${ready?'p.city_id IS NOT NULL':'false'} AS overridden FROM public.cities c
 CROSS JOIN ${schema}.prices g ${ready?`LEFT JOIN ${schema}.restaurant_city_prices p ON p.city_id=c.id`:''}
 WHERE c.is_active AND c.id=ANY($1::varchar[]) AND g.kind='restaurant' ORDER BY c.id`,[cityIds]);
 return rows;
}
async function state(q:Query,kind:ColorKind,id:string,cityId?:string){
 const {rows:[r]}=await q.query(`SELECT COALESCE((SELECT enabled FROM ${schema}.grants WHERE kind=$1 AND membership_id=$2),false) AS granted,
 (SELECT amount_minor FROM ${schema}.prices WHERE kind=$1) AS amount_minor,
 (SELECT row_to_json(o) FROM (SELECT id,state,amount_minor,request_key,redirect_url,review_reason FROM ${schema}.orders WHERE kind=$1 AND membership_id=$2 ORDER BY CASE state WHEN 'PAID' THEN 0 WHEN 'PENDING' THEN 1 WHEN 'REVIEW' THEN 2 ELSE 3 END,created_at DESC LIMIT 1) o) AS purchase`,[kind,id]);
 const amountMinor=kind==='restaurant'&&cityId ? (await restaurantColorFees(q,[cityId]))[0]?.amountMinor??null : r.amount_minor as number|null;
 return {granted:r.granted as boolean,amountMinor,purchase:r.purchase as any,
   paid:r.purchase?.state==='PAID',highlighted:r.granted||r.purchase?.state==='PAID'};
}
export async function colorQuote(pool:Pool,kind:ColorKind,id:string,actor:string,admin=false){
 if(admin)await staff(pool,actor);
 const member=await colorMembership(pool,kind,id);
 if(!member||!admin&&member.owner_id!==actor)reject(404,'COLOR_NOT_ELIGIBLE');
 return {...await state(pool,kind,id,member.city_id),endsAt:member.ends_at,termsVersion:COLOR_TERMS_VERSION,paidCheckoutAvailable:isBogCheckoutAvailable()};
}
export async function colorPrices(pool:Pool,actor:string){
 await staff(pool,actor);
 const {rows}=await pool.query(`SELECT kind,amount_minor AS "amountMinor" FROM ${schema}.prices ORDER BY kind`);
 return rows;
}
export async function setColorPrice(pool:Pool,actor:string,kind:ColorKind,amount:unknown){
 if(amount!==null&&(!Number.isSafeInteger(amount)||Number(amount)<1||Number(amount)>10000000))reject(400,'COLOR_INVALID_PRICE');
 await staff(pool,actor);
 await pool.query(`UPDATE ${schema}.prices SET amount_minor=$2,updated_by=$3,updated_at=clock_timestamp() WHERE kind=$1`,[kind,amount,actor]);
 return colorPrices(pool,actor);
}
export async function restaurantColorAdminPrices(pool:Pool,actor:string){
 await staff(pool,actor);
 if(!await cityColorReady(pool))reject(503,'COLOR_CITY_TARIFFS_UNAVAILABLE');
 const global=(await pool.query(`SELECT amount_minor FROM ${schema}.prices WHERE kind='restaurant'`)).rows[0];
 const ids=(await pool.query('SELECT id FROM public.cities WHERE is_active')).rows.map(r=>r.id as string);
 return {defaultAmountMinor:global?.amount_minor??null,cities:await restaurantColorFees(pool,ids)};
}
type ColorSnapshot={defaultAmountMinor:number|null;overrides:{cityId:string;amountMinor:number|null}[]};
const validMinor=(amount:unknown):amount is number|null=>amount===null||(typeof amount==='number'&&Number.isSafeInteger(amount)&&amount>=1&&amount<=10000000);
function snapshotKey(raw:unknown){
 if(!raw||typeof raw!=='object')return null;
 const value=raw as Partial<ColorSnapshot>;
 if(!validMinor(value.defaultAmountMinor)||!Array.isArray(value.overrides)||value.overrides.length>1000||
   value.overrides.some(row=>!row||!validColorId(row.cityId)||!validMinor(row.amountMinor))||
   new Set(value.overrides.map(r=>r.cityId)).size!==value.overrides.length)return null;
 return JSON.stringify([value.defaultAmountMinor,value.overrides.map(r=>[r.cityId,r.amountMinor]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
}
export async function setRestaurantColorCityPrice(pool:Pool,actor:string,scope:unknown,amount:unknown,inherit:unknown,expected?:unknown){
 if(scope!=='all'&&!validColorId(scope))reject(400,'COLOR_INVALID_CITY');
 if(typeof inherit!=='boolean'||(scope==='all'&&inherit)||(!inherit&&amount!==null&&(!Number.isSafeInteger(amount)||Number(amount)<1||Number(amount)>10000000)))
  reject(400,'COLOR_INVALID_PRICE');
 await tx(pool,async q=>{
  await staff(q,actor);
  if(!await cityColorReady(q))reject(503,'COLOR_CITY_TARIFFS_UNAVAILABLE');
  const {rows:[global]}=await q.query(`SELECT amount_minor FROM ${schema}.prices WHERE kind='restaurant' FOR UPDATE`);
  if(!global)reject(503,'COLOR_CITY_TARIFFS_UNAVAILABLE');
  if(scope==='all'){
   const {rows:overrides}=await q.query(`SELECT p.city_id AS "cityId",p.amount_minor AS "amountMinor" FROM ${schema}.restaurant_city_prices p
     JOIN public.cities c ON c.id=p.city_id WHERE c.is_active`);
   const expectedKey=snapshotKey(expected);
   if(!expectedKey||expectedKey!==snapshotKey({defaultAmountMinor:global.amount_minor,overrides}))reject(409,'COLOR_TARIFF_CONFLICT');
   await q.query(`UPDATE ${schema}.prices SET amount_minor=$1,updated_by=$2,updated_at=clock_timestamp() WHERE kind='restaurant'`,[amount,actor]);
   await q.query(`DELETE FROM ${schema}.restaurant_city_prices p USING public.cities c WHERE c.id=p.city_id AND c.is_active`);
  }else{
   if(!(await q.query('SELECT id FROM public.cities WHERE id=$1 AND is_active',[scope])).rows.length)reject(400,'COLOR_INVALID_CITY');
   if(inherit)await q.query(`DELETE FROM ${schema}.restaurant_city_prices WHERE city_id=$1`,[scope]);
   else await q.query(`INSERT INTO ${schema}.restaurant_city_prices(city_id,amount_minor,updated_by) VALUES($1,$2,$3)
    ON CONFLICT(city_id) DO UPDATE SET amount_minor=EXCLUDED.amount_minor,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp()`,[scope,amount,actor]);
  }
 });
 return restaurantColorAdminPrices(pool,actor);
}
export async function setColorGrant(pool:Pool,actor:string,kind:ColorKind,id:string,enabled:unknown){
 if(typeof enabled!=='boolean')reject(400,'COLOR_INVALID_GRANT');
 return tx(pool,async q=>{
  await staff(q,actor);await lock(q,kind,id);
  const member=await colorMembership(q,kind,id);if(!member)reject(404,'COLOR_NOT_ELIGIBLE');
  const current=await state(q,kind,id,member.city_id);
  if(current.purchase?.state==='PENDING'||current.purchase?.state==='REVIEW')reject(409,'COLOR_PAYMENT_PENDING');
  // Complimentary highlighting can be removed, but purchased service is never
  // revoked by this toggle. A refund is handled by the bank receipt ledger.
  await q.query(`INSERT INTO ${schema}.grants(kind,membership_id,enabled,updated_by) VALUES($1,$2,$3,$4)
   ON CONFLICT(kind,membership_id) DO UPDATE SET enabled=EXCLUDED.enabled,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp()`,[kind,id,enabled,actor]);
  return {...await state(q,kind,id,member.city_id),endsAt:member.ends_at};
 });
}
export type ColorReceipt={status:string;settledMinor:number|null;refundedMinor:number|null};
export type ColorBank={
 environment:BogEnvironment;available():boolean;
 checkout(id:string,amount:number,kind:ColorKind):Promise<{bankPaymentId:string;redirectUrl:string}>;
 receipt(id:string,bankId:string,amount:number):Promise<ColorReceipt>;
};
export function colorBank(environment=getBogEnvironment()):ColorBank{
 return {environment,available:()=>environment===getBogEnvironment()&&isBogCheckoutAvailable(),
 async checkout(id,amount,kind){
  const c=bogCheckoutConnection(environment);if(!c)reject(503,'COLOR_PAYMENT_UNAVAILABLE');
  return createBankCheckout({bank:'prov-bog',credentials:c.credentials,bogEnvironment:environment,
   paymentId:id,requestKey:id,amountMinor:amount,manualCapture:false,ttlMinutes:5,
   callbackUrl:`${c.origin}/api/v1/payments/bog/callback/${environment}`,
   returnUrl:`${c.origin}/?color_order=${id}&color_kind=${kind}`});
 },
 async receipt(id,bankId,amount){const c=bogCheckoutConnection(environment,false);if(!c)reject(503,'COLOR_PAYMENT_UNAVAILABLE');
  return readBogReceipt(c.credentials,environment,bankId,id,amount);}
 };
}
function view(row:any){return {id:row.id,kind:row.kind,membershipId:row.membership_id,state:row.state,amountMinor:row.amount_minor,
 requestKey:row.request_key,redirectUrl:row.state==='PENDING'?row.redirect_url:null,reviewReason:row.review_reason};}
export async function startColorPurchase(pool:Pool,kind:ColorKind,id:string,actor:string,input:any,bank=colorBank()){
 if(!colorOrderId(input?.requestKey)||!Number.isSafeInteger(input?.expectedAmountMinor)||input?.expectedAmountMinor<1||input?.termsVersion!==COLOR_TERMS_VERSION)
  reject(400,'COLOR_INVALID_PURCHASE');
 const order=await tx(pool,async q=>{
  await lock(q,kind,id);
  const m=await colorMembership(q,kind,id);if(!m||m.owner_id!==actor)reject(404,'COLOR_NOT_ELIGIBLE');
  const prior=(await q.query(`SELECT * FROM ${schema}.orders WHERE owner_id=$1 AND request_key=$2`,[actor,input.requestKey])).rows[0];
  if(prior){if(prior.kind!==kind||prior.membership_id!==id||prior.amount_minor!==input.expectedAmountMinor)reject(409,'COLOR_REQUEST_CONFLICT');return prior;}
  const existing=(await q.query(`SELECT * FROM ${schema}.orders WHERE kind=$1 AND membership_id=$2 AND state IN ('PENDING','PAID','REVIEW') ORDER BY CASE state WHEN 'PAID' THEN 0 WHEN 'PENDING' THEN 1 ELSE 2 END,created_at DESC LIMIT 1`,[kind,id])).rows[0];
  if(existing){if(existing.owner_id!==actor||existing.amount_minor!==input.expectedAmountMinor)reject(409,'COLOR_REQUEST_CONFLICT');return existing;}
  const s=await state(q,kind,id,m.city_id);
  if(s.highlighted)reject(409,'COLOR_ALREADY_ACTIVE');
  if(s.amountMinor!==input.expectedAmountMinor)reject(409,'COLOR_PRICE_CHANGED');
  if(!bank.available())reject(503,'COLOR_PAYMENT_UNAVAILABLE');
  // Do not sell a service whose membership can expire while checkout is open.
  if(new Date(m.ends_at).getTime()-Date.now()<5*60_000)reject(409,'COLOR_EXPIRING');
  return (await q.query(`INSERT INTO ${schema}.orders(id,kind,membership_id,owner_id,request_key,amount_minor,environment,terms_version,quoted_end)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [randomUUID(),kind,id,actor,input.requestKey,s.amountMinor,bank.environment,COLOR_TERMS_VERSION,m.ends_at])).rows[0];
 });
 if(order.state!=='PENDING'||order.redirect_url)return view(order);
 if(!bank.available()||bank.environment!==order.environment)reject(503,'COLOR_PAYMENT_UNAVAILABLE');
 // The durable UUID is the existing bank gateway's idempotency key; simultaneous
 // starts may request the same order but cannot create two distinct charges.
 const created=await bank.checkout(order.id,order.amount_minor,kind);
 const url=new URL(created.redirectUrl);
 if(url.protocol!=='https:'||url.hostname!==(bank.environment==='live'?'payment.bog.ge':'payment-sandbox.bog.ge')||url.port||url.username||url.password||
 !/^[A-Za-z0-9_-]{1,128}$/.test(created.bankPaymentId)||url.href.length>2048)reject(503,'COLOR_INVALID_BANK_REDIRECT');
 return tx(pool,async q=>{
  const row=(await q.query(`SELECT * FROM ${schema}.orders WHERE id=$1 FOR UPDATE`,[order.id])).rows[0];
  if(row.bank_id&&row.bank_id!==created.bankPaymentId)reject(409,'COLOR_BANK_MISMATCH');
  if(row.state!=='PENDING')return view(row);
  return view((await q.query(`UPDATE ${schema}.orders SET bank_id=$2,redirect_url=$3,updated_at=clock_timestamp() WHERE id=$1 RETURNING *`,[order.id,created.bankPaymentId,url.href])).rows[0]);
 });
}
export async function applyColorReceipt(pool:Pool,id:string,bankId:string,environment:BogEnvironment,receipt:ColorReceipt){
 return tx(pool,async q=>{
  const peek=(await q.query(`SELECT kind,membership_id FROM ${schema}.orders WHERE id=$1`,[id])).rows[0];if(!peek)reject(404,'COLOR_NOT_FOUND');
  await lock(q,peek.kind,peek.membership_id);
  const row=(await q.query(`SELECT * FROM ${schema}.orders WHERE id=$1 FOR UPDATE`,[id])).rows[0];
  if(row.environment!==environment||row.bank_id&&row.bank_id!==bankId)reject(409,'COLOR_BANK_MISMATCH');
  let next=row.state,gross=row.gross_minor,refund=row.refunded_minor,reason=row.review_reason;
  const settled=receipt.settledMinor,refunded=receipt.refundedMinor;
  if(row.state==='REFUNDED')return view(row);
  if(receipt.status==='completed'||receipt.status==='partial_completed'){
   if(row.state==='PAID'||row.state==='REVIEW')return view(row);
   if(settled!==row.amount_minor||refunded!==null&&refunded!==0){next='REVIEW';reason='PAYMENT_AMOUNT_MISMATCH';if(settled!==null&&Number.isInteger(settled)&&settled>=0&&settled<=row.amount_minor)gross=Math.max(gross,settled);}
   else{
    gross=row.amount_minor;
    const m=await colorMembership(q,row.kind,row.membership_id);
    const s=await state(q,row.kind,row.membership_id);
    if(row.state!=='PENDING'||!m||m.owner_id!==row.owner_id||s.granted){next='REVIEW';reason='PAYMENT_AFTER_ELIGIBILITY_LOST';}
    else{next='PAID';reason=null;}
   }
  }else if(receipt.status==='rejected'&&row.state==='PENDING'){
   if(settled!==null&&settled!==0){next='REVIEW';reason='FAILED_WITH_SETTLEMENT';}else next='FAILED';
  }else if(receipt.status==='refunded'||receipt.status==='refunded_partially'){
   if(settled===null||refunded===null||refunded<=0||refunded>row.amount_minor||
    (settled!==row.amount_minor&&settled+refunded!==row.amount_minor)||
    (receipt.status==='refunded'&&refunded!==row.amount_minor)||
    (receipt.status==='refunded_partially'&&refunded>=row.amount_minor)){
    reason='REFUND_AMOUNT_MISMATCH';if(row.state!=='PAID')next='REVIEW';
   }else{
    gross=row.amount_minor;refund=Math.max(refund,refunded);
    if(refund===gross){next='REFUNDED';reason=null;}
    else{reason='PARTIAL_REFUND';if(row.state!=='PAID')next='REVIEW';}
   }
  }
  return view((await q.query(`UPDATE ${schema}.orders SET state=$2,gross_minor=$3,refunded_minor=$4,review_reason=$5,bank_id=$6,
   redirect_url=CASE WHEN $2='PENDING' THEN redirect_url ELSE NULL END,updated_at=clock_timestamp() WHERE id=$1 RETURNING *`,
   [id,next,gross,refund,reason,bankId])).rows[0]);
 });
}
export async function reconcileColor(pool:Pool,id:string,actor?:string,signed?:{bankId:string;environment:BogEnvironment},bankFactory=colorBank){
 if(!colorOrderId(id))return null;
 const row=(await pool.query(`SELECT * FROM ${schema}.orders WHERE id=$1`,[id])).rows[0];
 if(!row||actor&&row.owner_id!==actor)return null;
 const bankId=row.bank_id||signed?.bankId;
 if(signed&&(row.environment!==signed.environment||row.bank_id&&row.bank_id!==signed.bankId))reject(409,'COLOR_BANK_MISMATCH');
 if(!bankId)return view(row);
 const receipt=await bankFactory(row.environment).receipt(id,bankId,row.amount_minor);
 return applyColorReceipt(pool,id,bankId,row.environment,receipt);
}
export async function colorCallback(id:string,bankId:string,environment:BogEnvironment){
 if(!storage.getStatus().databaseConfigured)return false;
 try{return !!await reconcileColor(storage.extensionDatabase(),id,undefined,{bankId,environment});}
 catch(e:any){if(e?.code==='42P01'||e?.code==='3F000')return false;throw e;}
}
export async function reconcilePendingColors(){
 if(!storage.getStatus().databaseConfigured)return;
 const pool=storage.extensionDatabase();
 try{
  // Unlinked orders never disclosed a bank URL; expire only after enough time
  // for idempotent checkout recovery. A late signed settlement goes to review.
  await pool.query(`UPDATE ${schema}.orders SET state='FAILED',updated_at=clock_timestamp()
   WHERE state='PENDING' AND bank_id IS NULL AND created_at<clock_timestamp()-interval '15 minutes'`);
  const row=(await pool.query(`SELECT id FROM ${schema}.orders WHERE bank_id IS NOT NULL AND
   (state='PENDING' OR state='PAID' AND quoted_end>clock_timestamp() OR state='REVIEW') ORDER BY updated_at,id LIMIT 1`)).rows[0];
  if(row)try{await reconcileColor(pool,row.id);}finally{await pool.query(`UPDATE ${schema}.orders SET updated_at=clock_timestamp() WHERE id=$1`,[row.id]);}
 }catch(e:any){if(e?.code!=='42P01'&&e?.code!=='3F000')throw e;}
}
export async function listColorReviews(pool:Pool,actor:string,kind:ColorKind){
 await staff(pool,actor);
 return (await pool.query(`SELECT id,membership_id AS "membershipId",amount_minor AS "amountMinor",review_reason AS reason,state
  FROM ${schema}.orders WHERE kind=$1 AND review_reason IS NOT NULL ORDER BY updated_at DESC LIMIT 50`,[kind])).rows;
}
