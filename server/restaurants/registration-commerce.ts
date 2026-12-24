import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {db,verifyPassword} from '../db.js';
import type {ExistingRestaurantBogGateway} from './top15-bank.js';
import {insertRestaurantOwner,RestaurantOwnerError,type RestaurantInput} from './owner.js';
import type {RestaurantBankEnvironment} from './top15.js';

const tariffs='masterboy_restaurant_top15.registration_tariffs';
const orders='masterboy_restaurant_top15.registration_orders';
const scopeKey=/^[a-z0-9_-]{1,64}$/i;
export const registrationOrderId=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
type Query=Pick<Pool,'query'>|Pick<PoolClient,'query'>;
type Order={id:string;account_phone:string|null;password_hash:string|null;venue:RestaurantInput|null; city_id:string;amount_minor:number;environment:RestaurantBankEnvironment;bank_id:string|null;redirect_url:string|null;state:'PENDING'|'ACTIVE'|'FAILED'|'REVIEW'|'REFUNDED';settled_minor:number;refunded_minor:number};
const fail=(status:number,code:string):never=>{throw new RestaurantOwnerError(status,code);};
const publicOrder=(o:Order)=>({id:o.id,state:o.state,amountMinor:o.amount_minor,redirectUrl:o.state==='PENDING'?o.redirect_url:null});

export async function restaurantRegistrationTableReady(c:Query){
  return (await c.query("SELECT to_regclass('masterboy_restaurant_top15.registration_tariffs') IS NOT NULL AS ready")).rows[0]?.ready===true;
}
const findOrder=async(c:Query,id:string,lock=false)=>(await c.query<Order>(`SELECT * FROM ${orders} WHERE id=$1 ${lock?'FOR UPDATE':''}`,[id])).rows[0];
const defaultLock=async(c:PoolClient)=>{await c.query(`SELECT scope FROM ${tariffs} WHERE scope='*' FOR UPDATE`);};
async function tx<T>(pool:Pool,fn:(c:PoolClient)=>Promise<T>){const c=await pool.connect();try{await c.query('BEGIN');const value=await fn(c);await c.query('COMMIT');return value;}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}}
async function activeCity(c:Query,cityId:string){if(!scopeKey.test(cityId)||!(await c.query('SELECT id FROM public.cities WHERE id=$1 AND is_active',[cityId])).rows.length)fail(400,'INVALID_RESTAURANT_CITY');}
export async function restaurantRegistrationFee(c:Query,cityId:string){
 await activeCity(c,cityId);
 if(!await restaurantRegistrationTableReady(c))return fail(503,'RESTAURANT_REGISTRATION_PRICE_UNAVAILABLE');
 const row=(await c.query<{amount_minor:number}>(`SELECT amount_minor FROM ${tariffs} WHERE scope=$1 OR scope='*' ORDER BY (scope=$1) DESC LIMIT 1`,[cityId])).rows[0];
 return row?.amount_minor??fail(503,'RESTAURANT_REGISTRATION_PRICE_UNAVAILABLE');
}
async function requireAdmin(c:Query,userId:string){
 if(!(await c.query("SELECT id FROM public.users WHERE id=$1 AND status='ACTIVE' AND 'SUPER_ADMIN'=ANY(roles::text[])",[userId])).rows.length)fail(403,'RESTAURANT_REGISTRATION_FORBIDDEN');
}
export async function restaurantRegistrationTariffs(pool:Pool,userId:string){
 await requireAdmin(pool,userId);
 if(!await restaurantRegistrationTableReady(pool))fail(503,'RESTAURANT_REGISTRATION_PRICE_UNAVAILABLE');
 return (await pool.query<{cityId:string;amountMinor:number}>(`SELECT scope AS "cityId",amount_minor AS "amountMinor" FROM ${tariffs} ORDER BY scope`)).rows;
}
export async function saveRestaurantRegistrationTariff(pool:Pool,userId:string,scope:string,amount:number|null,replaceAll:boolean,expected?:unknown){
 if(scope!=='*'&&!scopeKey.test(scope)||amount===null&&scope==='*'||amount!==null&&(!Number.isSafeInteger(amount)||amount<0||amount>10000000)||replaceAll&&scope!=='*')fail(400,'INVALID_RESTAURANT_REGISTRATION_PRICE');
 return tx(pool,async c=>{
  await requireAdmin(c,userId);
  if(!await restaurantRegistrationTableReady(c))fail(503,'RESTAURANT_REGISTRATION_PRICE_UNAVAILABLE');
  await defaultLock(c);
  if(scope!=='*')await activeCity(c,scope);
  if(replaceAll){
   const {rows}=await c.query(`SELECT scope AS "cityId",amount_minor AS "amountMinor" FROM ${tariffs}
    WHERE scope<>'*' AND scope IN (SELECT id FROM public.cities WHERE is_active)`);
   const entries=Array.isArray(expected)?expected:[], prior=new Map(entries.map(x=>[x?.cityId,x?.amountMinor]));
   if(entries.length!==rows.length||prior.size!==rows.length||rows.some(r=>!prior.has(r.cityId)||prior.get(r.cityId)!==r.amountMinor))
    fail(409,'RESTAURANT_TARIFFS_CHANGED');
   await c.query(`DELETE FROM ${tariffs} WHERE scope<>'*' AND scope IN (SELECT id FROM public.cities WHERE is_active)`);
  }
  if(amount===null)await c.query(`DELETE FROM ${tariffs} WHERE scope=$1`,[scope]);
  else await c.query(`INSERT INTO ${tariffs}(scope,amount_minor) VALUES($1,$2) ON CONFLICT(scope) DO UPDATE SET amount_minor=excluded.amount_minor`,[scope,amount]);
  return {ok:true};
 });
}

