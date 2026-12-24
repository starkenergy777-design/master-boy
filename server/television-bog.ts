import {createBankCheckout,readBogReceipt,type BogEnvironment} from './bank-gateway.js';
import {bogCheckoutConnection,getBogEnvironment,isBogCheckoutAvailable} from './bog-checkout-flow.js';
import {storage} from './storage.js';
import {db} from './db.js';
import {parseExternalBanner,validPartnerId} from './external-banner.js';
import {reconcileTvOrder,paidTvPeriods,type TvGateway,type TvPartner,type TvPaidPeriod} from './television-commerce.js';
import type {Pool,PoolClient} from 'pg';

export function televisionPartner(adId:string,ownerId?:string):TvPartner|undefined{
 const ad=db.advertisements.get(adId);
 if(!ad||!validPartnerId(ad.id))return;
 const owner=[...db.users.values()].find(u=>u.phone===ad.phone_number&&u.roles.length===1&&u.roles[0]==='AD_PARTNER');
 if(!owner||ownerId!==undefined&&owner.id!==ownerId)return;
 return {adId,ownerId:owner.id,amountMinor:Math.round(Number(ad.price_gel??50)*100),durationDays:Number(ad.days_duration??30),eligible:owner.status==='ACTIVE'&&ad.terms_accepted&&!!ad.company_name?.trim()};
}
export function televisionBogGateway(environment:BogEnvironment=getBogEnvironment()):TvGateway{
 return {
  environment,available:()=>environment===getBogEnvironment()&&isBogCheckoutAvailable()&&[db.merchantDisclosure.legalName,db.merchantDisclosure.identificationCode,db.merchantDisclosure.address,db.merchantDisclosure.phone,db.merchantDisclosure.email].every(v=>typeof v==='string'&&v.trim().length>0),
  async create(id,amount){
   const gate=await storage.operationSwitches.read();
   if(gate.purchase.paused)throw Error('Purchases paused.');
   const connection=bogCheckoutConnection(environment);if(!connection)throw Error('TV checkout unavailable.');
   const r=await createBankCheckout({bank:'prov-bog',credentials:connection.credentials,bogEnvironment:environment,paymentId:id,requestKey:id,amountMinor:amount,manualCapture:false,ttlMinutes:15,callbackUrl:`${connection.origin}/api/v1/payments/bog/callback/${environment}`,returnUrl:`${connection.origin}/?tv_order=${id}`});
   return {bankId:r.bankPaymentId,redirectUrl:r.redirectUrl};
  },
  async receipt(id,bankId,amount){const connection=bogCheckoutConnection(environment,false);if(!connection)throw Error('TV receipt unavailable.');return readBogReceipt(connection.credentials,environment,bankId,id,amount);}
 };
}
export async function readTelevisionControl(sql:Pick<Pool,'query'>|Pick<PoolClient,'query'>){
 const {rows:[r]}=await sql.query("SELECT secret_value->'externalBannerText' AS value FROM public.server_secrets WHERE secret_name='provider_config'");
 return parseExternalBanner(r?.value);
}
let known=false;
export async function tvOrdersReady(){
 if(known)return true;
 if(!storage.getStatus().databaseConfigured)return false;
 const r=await storage.extensionDatabase().query("SELECT to_regclass('masterboy_tv.orders') IS NOT NULL AS ready");
 return known=r.rows[0]?.ready===true;
}
export async function televisionPaidPeriods(adId:string):Promise<TvPaidPeriod[]>{
 const partner=televisionPartner(adId);
 if(!partner)return [];
 if(!await tvOrdersReady()){
  if(process.env.NODE_ENV==='production')throw Error('TV orders unavailable.');
  return [];
 }
 return paidTvPeriods(storage.extensionDatabase(),adId,partner.ownerId,process.env.NODE_ENV==='production'?'live':getBogEnvironment());
}
export async function televisionBogCallback(id:string,bankId:string,environment:BogEnvironment){
 if(!await tvOrdersReady())return false;
 return !!await reconcileTvOrder(storage.extensionDatabase(),id,televisionBogGateway(environment),televisionPartner,readTelevisionControl,bankId);
}
export async function reconcilePendingTelevisionOrders(){
 if(!await tvOrdersReady())return;
 const pool=storage.extensionDatabase();
 const {rows:[next]}=await pool.query<{id:string;environment:BogEnvironment}>("SELECT id,environment FROM masterboy_tv.orders WHERE bank_id IS NOT NULL AND state IN ('PENDING','ACTIVE','REVIEW') ORDER BY updated_at,id LIMIT 1");
 if(!next)return;
 try{await reconcileTvOrder(pool,next.id,televisionBogGateway(next.environment),televisionPartner,readTelevisionControl);}
 finally{await pool.query('UPDATE masterboy_tv.orders SET updated_at=now() WHERE id=$1',[next.id]);}
}
