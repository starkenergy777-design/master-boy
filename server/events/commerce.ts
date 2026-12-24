import {parseRentalDetails,rentalHasFutureNight,type RentalDetails} from '../../shared/holiday-rental.js';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import type {EventPool} from './repository.js';
import {EventDirectoryError,isEventCityKey,isEventId,type EventKind} from './model.js';
import {resolveEventFees} from './settings.js';
import {eventCampaignsReady,eventCampaignQuote,eventOrderCampaignId,recordEventCampaignClaim} from './campaigns.js';
import type {BogEnvironment} from '../bank-gateway.js';

export const EVENT_COMMERCE_TERMS_VERSION='2026-12-24-holiday-rental-commerce-v1';
export type EventProduct='registration'|'top15'|'color';
type Order={id:string;listing_id:string;kind:EventKind;city_id:string;product:EventProduct;request_key:string;amount_minor:number;environment:BogEnvironment|null;bank_id:string|null;redirect_url:string|null;state:'PENDING'|'ACTIVE'|'FAILED'|'REVIEW'|'REFUNDED';settled_minor:number;refunded_minor:number};
type Listing={id:string;business_id:string;kind:EventKind;status:string;city_ids:string[];owner_user_id:string|null;owner_status:string|null;rental_details:RentalDetails|null;owner_hidden:boolean;publication_consented_at:string|null};
export type EventGateway={
 environment:BogEnvironment; available:()=>boolean;
 create:(id:string,amount:number)=>Promise<{bankId:string;redirectUrl:string}>;
 receipt:(id:string,bankId:string,amount:number)=>Promise<{status:string;settledMinor:number|null;refundedMinor:number|null}>;
};
const reject=(status:number,code:string):never=>{throw new EventDirectoryError(status,code);};
export const isEventProduct=(v:unknown):v is EventProduct=>v==='registration'||v==='top15'||v==='color';
const display=(o:Order)=>({id:o.id,listingId:o.listing_id,kind:o.kind,cityId:o.city_id,product:o.product,amountMinor:o.amount_minor,currency:'GEL',state:o.state,redirectUrl:o.state==='PENDING'?o.redirect_url:undefined});
async function tx<T>(pool:EventPool,fn:(c:PoolClient)=>Promise<T>){const c=await pool.connect();try{await c.query('BEGIN');const value=await fn(c);await c.query('COMMIT');return value;}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}}
async function listing(c:Pick<PoolClient,'query'>,id:string,owner?:string,lock=false):Promise<Listing>{
 if(lock){
  const {rows:[b]}=await c.query<{business_id:string}>('SELECT business_id FROM masterboy_events.listings WHERE id=$1',[id]);
  if(!b)reject(404,'EVENT_LISTING_NOT_FOUND');
  await c.query('SELECT id FROM masterboy_events.businesses WHERE id=$1 FOR UPDATE',[b.business_id]);
 }
 const {rows:[row]}=await c.query<Listing>(`SELECT l.id,l.business_id,l.kind,l.status,l.city_ids,l.rental_details,l.owner_hidden,l.publication_consented_at,b.owner_user_id,u.status AS owner_status FROM masterboy_events.listings l JOIN masterboy_events.businesses b ON b.id=l.business_id LEFT JOIN public.users u ON u.id=b.owner_user_id WHERE l.id=$1 ${lock?'FOR UPDATE OF l':''}`,[id]);
 if(!row||owner!==undefined&&(row.owner_user_id!==owner||row.owner_status!=='ACTIVE'))reject(404,'EVENT_LISTING_NOT_FOUND');
 return row;
}
const order=(c:Pick<PoolClient,'query'>,id:string,lock=false)=>c.query<Order>(`SELECT * FROM masterboy_events.orders WHERE id=$1 ${lock?'FOR UPDATE':''}`,[id]).then(r=>r.rows[0]);
async function lockKind(c:PoolClient,kind:EventKind){await c.query('SELECT kind FROM masterboy_events.service_settings WHERE kind=$1 FOR UPDATE',[kind]);}
export async function eventRegistrationPaid(c:Pick<PoolClient,'query'>,id:string){
 return (await c.query(`SELECT e.listing_id FROM masterboy_events.entitlements e JOIN masterboy_events.listings paid ON paid.id=e.listing_id JOIN masterboy_events.listings target ON target.business_id=paid.business_id AND target.kind=paid.kind WHERE target.id=$1 AND e.product='registration' AND e.city_id='' AND e.expires_at>now() LIMIT 1`,[id])).rows.length>0;
}
async function active(c:Pick<PoolClient,'query'>,id:string,city:string,product:EventProduct){return (await c.query<{expires_at:Date}>('SELECT expires_at FROM masterboy_events.entitlements WHERE listing_id=$1 AND city_id=$2 AND product=$3 AND expires_at>now()',[id,city,product])).rows[0];}
async function capacity(c:Pick<PoolClient,'query'>,kind:EventKind,city:string,id?:string){
 const r=await c.query<{occupied:number}>(`SELECT count(DISTINCT listing_id)::int AS occupied FROM (
 SELECT listing_id FROM masterboy_events.entitlements WHERE kind=$1 AND city_id=$2 AND product='top15' AND expires_at>now()
 UNION SELECT listing_id FROM masterboy_events.orders WHERE kind=$1 AND city_id=$2 AND product='top15' AND state IN ('PENDING','REVIEW') AND ($3::uuid IS NULL OR id<>$3)
 ) a`,[kind,city,id??null]);return Number(r.rows[0]?.occupied??0);
}
function rentalPlacementAvailable(l:Listing){const rental=parseRentalDetails(l.rental_details);return l.status==='APPROVED'&&!l.owner_hidden&&!!l.publication_consented_at&&!!rental&&rentalHasFutureNight(rental);}
async function eligible(c:PoolClient,l:Listing,city:string,product:EventProduct,excludeOrder?:string){
 if(l.status==='BLOCKED'||l.owner_status!=='ACTIVE')reject(409,'EVENT_COMMERCE_NOT_ELIGIBLE');
 if(product==='registration'){if(city!=='')reject(400,'EVENT_INVALID_CITY');return;}
 if(l.status!=='APPROVED'||!l.city_ids.includes(city)||!(await c.query('SELECT id FROM public.cities WHERE id=$1 AND is_active',[city])).rows.length)reject(409,'EVENT_COMMERCE_NOT_ELIGIBLE');
 if(excludeOrder===undefined&&!rentalPlacementAvailable(l))reject(409,'RENTAL_PLACEMENT_UNAVAILABLE');
 if(!await eventRegistrationPaid(c,l.id))reject(409,'EVENT_REGISTRATION_REQUIRED');
 if(product==='top15'&&await capacity(c,l.kind,city,excludeOrder)>=15)reject(409,'EVENT_TOP15_FULL');
 if(product==='color'&&!await active(c,l.id,city,'top15'))reject(409,'EVENT_TOP15_REQUIRED');
}
async function activate(c:PoolClient,o:Order,l:Listing){
 const now=(await c.query<{now:Date}>('SELECT now() AS now')).rows[0].now;

 const top15=await active(c,l.id,o.city_id,'top15');
 let expiry:Date|string;
 if(o.product==='registration')expiry='infinity';
 else if(o.product==='top15')expiry=new Date(now.getTime()+30*86400000);
 else expiry=new Date(top15!.expires_at);
 if(expiry instanceof Date&&expiry<=now)reject(409,'EVENT_COMMERCE_NOT_ELIGIBLE');
 await c.query(`INSERT INTO masterboy_events.entitlements(listing_id,kind,city_id,product,order_id,starts_at,expires_at)
 VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(listing_id,city_id,product) DO UPDATE SET order_id=EXCLUDED.order_id,starts_at=EXCLUDED.starts_at,expires_at=EXCLUDED.expires_at`,[l.id,l.kind,o.city_id,o.product,o.id,now,expiry]);
}
export async function quoteEventCommerce(pool:EventPool,owner:string,id:string){
 const l=await listing(pool,id,owner);
 const registered=await eventRegistrationPaid(pool,id);
 const registrationCityId=l.city_ids[0];
 const campaignsReady=await eventCampaignsReady(pool);
 const {rows:activeCities}=await pool.query<{id:string}>('SELECT id FROM public.cities WHERE id=ANY($1::varchar[]) AND is_active',[l.city_ids]);
 const registrationCityAvailable=activeCities.some(c=>c.id===registrationCityId);
 const fees=await resolveEventFees(pool,l.kind,registrationCityAvailable?registrationCityId:undefined);
 const cities=await Promise.all(l.city_ids.filter(city=>activeCities.some(c=>c.id===city)).map(async cityId=>{
  const top=await active(pool,id,cityId,'top15');
  const cityFees=await resolveEventFees(pool,l.kind,cityId),occupied=await capacity(pool,l.kind,cityId);
  const top15Campaign=campaignsReady&&registered&&rentalPlacementAvailable(l)&&!top&&occupied<15&&cityFees.top15FeeTetri>0
   ?await eventCampaignQuote(pool,l.kind,cityId,id):null;
  return {cityId,...cityFees,top15FeeTetri:top15Campaign?0:cityFees.top15FeeTetri,
   top15RegularFeeTetri:cityFees.top15FeeTetri,top15Campaign,occupied,top15ExpiresAt:top?.expires_at??null,
   colorExpiresAt:top?(await active(pool,id,cityId,'color'))?.expires_at??null:null};
 }));
 const orders=(await pool.query<Order>("SELECT * FROM masterboy_events.orders WHERE listing_id=$1 AND state IN ('PENDING','REVIEW') ORDER BY created_at DESC",[id])).rows.map(display);
 return {listingId:id,kind:l.kind,registrationFeeTetri:fees.registrationFeeTetri,registrationCityId,registrationCityAvailable,registered,registrationExpiresAt:null,placementAvailable:rentalPlacementAvailable(l),ownerHidden:l.owner_hidden,cities,orders,termsVersion:EVENT_COMMERCE_TERMS_VERSION};
}
export async function ownedEventOrder(pool:EventPool,owner:string,id:string,orderId:string){
 await listing(pool,id,owner);const o=await order(pool,orderId);if(!o||o.listing_id!==id)reject(404,'EVENT_ORDER_NOT_FOUND');return display(o);
}
export async function startEventCommerce(pool:EventPool,owner:string,id:string,input:{product:EventProduct;cityId?:string;requestKey:string;expectedAmountMinor:number;acceptedTermsVersion?:string;expectedCampaignId?:string|null;expectedRegistrationCityId?:string},gateway:EventGateway){
 const city=input.product==='registration'?'':input.cityId;
 const expectedCampaignId=input.expectedCampaignId??undefined;
 if((input.expectedRegistrationCityId!==undefined&&(input.product!=='registration'||!isEventCityKey(input.expectedRegistrationCityId)))||!isEventId(id)||!isEventProduct(input.product)||!isEventId(input.requestKey)||!Number.isSafeInteger(input.expectedAmountMinor)||input.expectedAmountMinor<0||(expectedCampaignId!==undefined&&(!isEventId(expectedCampaignId)||input.product!=='top15'))||(input.product==='registration'?input.cityId!==undefined&&input.cityId!=='':!isEventCityKey(city)))reject(400,'EVENT_INVALID_ORDER');
 const o=await tx(pool,async c=>{
 const first=await listing(c,id,owner);await lockKind(c,first.kind);
 const l=await listing(c,id,owner,true);
 const campaignsReady=input.product==='top15'&&await eventCampaignsReady(c);
 const previous=(await c.query<Order>('SELECT * FROM masterboy_events.orders WHERE listing_id=$1 AND request_key=$2',[id,input.requestKey])).rows[0];
 if(previous){if(previous.city_id!==city||previous.product!==input.product||previous.amount_minor!==input.expectedAmountMinor||(campaignsReady?await eventOrderCampaignId(c,previous.id):undefined)!==expectedCampaignId)reject(409,'EVENT_ORDER_CONFLICT');return previous;}
 if(input.expectedRegistrationCityId!==undefined&&l.city_ids[0]!==input.expectedRegistrationCityId)reject(409,'EVENT_PRICE_CHANGED');
 if(input.product==='registration'&&!(await c.query('SELECT id FROM public.cities WHERE id=$1 AND is_active',[l.city_ids[0]])).rows.length)reject(409,'EVENT_COMMERCE_NOT_ELIGIBLE');
 await eligible(c,l,city!,input.product);
 if(input.product==='registration'?await eventRegistrationPaid(c,id):await active(c,id,city!,input.product))reject(409,'EVENT_SERVICE_ACTIVE');
 if((await c.query(`SELECT o.id FROM masterboy_events.orders o JOIN masterboy_events.listings ol ON ol.id=o.listing_id WHERE (o.listing_id=$1 OR ($3='registration' AND ol.business_id=$4 AND ol.kind=$5)) AND o.city_id=$2 AND o.product=$3 AND o.state IN ('PENDING','REVIEW')`,[id,city,input.product,l.business_id,l.kind])).rows.length)reject(409,'EVENT_ORDER_PENDING');
 const fee=await resolveEventFees(c,l.kind,input.product==='registration'?l.city_ids[0]:city,true);
 const campaign=campaignsReady&&fee.top15FeeTetri>0?await eventCampaignQuote(c,l.kind,city!,id):null;
 const amount=input.product==='registration'?fee.registrationFeeTetri:input.product==='top15'?campaign?0:fee.top15FeeTetri:fee.colorFeeTetri;
 if(amount!==input.expectedAmountMinor||campaign?.id!==expectedCampaignId)reject(409,'EVENT_PRICE_CHANGED');
 if(amount>0&&(!gateway.available()||input.acceptedTermsVersion!==EVENT_COMMERCE_TERMS_VERSION))reject(409,'EVENT_PAYMENT_UNAVAILABLE_OR_TERMS_REQUIRED');
 const o=(await c.query<Order>(`INSERT INTO masterboy_events.orders(id,listing_id,kind,city_id,product,request_key,amount_minor,environment,terms_version,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,[randomUUID(),id,l.kind,city,input.product,input.requestKey,amount,amount?gateway.environment:null,amount?EVENT_COMMERCE_TERMS_VERSION:null,amount?'PENDING':'ACTIVE'])).rows[0];
 if(!amount)await activate(c,o,l);
 if(campaign)await recordEventCampaignClaim(c,campaign.id,l.id,o.id);
 return o;
 });
 return ensureCheckout(pool,o,gateway);
}
async function ensureCheckout(pool:EventPool,o:Order,gateway:EventGateway){
 if(o.state!=='PENDING'||o.redirect_url)return display(o);
 if(o.environment!==gateway.environment||!gateway.available())reject(503,'EVENT_PAYMENT_UNAVAILABLE');
 const created=await gateway.create(o.id,o.amount_minor);
 const url=new URL(created.redirectUrl);
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(created.bankId)||url.protocol!=='https:'||url.port||url.username||url.password||url.hostname!==(gateway.environment==='live'?'payment.bog.ge':'payment-sandbox.bog.ge'))reject(503,'EVENT_PAYMENT_UNAVAILABLE');
 return tx(pool,async c=>{const fresh=await order(c,o.id,true);if(!fresh||fresh.bank_id&&fresh.bank_id!==created.bankId)reject(409,'EVENT_BANK_ORDER_MISMATCH');
 if(fresh.state==='PENDING')await c.query('UPDATE masterboy_events.orders SET bank_id=$2,redirect_url=$3,updated_at=now() WHERE id=$1',[o.id,created.bankId,url.toString()]);
 return display((await order(c,o.id))!);});
}
export async function reconcileEventOrder(pool:EventPool,id:string,gateway:EventGateway,signedBankId?:string){
 const original=await order(pool,id);if(!original)return null;
 if(!original.environment||original.environment!==gateway.environment||original.bank_id&&signedBankId&&original.bank_id!==signedBankId)reject(409,'EVENT_BANK_ORDER_MISMATCH');
 const bankId=original.bank_id??signedBankId;if(!bankId)return ensureCheckout(pool,original,gateway);
 const receipt=await gateway.receipt(id,bankId,original.amount_minor);
 return tx(pool,async c=>{
  await lockKind(c,original.kind);
  const o=await order(c,id,true);if(!o||o.environment!==gateway.environment||o.bank_id&&o.bank_id!==bankId)reject(409,'EVENT_BANK_ORDER_MISMATCH');
  const update=async(state:Order['state'],settled=o.settled_minor,refund=o.refunded_minor)=>{await c.query('UPDATE masterboy_events.orders SET state=$2,bank_id=$3,settled_minor=$4,refunded_minor=$5,updated_at=now(),paid_at=CASE WHEN $4>0 THEN coalesce(paid_at,now()) ELSE paid_at END,redirect_url=NULL WHERE id=$1',[id,state,bankId,settled,refund]);};
  if(receipt.status==='refunded'||receipt.status==='refunded_partially'){
   const r=receipt.refundedMinor,s=receipt.settledMinor;
   if(r===null||s===null||r<=0||r>o.amount_minor||s!==o.amount_minor&&s+r!==o.amount_minor||r<o.refunded_minor||receipt.status==='refunded'&&r!==o.amount_minor||receipt.status==='refunded_partially'&&r>=o.amount_minor)reject(409,'EVENT_BANK_ORDER_MISMATCH');
   await update('REFUNDED',o.amount_minor,r!);
   // Suspend only this order's entitlement; a later independent purchase is untouched.
   await c.query(`UPDATE masterboy_events.entitlements color SET expires_at=GREATEST(color.starts_at+interval '1 millisecond',now()) FROM masterboy_events.entitlements top WHERE top.order_id=$1 AND top.product='top15' AND top.expires_at>now() AND color.listing_id=top.listing_id AND color.city_id=top.city_id AND color.product='color' AND color.expires_at>now()`,[id]);
   await c.query("UPDATE masterboy_events.entitlements SET expires_at=GREATEST(starts_at+interval '1 millisecond',now()) WHERE order_id=$1 AND expires_at>now()",[id]);
  }else if(o.state==='PENDING'){
   if(receipt.status==='rejected')await update('FAILED');
   else if(receipt.status==='completed'||receipt.status==='partial_completed'){
    if(receipt.settledMinor!==o.amount_minor){await update('REVIEW',Math.max(0,receipt.settledMinor??0));}
    else {
     const l=await listing(c,o.listing_id,undefined,true);
     try{await eligible(c,l,o.city_id,o.product,o.id);if(o.product==='registration'?await eventRegistrationPaid(c,l.id):await active(c,l.id,o.city_id,o.product))reject(409,'EVENT_SERVICE_ACTIVE');}
     catch(e){if(!(e instanceof EventDirectoryError))throw e;await update('REVIEW',o.amount_minor);return display((await order(c,id))!);}
     await activate(c,o,l);await update('ACTIVE',o.amount_minor);
    }
   }
  }
  return display((await order(c,id))!);
 });
}