export async function prepareRestaurantRegistration(pool:Pool,input:{venue:RestaurantInput;phone:string;password:string;passwordHash:string;expectedAmountMinor?:unknown;termsVersion?:unknown;bank?:ExistingRestaurantBogGateway; purchasesPaused?:boolean; requireSms:()=>Promise<void>}){
 // The SMS service uses the same pool and consumes an in-memory, one-use proof.
 // Resolve it before reserving a transaction connection; recheck the live tariff below.
 const ready=await restaurantRegistrationTableReady(pool);
 const previous=ready?(await pool.query<Order>(`SELECT * FROM ${orders} WHERE account_phone=$1 AND state='PENDING'
  AND (bank_id IS NOT NULL OR created_at>=clock_timestamp()-interval '30 minutes')`,[input.phone])).rows[0]:undefined;
 if(previous){
  if(input.purchasesPaused)return fail(503,'GLOBAL_PURCHASE_PAUSED');
  if(!verifyPassword(input.password,previous.password_hash??undefined)||previous.city_id!==input.venue.cityId||(previous.venue?.businessKind!=null&&previous.venue.businessKind!==input.venue.businessKind))return fail(409,'RESTAURANT_REGISTRATION_PENDING');
  return {order:previous};
 }
 const preview=await restaurantRegistrationFee(pool,input.venue.cityId);
 if(preview>0&&input.purchasesPaused)return fail(503,'GLOBAL_PURCHASE_PAUSED');
 if((input.expectedAmountMinor!==undefined||preview>0)&&input.expectedAmountMinor!==preview)return fail(409,'RESTAURANT_REGISTRATION_PRICE_CHANGED');
 if(preview>0&&(!input.bank?.isAvailable()||input.termsVersion!==input.bank.activeFinancialTermsVersion))return fail(409,'RESTAURANT_REGISTRATION_PAYMENT_UNAVAILABLE_OR_TERMS_REQUIRED');
 await input.requireSms();
 return tx(pool,async c=>{
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['masterboy-restaurant-registration:'+input.phone]);
  const ready=await restaurantRegistrationTableReady(c);
  if(ready)await defaultLock(c);
  await activeCity(c,input.venue.cityId);
  if(ready){
   await c.query(`UPDATE ${orders} SET state='FAILED',account_phone=NULL,password_hash=NULL,venue=NULL,updated_at=clock_timestamp()
    WHERE account_phone=$1 AND state='PENDING' AND bank_id IS NULL AND created_at<clock_timestamp()-interval '30 minutes'`,[input.phone]);
   const previous=(await c.query<Order>(`SELECT * FROM ${orders} WHERE account_phone=$1 AND state='PENDING'`,[input.phone])).rows[0];
   if(previous){
    if(input.purchasesPaused)return fail(503,'GLOBAL_PURCHASE_PAUSED');
    if(!verifyPassword(input.password,previous.password_hash??undefined)||previous.city_id!==input.venue.cityId||(previous.venue?.businessKind!=null&&previous.venue.businessKind!==input.venue.businessKind))fail(409,'RESTAURANT_REGISTRATION_PENDING');
    return {order:previous};
   }
  }
  const amount=await restaurantRegistrationFee(c,input.venue.cityId);
  if(amount>0&&input.purchasesPaused)return fail(503,'GLOBAL_PURCHASE_PAUSED');
  if((input.expectedAmountMinor!==undefined&&input.expectedAmountMinor!==amount)||(amount>0&&input.expectedAmountMinor!==amount))fail(409,'RESTAURANT_REGISTRATION_PRICE_CHANGED');
  if(amount>0&&(!input.bank?.isAvailable()||input.termsVersion!==input.bank.activeFinancialTermsVersion))fail(409,'RESTAURANT_REGISTRATION_PAYMENT_UNAVAILABLE_OR_TERMS_REQUIRED');
  if(amount===0){
   const credentials={userId:randomUUID(),restaurantId:randomUUID(),accountPhone:input.phone,passwordHash:input.passwordHash};
   return {...await insertRestaurantOwner(c,credentials,input.venue),credentials};
  }
  if((await c.query('SELECT id FROM public.users WHERE phone=$1',[input.phone])).rows.length)fail(409,'PHONE_ALREADY_ASSIGNED');
  const {rows:[order]}=await c.query<Order>(`INSERT INTO ${orders}(id,account_phone,password_hash,venue,city_id,amount_minor,environment,terms_version,state)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,'PENDING') RETURNING *`,
    [randomUUID(),input.phone,input.passwordHash,JSON.stringify(input.venue),input.venue.cityId,amount,input.bank!.environment,input.bank!.activeFinancialTermsVersion]);
  return {order};
 });
}
export async function openRestaurantRegistrationCheckout(pool:Pool,order:Order,bank?:ExistingRestaurantBogGateway){
 if(order.state!=='PENDING'||order.redirect_url)return publicOrder(order);
 const active=bank;
 if(!active||!active.isAvailable()||active.environment!==order.environment)return fail(503,'RESTAURANT_REGISTRATION_PAYMENT_UNAVAILABLE');
 const created=await active.createOrder({id:order.id,amountMinor:order.amount_minor,environment:order.environment});
 const url=new URL(created.redirectUrl);
 const host=order.environment==='live'?'payment.bog.ge':'payment-sandbox.bog.ge';
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(created.bankId)||url.protocol!=='https:'||url.hostname!==host||url.username||url.password||url.port)fail(503,'RESTAURANT_REGISTRATION_PAYMENT_UNAVAILABLE');
 return tx(pool,async c=>{
  const fresh=await findOrder(c,order.id,true);
  if(!fresh||fresh.bank_id&&fresh.bank_id!==created.bankId)return fail(409,'RESTAURANT_REGISTRATION_BANK_MISMATCH');
  if(fresh.state!=='PENDING')return publicOrder(fresh);
  const {rows:[updated]}=await c.query<Order>(`UPDATE ${orders} SET bank_id=$2,redirect_url=$3,updated_at=clock_timestamp() WHERE id=$1 RETURNING *`,[order.id,created.bankId,url.toString()]);
  return publicOrder(updated);
 });
}

