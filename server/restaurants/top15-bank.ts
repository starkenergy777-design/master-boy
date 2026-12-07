import type {Pool} from 'pg';
import {applyRestaurantTop15BankStatus,attachRestaurantTop15Checkout,loadRestaurantBankOrder,
  RestaurantTop15Error,startRestaurantTop15,
  type RestaurantBankEnvironment,type StartRestaurantTop15Request,type VerifiedRestaurantBankReceipt} from './top15.js';

/** A boundary for reusing the existing BOG gateway, not a new bank integration.
 * The caller supplies the owner identity from existing verified authentication.
 * The callback handler must first verify the existing RSA signature. */
export type ExistingRestaurantBogGateway = {
  environment:RestaurantBankEnvironment;
  activeFinancialTermsVersion:string;
  isAvailable():boolean;
  createOrder(input:{id:string;amountMinor:number;environment:RestaurantBankEnvironment}):
    Promise<{bankId:string;redirectUrl:string}>;
  readReceipt(input:{id:string;bankId:string;amountMinor:number;environment:RestaurantBankEnvironment}):
    Promise<VerifiedRestaurantBankReceipt>;
};

export async function openRestaurantTop15(pool:Pool,input:Omit<StartRestaurantTop15Request,'environment'|'termsVersion'> & {
  acceptedTermsVersion?:string;
},bog?:ExistingRestaurantBogGateway) {
  const paid=input.expectedAmountMinor>0;
  if(paid&&(!bog?.isAvailable()||input.acceptedTermsVersion!==bog.activeFinancialTermsVersion)) {
    throw new RestaurantTop15Error(409,'RESTAURANT_TOP15_PAID_CHECKOUT_UNAVAILABLE_OR_TERMS_REQUIRED');
  }
  const order=await startRestaurantTop15(pool,{...input,environment:paid?bog?.environment:undefined,
    termsVersion:paid?bog?.activeFinancialTermsVersion:undefined});
  if(!paid||order.state!=='PENDING'||order.redirectUrl||!bog) return order;
  const bankOrder=await loadRestaurantBankOrder(pool,order.id);
  if(!bankOrder||bankOrder.state!=='PENDING'||bankOrder.environment!==bog.environment) {
    throw new RestaurantTop15Error(409,'RESTAURANT_TOP15_WRONG_BANK_ENVIRONMENT');
  }
  // The existing BOG adapter must reuse this durable ID for externalOrderId AND
  // the bank's idempotency header. No link reaches the client before SQL commit.
  const created=await bog.createOrder({id:order.id,amountMinor:order.amountMinor,environment:bankOrder.environment});
  return attachRestaurantTop15Checkout(pool,order.id,{...created,environment:bankOrder.environment});
}
export async function reconcileRestaurantTop15BankOrder(pool:Pool,id:string,bog:ExistingRestaurantBogGateway,
  signedEvent?:{bankId:string;environment:RestaurantBankEnvironment}) {
  const order=await loadRestaurantBankOrder(pool,id);
  if(!order) return null;
  const bankId=order.bankId||signedEvent?.bankId;
  if(!bankId||order.environment!==bog.environment
    ||signedEvent&&(signedEvent.environment!==order.environment||order.bankId&&signedEvent.bankId!==order.bankId)) {
    throw new RestaurantTop15Error(409,'RESTAURANT_BANK_ORDER_MISMATCH');
  }
  const receipt=await bog.readReceipt({id,bankId,amountMinor:order.amountMinor,environment:order.environment});
  if(receipt.externalOrderId!==id||receipt.bankId!==bankId||receipt.environment!==order.environment) {
    throw new RestaurantTop15Error(409,'RESTAURANT_BANK_ORDER_MISMATCH');
  }
  return applyRestaurantTop15BankStatus(pool,receipt);
}
