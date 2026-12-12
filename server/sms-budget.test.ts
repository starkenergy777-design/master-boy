import assert from 'node:assert/strict';
import {test} from 'node:test';
import {reserveSmsBudget,SMS_DAY_MS,smsBucket,SMS_DAILY_BUDGET,type SmsSpend} from './sms-budget.js';
test('shared 10-minute interval and 5 rolling-day attempts survive loading saved state',()=>{
  let history:SmsSpend[]=[];
  const start=SMS_DAY_MS*2;
  for(let i=0;i<5;i++){
    const t=start+i*600_000;
    const reserved=reserveSmsBudget(JSON.parse(JSON.stringify(history)),'phone','ip'+i,t);
    assert.equal(reserved.retryAfterSeconds,0);
    history=reserved.history;
    assert.ok(reserveSmsBudget(history,'phone','another ip',t+200).retryAfterSeconds>=600);
  }
  assert.equal(reserveSmsBudget(history,'phone','ip',start+5*600_000).retryAfterSeconds,SMS_DAY_MS/1000-3000);
  assert.equal(reserveSmsBudget(history,'phone','ip',start+SMS_DAY_MS).retryAfterSeconds,0);
});
test('per IP and global cap applies across distinct phone numbers',()=>{
  const now=SMS_DAY_MS*2;
  let history:SmsSpend[]=[];
  for(let i=0;i<8;i++)history=reserveSmsBudget(history,'distinct-'+i,'same-ip',now).history;
  assert.equal(reserveSmsBudget(history,'new','same-ip',now).retryAfterSeconds,900);
  for(let i=8;i<SMS_DAILY_BUDGET;i++)history=reserveSmsBudget(history,'distinct-'+i,'ip-'+i,now).history;
  assert.equal(history.length,SMS_DAILY_BUDGET);
  assert.equal(reserveSmsBudget(history,'new','new-ip',now).retryAfterSeconds,SMS_DAY_MS/1000);
});
test('SMS history stores distinct keyed blind indexes, not phone or IP',()=>{
  const number='995555111222';
  const a=smsBucket('fixture','phone',number);
  assert.equal(a.length,64);
  assert.equal(a.includes(number),false);
  assert.notEqual(a,smsBucket('fixture','ip',number));
});