export async function readRestaurantRegistrationOrder(pool:Pool,id:string){
 if(!registrationOrderId.test(id)||!await restaurantRegistrationTableReady(pool))return null;
 const o=await findOrder(pool,id);
 // The public return URL can report state only, never credentials, the payment URL or contact information.
 return o?{id:o.id,state:o.state}:null;
}
export async function reconcileRestaurantRegistration(pool:Pool,id:string,bank:ExistingRestaurantBogGateway,signedBankId?:string){
 if(!registrationOrderId.test(id)||!await restaurantRegistrationTableReady(pool))return null;
 const initial=await findOrder(pool,id);
 if(!initial)return null;
 const bankId=initial.bank_id??signedBankId;
 if(!bankId)return publicOrder(initial);
 if(initial.environment!==bank.environment||signedBankId&&signedBankId!==bankId)return fail(409,'RESTAURANT_REGISTRATION_BANK_MISMATCH');
 const receipt=await bank.readReceipt({id,bankId,amountMinor:initial.amount_minor,environment:initial.environment});
 if(receipt.externalOrderId!==id||receipt.bankId!==bankId||receipt.environment!==initial.environment||receipt.currency!=='GEL'||receipt.requestedMinor!==initial.amount_minor)return fail(409,'RESTAURANT_REGISTRATION_BANK_MISMATCH');
 const result=await tx(pool,async c=>{
  const o=await findOrder(c,id,true);
  if(!o||o.bank_id&&o.bank_id!==bankId)return fail(409,'RESTAURANT_REGISTRATION_BANK_MISMATCH');
  const update=async(state:Order['state'],settled=o.settled_minor,refunded=o.refunded_minor)=>{
   const {rows:[row]}=await c.query<Order>(`UPDATE ${orders} SET state=$2,bank_id=$3,settled_minor=$4,refunded_minor=$5,
      account_phone=CASE WHEN $2='PENDING' THEN account_phone ELSE NULL END,password_hash=CASE WHEN $2='PENDING' THEN password_hash ELSE NULL END,
      venue=CASE WHEN $2='PENDING' THEN venue ELSE NULL END,redirect_url=CASE WHEN $2='PENDING' THEN redirect_url ELSE NULL END,updated_at=clock_timestamp() WHERE id=$1 RETURNING *`,[id,state,bankId,settled,refunded]);
   return publicOrder(row);
  };
  if(receipt.state==='REFUND_CONFIRMED'&&receipt.settledMinor===o.amount_minor&&receipt.refundedMinor>0&&receipt.refundedMinor<=o.amount_minor&&receipt.refundedMinor>=o.refunded_minor)
   return update('REFUNDED',o.amount_minor,receipt.refundedMinor);
  if(o.state==='FAILED'&&(receipt.state==='SUCCEEDED'||receipt.state==='REFUND_REVIEW'))return update('REVIEW',Math.max(0,receipt.settledMinor));
  if(o.state!=='PENDING')return publicOrder(o);
  if(receipt.state==='FAILED')return update('FAILED');
  if(receipt.state==='REFUND_REVIEW')return update('REVIEW',Math.max(o.settled_minor,receipt.settledMinor));
  if(receipt.state!=='SUCCEEDED')return update('PENDING');
  if(receipt.settledMinor!==o.amount_minor||receipt.refundedMinor>0||!o.venue||!o.account_phone||!o.password_hash)
   return update('REVIEW',Math.max(0,receipt.settledMinor));
  const venue=o.venue,accountPhone=o.account_phone,passwordHash=o.password_hash;
  await c.query('SAVEPOINT restaurant_registration_activate');
  try{
   const userId=randomUUID(),restaurantId=randomUUID();
   const {createdAt}=await insertRestaurantOwner(c,{userId,restaurantId,accountPhone,passwordHash},venue);
   const activated=await update('ACTIVE',o.amount_minor);
   await c.query('RELEASE SAVEPOINT restaurant_registration_activate');
   return {...activated,registeredUser:{id:userId,phone:accountPhone,password:passwordHash,roles:['RESTAURANT_OWNER'] as ['RESTAURANT_OWNER'],status:'ACTIVE' as const,createdAt}};
  }catch(error){
   await c.query('ROLLBACK TO SAVEPOINT restaurant_registration_activate');
   if(error instanceof RestaurantOwnerError)return update('REVIEW',o.amount_minor);
   throw error;
  }
 });
 if('registeredUser' in result&&result.registeredUser){const {registeredUser,...view}=result;db.users.set(registeredUser.id,registeredUser);return view;}
 return result;
}
export async function nextRestaurantRegistrationOrder(pool:Pool){
 if(!await restaurantRegistrationTableReady(pool))return null;
 return (await pool.query<{id:string;environment:RestaurantBankEnvironment}>(`SELECT id,environment FROM ${orders} WHERE bank_id IS NOT NULL AND state IN ('PENDING','ACTIVE','REVIEW') ORDER BY updated_at,id LIMIT 1`)).rows[0]??null;
}
export async function touchRestaurantRegistrationOrder(pool:Pool,id:string){
 await pool.query(`UPDATE ${orders} SET updated_at=clock_timestamp() WHERE id=$1`,[id]);
}
