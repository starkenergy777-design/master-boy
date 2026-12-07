import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {restaurantBogGateway} from './bog.js';
import {db} from '../db.js';
import {storage} from '../storage.js';

test('restaurant BOG uses existing config, durable idempotency, verified amounts and refund totals; no real network',async()=>{
  const names=['NODE_ENV','RESTAURANTS_ENABLED','BOG_PAYMENT_ENV','APP_ORIGIN','BOG_SANDBOX_CLIENT_ID','BOG_SANDBOX_CLIENT_SECRET'];
  const saved=names.map(name=>process.env[name]),providers=db.providerConfig.payment;
  const service=storage as unknown as {pool:unknown},oldPool=service.pool;
  try {
    Object.assign(process.env,{NODE_ENV:'test',RESTAURANTS_ENABLED:'true',BOG_PAYMENT_ENV:'sandbox',APP_ORIGIN:'https://restaurant-fixture.example',
      BOG_SANDBOX_CLIENT_ID:'fixture-id',BOG_SANDBOX_CLIENT_SECRET:'fixture-secret'});
    service.pool={};
    db.providerConfig.payment=[{id:'prov-bog',isActive:true,clientId:'live-fixture',secretKey:'live-fixture'} as any];
    const id=randomUUID(),bankId=randomUUID(),calls:Array<{url:string;init:RequestInit}>=[];
    let status='completed',currency='GEL',external=id,settled:string|undefined='12.34',refund:string|undefined='0.00';
    const fetcher:typeof fetch=async(url,init={})=>{
      const target=String(url);calls.push({url:target,init});
      assert.ok(new URL(target).hostname.includes('sandbox'),'sandbox must never call live BOG');
      assert.equal(init.redirect,'error');assert.ok(init.signal);
      if(target.endsWith('/token'))return Response.json({access_token:'fixture'});
      if(target.endsWith('/orders')) {
        const body=JSON.parse(String(init.body));
        assert.equal(body.external_order_id,id);assert.equal((init.headers as any)['Idempotency-Key'],id);
        assert.equal(body.purchase_units.total_amount,12.34);assert.equal(body.capture,'automatic');
        assert.equal(body.callback_url,'https://restaurant-fixture.example/api/v1/payments/bog/callback/sandbox');
        assert.equal(body.redirect_urls.success,'https://restaurant-fixture.example/?restaurant_order='+id);
        return Response.json({id:bankId,_links:{redirect:{href:'https://payment-sandbox.bog.ge/checkout/'+bankId}}});
      }
      assert.equal(target,'https://api-sandbox.bog.ge/payments/v1/receipt/'+bankId);
      return Response.json({order_id:bankId,external_order_id:external,order_status:{key:status},
        purchase_units:{currency_code:currency,request_amount:'12.34',transfer_amount:settled,refund_amount:refund}});
    };
    const gateway=restaurantBogGateway('sandbox',fetcher);
    assert.equal(gateway.isAvailable(),true);
    const order=await gateway.createOrder({id,amountMinor:1234,environment:'sandbox'});
    assert.equal(order.bankId,bankId);
    const input={id,bankId,amountMinor:1234,environment:'sandbox' as const};
    assert.equal((await gateway.readReceipt(input)).state,'SUCCEEDED');
    status='refunded_partially';refund='1.23';
    assert.deepEqual(await gateway.readReceipt(input),{externalOrderId:id,bankId,environment:'sandbox',currency:'GEL',
      requestedMinor:1234,settledMinor:1234,refundedMinor:123,state:'REFUND_CONFIRMED'});
    status='refunded';refund='12.34';assert.equal((await gateway.readReceipt(input)).refundedMinor,1234);
    // The documented BOG refund receipt uses the remaining transfer amount.
    settled='0.00';assert.equal((await gateway.readReceipt(input)).settledMinor,1234);
    status='refunded_partially';settled='11.11';refund='1.23';
    assert.equal((await gateway.readReceipt(input)).settledMinor,1234);
    status='refunded';settled='12.34';
    refund=undefined;assert.equal((await gateway.readReceipt(input)).state,'REFUND_REVIEW');
    status='completed';settled=undefined;await assert.rejects(gateway.readReceipt(input),/Unconfirmed/);
    settled='12.34';external=randomUUID();await assert.rejects(gateway.readReceipt(input),/does not match/);
    external=id;currency='USD';await assert.rejects(gateway.readReceipt(input),/does not match/);
    await assert.rejects(gateway.readReceipt({...input,environment:'live'}),/unavailable/);
    db.providerConfig.payment[0].isActive=false;assert.equal(gateway.isAvailable(),false);
    // Existing payments remain reconcilable after the provider is disabled.
    currency='GEL';status='completed';refund='0.00';assert.equal((await gateway.readReceipt(input)).state,'SUCCEEDED');
    assert.ok(calls.length>0);
  } finally {
    names.forEach((name,i)=>saved[i]===undefined?delete process.env[name]:process.env[name]=saved[i]);
    db.providerConfig.payment=providers;service.pool=oldPool;
  }
});
