// Isolated durable receipt reconciliation; no real payment or database.
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
process.env.NODE_ENV='test';
const {db}=await import('../server/db.ts');
const {storage}=await import('../server/storage.ts');
const {reconcileBogPayment}=await import('../server/bog-checkout-flow.ts');
const pg=await PGlite.create();
const pool={connect:async()=>({query:(q,args)=>pg.query(q,args),release(){}})};
storage.pool=pool;
await pg.exec(`CREATE TABLE payment_intents(id text primary key, status text, provider text, amount_minor integer, currency text,
  provider_transaction_id text, provider_checkout jsonb, craftsman_id text, updated_at timestamptz);
CREATE TABLE financial_cases(id text primary key, craftsman_id text,payment_intent_id text,reason text,description text,requested_refund_minor int);
CREATE TABLE top15_memberships(id text primary key, expires_at timestamptz);
INSERT INTO top15_memberships VALUES('member','2027-01-15');
`);
const intent={id:'payment-test',status:'SUCCEEDED',providerId:'prov-bog',amountMinor:1000,currency:'GEL',bankPaymentId:'bank-test',craftsmanId:'craft-test',providerCheckout:{kind:'TOP15',environment:'live'}};
db.paymentIntents.set(intent.id,intent);
const provider=db.providerConfig.payment.find(p=>p.id==='prov-bog');
provider.clientId='fake-client'; provider.secretKey='fake-secret';
await pg.query("INSERT INTO payment_intents VALUES ($1,'SUCCEEDED','prov-bog',1000,'GEL','bank-test',$2::jsonb,'craft-test',now())",[intent.id,JSON.stringify(intent.providerCheckout)]);
let status='refunded_partially', refund='3.00', transfer='7.00', order='payment-test',calls=0;
globalThis.fetch=async url=>{
  calls++;
  if(String(url).includes('/token'))return Response.json({access_token:'fixture-token'});
  if(String(url).includes('/receipt/bank-test'))return Response.json({order_id:'bank-test',external_order_id:order,order_status:{key:status},purchase_units:{currency_code:'GEL',request_amount:'10.00',transfer_amount:transfer,refund_amount:refund}});
  throw Error('Forbidden external call');
};
const stored=async()=> (await pg.query("SELECT * FROM payment_intents")).rows[0];
const cases=async()=> (await pg.query("SELECT * FROM financial_cases")).rows;
try{
  assert.equal((await reconcileBogPayment(intent.id)).status,'SUCCEEDED');
  assert.equal(calls,0,'ordinary status reads use already-settled local result');
  assert.equal((await reconcileBogPayment(intent.id,intent.bankPaymentId)).status,'SUCCEEDED');
  assert.equal((await stored()).provider_checkout.verifiedRefundMinor,300);
  assert.equal((await cases()).length,1);
  assert.equal((await cases())[0].requested_refund_minor,0);
  await reconcileBogPayment(intent.id,intent.bankPaymentId);
  assert.equal((await cases()).length,1,'duplicate signed callback does not duplicate review');
  transfer='10.00';refund='2.00';
  await reconcileBogPayment(intent.id,intent.bankPaymentId);
  assert.equal((await stored()).provider_checkout.verifiedRefundMinor,300,'stale refund receipt cannot lower evidence');
  assert.equal((await cases()).length,1);
  refund='4.00';order='wrong-external-id';
  await assert.rejects(()=>reconcileBogPayment(intent.id,intent.bankPaymentId),/does not match/);
  order='payment-test';refund='12.00';
  await assert.rejects(()=>reconcileBogPayment(intent.id,intent.bankPaymentId),/does not match/);
  assert.equal((await stored()).provider_checkout.verifiedRefundMinor,300);
  status='refunded';refund='10.00';transfer='0.00';
  await reconcileBogPayment(intent.id,intent.bankPaymentId);
  assert.equal((await stored()).provider_checkout.verifiedRefundMinor,1000);
  assert.equal((await stored()).status,'SUCCEEDED');
  assert.equal(db.paymentIntents.get(intent.id).providerCheckout.verifiedRefundMinor,1000);
  assert.equal((await cases()).length,2);
  assert.equal(new Date((await pg.query('SELECT expires_at FROM top15_memberships')).rows[0].expires_at).toISOString(),'2027-01-15T00:00:00.000Z');
  console.log('PASS: verified partial/full refunds, duplicate/stale receipt, wrong identity/amount, unchanged paid state/entitlement, durable review evidence');
}finally{await pg.close();}
