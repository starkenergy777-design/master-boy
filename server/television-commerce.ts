// Isolated advertising-order ledger; no writes to other product/payment tables.
import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import type {BogEnvironment} from './bank-gateway.js';
import type {ExternalBannerEntry} from './external-banner.js';

export const TV_PAYMENT_TERMS='2026-12-24-tv-package-v1';
export type TvOrderState='PENDING'|'ACTIVE'|'FAILED'|'REVIEW'|'REFUNDED';
type Order={id:string;ad_id:string;owner_id:string;request_key:string;amount_minor:number;duration_days:number;environment:BogEnvironment;bank_id:string|null;redirect_url:string|null;state:TvOrderState;settled_minor:number;refunded_minor:number;starts_at:Date|null;expires_at:Date|null;paid_at:Date|null};
export type TvGateway={environment:BogEnvironment;available:()=>boolean;create:(id:string,amount:number)=>Promise<{bankId:string;redirectUrl:string}>;receipt:(id:string,bankId:string,amount:number)=>Promise<{status:string;settledMinor:number|null;refundedMinor:number|null}>};
export type TvPartner={adId:string;ownerId:string;amountMinor:number;durationDays:number;eligible:boolean};
export type TvPaidPeriod={startsAt:string;expiresAt:string;paidAt:string};
export class TvCommerceError extends Error{constructor(readonly status:number,readonly code:string){super(code);}}
const reject=(status:number,code:string):never=>{throw new TvCommerceError(status,code);};
export const validTvOrderId=(id:unknown):id is string=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
const display=(o:Order)=>({id:o.id,state:o.state,amountMinor:o.amount_minor,durationDays:o.duration_days,currency:'GEL',...(o.state==='PENDING'&&o.redirect_url?{redirectUrl:o.redirect_url}:{}),expiresAt:o.expires_at?new Date(o.expires_at).toISOString():null});
type Sql=Pick<Pool,'query'>|Pick<PoolClient,'query'>;
async function tx<T>(pool:Pool,fn:(c:PoolClient)=>Promise<T>){const c=await pool.connect();try{await c.query('BEGIN');const value=await fn(c);await c.query('COMMIT');return value;}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}}
const order=(c:Sql,id:string,lock=false)=>c.query<Order>(`SELECT * FROM masterboy_tv.orders WHERE id=$1 ${lock?'FOR UPDATE':''}`,[id]).then(r=>r.rows[0]);
// The deployment-writer-protected row serializes orders with manual grants and
// restore actions. An initially empty setting need not be created by payment.
async function lockControl(c:Sql){await c.query("SELECT secret_name FROM public.server_secrets WHERE secret_name='provider_config' FOR UPDATE");}
export async function paidTvPeriods(sql:Sql,adId:string,ownerId:string,environment:BogEnvironment):Promise<TvPaidPeriod[]>{
 const {rows}=await sql.query<Pick<Order,'starts_at'|'expires_at'|'paid_at'>>("SELECT starts_at,expires_at,paid_at FROM masterboy_tv.orders WHERE ad_id=$1 AND owner_id=$2 AND environment=$3 AND state='ACTIVE' AND settled_minor=amount_minor AND refunded_minor=0 AND starts_at IS NOT NULL AND expires_at IS NOT NULL AND paid_at IS NOT NULL ORDER BY expires_at DESC",[adId,ownerId,environment]);
 return rows.map(r=>({startsAt:new Date(r.starts_at!).toISOString(),expiresAt:new Date(r.expires_at!).toISOString(),paidAt:new Date(r.paid_at!).toISOString()}));
}
export function currentPaidTvPeriod(periods:TvPaidPeriod[],now=Date.now()){
 return periods.find(p=>Date.parse(p.startsAt)<=now&&Date.parse(p.expiresAt)>now);
}
export function upcomingPaidTvPeriod(periods:TvPaidPeriod[],now=Date.now()){
 return periods.find(p=>Date.parse(p.expiresAt)>now);
}
export async function pendingTvOrders(sql:Sql,adId:string,ownerId:string){
 return (await sql.query<Order>("SELECT * FROM masterboy_tv.orders WHERE ad_id=$1 AND owner_id=$2 AND state IN ('PENDING','REVIEW') ORDER BY created_at DESC",[adId,ownerId])).rows.map(o=>{const resumable=o.environment===(process.env.BOG_PAYMENT_ENV==='sandbox'?'sandbox':'live');return {...display(o),...(resumable?{}:{redirectUrl:undefined}),resumable};});
}
export async function ownedTvOrder(sql:Sql,id:string,adId:string,ownerId:string){
 if(!validTvOrderId(id))reject(404,'TV_ORDER_NOT_FOUND');const o=await order(sql,id);
 if(!o||o.ad_id!==adId||o.owner_id!==ownerId)reject(404,'TV_ORDER_NOT_FOUND');return o;
}
// One deployment writer already fences database changes. This per-partner
// mutex also prevents a grant racing an in-flight settlement within that writer.
const partnerLocks=new Map<string,Promise<void>>();
export async function withTvPartnerLock<T>(adId:string,work:()=>Promise<T>):Promise<T>{
 const previous=partnerLocks.get(adId);let release!:()=>void;
 const current=new Promise<void>(r=>release=r);partnerLocks.set(adId,current);
 try{await previous;return await work();}finally{release();if(partnerLocks.get(adId)===current)partnerLocks.delete(adId);}
}
const checkoutFlights=new Map<string,Promise<ReturnType<typeof display>>>();
async function ensureCheckout(pool:Pool,o:Order,gateway:TvGateway):Promise<ReturnType<typeof display>>{
 const existing=checkoutFlights.get(o.id);if(existing)return existing;
 const work=(async()=>{
 const fresh=await order(pool,o.id);if(!fresh)reject(404,'TV_ORDER_NOT_FOUND');
 return ensureCheckoutOnce(pool,fresh,gateway);
 })();
 checkoutFlights.set(o.id,work);
 try{return await work;}finally{if(checkoutFlights.get(o.id)===work)checkoutFlights.delete(o.id);}
}
async function ensureCheckoutOnce(pool:Pool,o:Order,gateway:TvGateway){
 if(o.environment!==gateway.environment)reject(409,'TV_ORDER_ENVIRONMENT_CHANGED');
 if(o.state!=='PENDING'||o.redirect_url)return display(o);
 if(!gateway.available())reject(503,'PAYMENT_PROVIDER_NOT_READY');
 const created=await gateway.create(o.id,o.amount_minor);
 const url=new URL(created.redirectUrl);
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(created.bankId)||url.protocol!=='https:'||url.port||url.username||url.password||url.hostname!==(gateway.environment==='live'?'payment.bog.ge':'payment-sandbox.bog.ge'))reject(503,'TV_PAYMENT_UNAVAILABLE');
 return tx(pool,async c=>{const fresh=await order(c,o.id,true);if(!fresh||fresh.bank_id&&fresh.bank_id!==created.bankId)reject(409,'TV_BANK_ORDER_MISMATCH');
  if(fresh.state==='PENDING')await c.query('UPDATE masterboy_tv.orders SET bank_id=$2,redirect_url=$3,updated_at=now() WHERE id=$1',[o.id,created.bankId,url.toString()]);
  return display((await order(c,o.id))!);
 });
}
export async function startTvOrder(pool:Pool,partner:TvPartner,input:{requestKey:unknown;expectedAmountMinor:unknown;expectedDurationDays:unknown;termsVersion:unknown},gateway:TvGateway){
 if(!validTvOrderId(input.requestKey)||!Number.isSafeInteger(input.expectedAmountMinor)||!Number.isInteger(input.expectedDurationDays))reject(400,'TV_INVALID_ORDER');
 if(!partner.eligible||input.termsVersion!==TV_PAYMENT_TERMS)reject(409,'TV_PAYMENT_TERMS_REQUIRED');
 if(!Number.isSafeInteger(partner.amountMinor)||partner.amountMinor<1||partner.amountMinor>100000000||!Number.isInteger(partner.durationDays)||partner.durationDays<1||partner.durationDays>3650)reject(409,'TV_INVALID_PACKAGE');
 if(input.expectedAmountMinor!==partner.amountMinor||input.expectedDurationDays!==partner.durationDays)reject(409,'TV_PRICE_CHANGED');
 const o=await withTvPartnerLock(partner.adId,()=>tx(pool,async c=>{
  await lockControl(c);
  const previous=(await c.query<Order>('SELECT * FROM masterboy_tv.orders WHERE ad_id=$1 AND owner_id=$2 AND request_key=$3',[partner.adId,partner.ownerId,input.requestKey])).rows[0];
  if(previous){if(previous.environment!==gateway.environment)reject(409,'TV_ORDER_ENVIRONMENT_CHANGED');if(previous.amount_minor!==partner.amountMinor||previous.duration_days!==partner.durationDays)reject(409,'TV_PRICE_CHANGED');return previous;}
  const pending=(await c.query<Order>("SELECT * FROM masterboy_tv.orders WHERE ad_id=$1 AND state IN ('PENDING','REVIEW')",[partner.adId])).rows[0];
  if(pending){if(pending.environment!==gateway.environment)reject(409,'TV_ORDER_ENVIRONMENT_CHANGED');if(pending.owner_id!==partner.ownerId||pending.state==='REVIEW'||pending.amount_minor!==partner.amountMinor||pending.duration_days!==partner.durationDays)reject(409,'TV_ORDER_PENDING');return pending;}
  if(!gateway.available())reject(503,'PAYMENT_PROVIDER_NOT_READY');
  return (await c.query<Order>(`INSERT INTO masterboy_tv.orders(id,ad_id,owner_id,request_key,amount_minor,duration_days,environment,terms_version,state)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,'PENDING') RETURNING *`,[randomUUID(),partner.adId,partner.ownerId,input.requestKey,partner.amountMinor,partner.durationDays,gateway.environment,TV_PAYMENT_TERMS])).rows[0];
 }));
 return ensureCheckout(pool,o,gateway);
}
// Only verified bank receipts enter this ledger. A late/conflicting receipt is
// recorded for review, not silently applied to another advertising account.
export async function reconcileTvOrder(pool:Pool,id:string,gateway:TvGateway,readPartner:(adId:string,ownerId:string)=>TvPartner|undefined,readControl:(sql:Sql)=>Promise<ExternalBannerEntry>,signedBankId?:string){
 if(!validTvOrderId(id))return null;
 const original=await order(pool,id);if(!original)return null;
 if(original.environment!==gateway.environment||original.bank_id&&signedBankId&&original.bank_id!==signedBankId)reject(409,'TV_BANK_ORDER_MISMATCH');
 const bankId=original.bank_id??signedBankId;
 if(!bankId)return ensureCheckout(pool,original,gateway);
 const receipt=await gateway.receipt(id,bankId,original.amount_minor);
 const reconciled=await withTvPartnerLock(original.ad_id,()=>tx(pool,async c=>{
  await lockControl(c);
  const o=await order(c,id,true);if(!o||o.environment!==gateway.environment||o.bank_id&&o.bank_id!==bankId)reject(409,'TV_BANK_ORDER_MISMATCH');
  const update=async(state:TvOrderState,settled=o.settled_minor,refund=o.refunded_minor)=>{await c.query('UPDATE masterboy_tv.orders SET state=$2,bank_id=$3,settled_minor=$4,refunded_minor=$5,updated_at=now(),paid_at=CASE WHEN $4>0 THEN coalesce(paid_at,now()) ELSE paid_at END,redirect_url=NULL WHERE id=$1',[id,state,bankId,settled,refund]);};
  if(receipt.status==='refunded'||receipt.status==='refunded_partially'){
   const r=receipt.refundedMinor,s=receipt.settledMinor;
   if(r===null||s===null||r<=0||r>o.amount_minor||s!==o.amount_minor&&s+r!==o.amount_minor||r<o.refunded_minor||receipt.status==='refunded'&&r!==o.amount_minor||receipt.status==='refunded_partially'&&r>=o.amount_minor)reject(409,'TV_BANK_ORDER_MISMATCH');
   await update('REFUNDED',o.amount_minor,r!);
  }else if(receipt.status==='completed'||receipt.status==='partial_completed'){
   if(o.state==='PENDING'||o.state==='FAILED'){
    if(receipt.settledMinor!==o.amount_minor||(receipt.refundedMinor??0)!==0){const actual=receipt.settledMinor??0;if(!Number.isSafeInteger(actual)||actual<0||actual>2147483647)reject(409,'TV_BANK_ORDER_MISMATCH');await update('REVIEW',actual);return display((await order(c,id))!);}
    const partner=readPartner(o.ad_id,o.owner_id);
    if(!partner?.eligible||o.state==='FAILED'){await update('REVIEW',o.amount_minor);return display((await order(c,id))!);}
    const control=await readControl(c);
    const grant=Object.hasOwn(control.grants,o.ad_id)?control.grants[o.ad_id]:undefined;
    const now=Date.now(),periods=await paidTvPeriods(c,o.ad_id,o.owner_id,o.environment);
    const starts=new Date(Math.max(now,grant?Date.parse(grant.until):0,...periods.map(p=>Date.parse(p.expiresAt))));
    const expires=new Date(starts.getTime()+o.duration_days*86400000);
    await c.query("UPDATE masterboy_tv.orders SET starts_at=$2,expires_at=$3 WHERE id=$1",[id,starts,expires]);
    await update('ACTIVE',o.amount_minor);
   }
  }else if(receipt.status==='rejected'&&o.state==='PENDING')await update('FAILED');
  else if(o.state==='PENDING'&&!o.bank_id)await c.query('UPDATE masterboy_tv.orders SET bank_id=$2,updated_at=now() WHERE id=$1',[id,bankId]);
  return display((await order(c,id))!);
 }));
 if(reconciled.state==='PENDING'&&!reconciled.redirectUrl&&gateway.available()){const fresh=await order(pool,id);if(fresh)return ensureCheckout(pool,fresh,gateway);}
 return reconciled;
}
