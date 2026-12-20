import {createBankCheckout, readBogReceipt, type BogEnvironment} from '../bank-gateway.js';
import {bogCheckoutConnection, getBogEnvironment, isBogCheckoutAvailable} from '../bog-checkout-flow.js';
import {storage} from '../storage.js';
import {RESTAURANT_REGISTRATION_TERMS_VERSION,RESTAURANT_TOP15_TERMS_VERSION} from './terms.js';
import type {ExistingRestaurantBogGateway} from './top15-bank.js';
import {reconcileRestaurantTop15BankOrder} from './top15-bank.js';
import {nextRestaurantRegistrationOrder,reconcileRestaurantRegistration,touchRestaurantRegistrationOrder} from './registration-commerce.js';
import {loadRestaurantBankOrder, type VerifiedRestaurantBankReceipt} from './top15.js';

let ledgerKnown=false,lastLedgerProbe=0;
export const restaurantRegistrationBogGateway=(environment:BogEnvironment=getBogEnvironment())=>restaurantBogGateway(environment,fetch,true);
async function hasRestaurantLedger() {
  if(process.env.RESTAURANTS_ENABLED==='true')return true;
  if(ledgerKnown)return true;
  if(!storage.getStatus().databaseConfigured||Date.now()-lastLedgerProbe<300_000)return false;
  lastLedgerProbe=Date.now();
  const result=await storage.extensionDatabase().query("SELECT to_regclass('masterboy_restaurant_top15.orders') IS NOT NULL AS ready");
  ledgerKnown=result.rows[0]?.ready===true;
  return ledgerKnown;
}

export function restaurantBogGateway(environment: BogEnvironment = getBogEnvironment(), fetcher: typeof fetch = fetch, registration=false): ExistingRestaurantBogGateway {
  return {
    environment, activeFinancialTermsVersion: registration?RESTAURANT_REGISTRATION_TERMS_VERSION:RESTAURANT_TOP15_TERMS_VERSION,
    isAvailable: () => process.env.RESTAURANTS_ENABLED === 'true' && environment === getBogEnvironment() && isBogCheckoutAvailable(),
    async createOrder(input) {
      const connection = bogCheckoutConnection(environment);
      if (!connection || input.environment !== environment) throw new Error('Restaurant bank checkout unavailable.');
      const order = await createBankCheckout({bank:'prov-bog', credentials:connection.credentials, bogEnvironment:environment,
        paymentId:input.id, requestKey:input.id, amountMinor:input.amountMinor, manualCapture:false, ttlMinutes:15,
        callbackUrl:`${connection.origin}/api/v1/payments/bog/callback/${environment}`,
        returnUrl:`${connection.origin}/?${registration?"restaurant_registration_order":"restaurant_order"}=${input.id}`},fetcher);
      return {bankId:order.bankPaymentId,redirectUrl:order.redirectUrl};
    },
    async readReceipt(input) {
      const connection = bogCheckoutConnection(environment,false);
      if (!connection || input.environment !== environment) throw new Error('Restaurant receipt unavailable.');
      const receipt = await readBogReceipt(connection.credentials,environment,input.bankId,input.id,input.amountMinor,fetcher);
      const base = {externalOrderId:input.id,bankId:input.bankId,environment,currency:'GEL' as const,requestedMinor:input.amountMinor,
        settledMinor:receipt.settledMinor ?? 0, refundedMinor:receipt.settledMinor===null?0:receipt.refundedMinor ?? 0};
      let state:VerifiedRestaurantBankReceipt['state']='PENDING';
      if (receipt.status==='completed'||receipt.status==='partial_completed') {
        if (receipt.settledMinor===null) throw new Error('Unconfirmed settlement amount.');
        state='SUCCEEDED';
      } else if (receipt.status==='rejected') state='FAILED';
      else if (receipt.status==='blocked') state='AUTHORIZED';
      else if (receipt.status==='refunded'||receipt.status==='refunded_partially') {
        state=receipt.settledMinor!==null&&receipt.refundedMinor!==null&&receipt.refundedMinor>0?'REFUND_CONFIRMED':'REFUND_REVIEW';
      }
      // BOG's refunded receipt can report the remaining transfer (zero after a
      // full refund). The ledger tracks cumulative settlement before refunds.
      // Normalize only when the verified transfer + refund exactly matches the
      // immutable order amount; retain compatibility with gross-transfer receipts.
      if ((state === 'REFUND_CONFIRMED') && receipt.settledMinor !== null && receipt.refundedMinor !== null &&
          receipt.settledMinor + receipt.refundedMinor === input.amountMinor) {
        base.settledMinor = input.amountMinor;
      }
      return {...base,state};
    },
  };
}

// Called only AFTER the existing shared callback signature verification.
export async function restaurantBogCallback(id:string,bankId:string,environment:BogEnvironment) {
  // Turning off new restaurant sales must never strand an existing bank payment.
  if(!await hasRestaurantLedger())return false;
  const pool=storage.extensionDatabase();
  if(!await loadRestaurantBankOrder(pool,id))return !!await storage.withRuntimeWriteLock(()=>
    reconcileRestaurantRegistration(pool,id,restaurantRegistrationBogGateway(environment),bankId));
  await reconcileRestaurantTop15BankOrder(pool,id,restaurantBogGateway(environment),{bankId,environment});
  return true;
}

export async function reconcilePendingRestaurantOrders() {
  if(!await hasRestaurantLedger())return;
  const pool=storage.extensionDatabase();
  // One order per existing worker tick keeps bank timeouts bounded. Each attempt
  // rotates the oldest receipt, so a failing bank order cannot starve the rest.
  const {rows:[order]}=await pool.query<{id:string;environment:BogEnvironment}>(
    "SELECT id,environment FROM masterboy_restaurant_top15.orders WHERE bank_id IS NOT NULL AND state IN ('PENDING','ACTIVE','EXPIRED','REVIEW') ORDER BY updated_at,id LIMIT 1");
  const results=await Promise.allSettled([
    (async()=>{
      if(!order)return;
      try{await reconcileRestaurantTop15BankOrder(pool,order.id,restaurantBogGateway(order.environment));}
      finally{await pool.query('UPDATE masterboy_restaurant_top15.orders SET updated_at=clock_timestamp() WHERE id=$1',[order.id]);}
    })(),
    (async()=>{
      const registration=await nextRestaurantRegistrationOrder(pool);
      if(!registration)return;
      try{await storage.withRuntimeWriteLock(()=>reconcileRestaurantRegistration(pool,registration.id,restaurantRegistrationBogGateway(registration.environment)));}
      finally{await touchRestaurantRegistrationOrder(pool,registration.id);}
    })(),
  ]);
  for(const result of results)if(result.status==='rejected')throw result.reason;
}
