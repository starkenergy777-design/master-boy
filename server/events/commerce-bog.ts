import {createBankCheckout,readBogReceipt,type BogEnvironment} from '../bank-gateway.js';
import {bogCheckoutConnection,getBogEnvironment,isBogCheckoutAvailable} from '../bog-checkout-flow.js';
import {storage} from '../storage.js';
import {db} from '../db.js';
import {reconcileEventOrder,type EventGateway} from './commerce.js';
export function eventBogGateway(environment:BogEnvironment=getBogEnvironment()):EventGateway{
 return {
 environment,available:()=>process.env.EVENTS_DIRECTORY_ENABLED==='true'&&environment===getBogEnvironment()&&isBogCheckoutAvailable()&&[db.merchantDisclosure.legalName,db.merchantDisclosure.identificationCode,db.merchantDisclosure.address,db.merchantDisclosure.phone,db.merchantDisclosure.email].every(v=>typeof v==='string'&&v.trim().length>0),
 async create(id,amount){
  const connection=bogCheckoutConnection(environment);if(!connection)throw Error('Event checkout unavailable.');
  const r=await createBankCheckout({bank:'prov-bog',credentials:connection.credentials,bogEnvironment:environment,paymentId:id,requestKey:id,amountMinor:amount,manualCapture:false,ttlMinutes:15,callbackUrl:`${connection.origin}/api/v1/payments/bog/callback/${environment}`,returnUrl:`${connection.origin}/?event_order=${id}`});
  return {bankId:r.bankPaymentId,redirectUrl:r.redirectUrl};
 },
 async receipt(id,bankId,amount){const connection=bogCheckoutConnection(environment,false);if(!connection)throw Error('Event receipt unavailable.');return readBogReceipt(connection.credentials,environment,bankId,id,amount);}
 };
}
let known=false;
async function ready(){if(known)return true;if(!storage.getStatus().databaseConfigured)return false;const r=await storage.extensionDatabase().query("SELECT to_regclass('masterboy_events.orders') IS NOT NULL AS ready");return known=r.rows[0]?.ready===true;}
// Invoke only after the existing shared RSA callback signature has been verified.
export async function eventBogCallback(id:string,bankId:string,environment:BogEnvironment){
 if(!await ready())return false;
 return !!await reconcileEventOrder(storage.extensionDatabase(),id,eventBogGateway(environment),bankId);
}
export async function reconcilePendingEventOrders(){
 if(!await ready())return;
 const pool=storage.extensionDatabase();
 const {rows:[next]}=await pool.query<{id:string;environment:BogEnvironment}>("SELECT id,environment FROM masterboy_events.orders WHERE bank_id IS NOT NULL AND state IN ('PENDING','ACTIVE','REVIEW') ORDER BY updated_at,id LIMIT 1");
 if(!next)return;
 try{await reconcileEventOrder(pool,next.id,eventBogGateway(next.environment));}
 finally{await pool.query('UPDATE masterboy_events.orders SET updated_at=now() WHERE id=$1',[next.id]);}
}
