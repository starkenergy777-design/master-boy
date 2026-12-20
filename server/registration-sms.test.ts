import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRegistrationSms, type SmsSettings } from './registration-sms.js';

const fixtureKey='fake_gosms_credential_012345678901234';
const issue={phone:'+995555099999',purpose:'craftsman'};
function fixture(initial?:SmsSettings) {
  process.env.REGISTRATION_SMS_ENCRYPTION_KEY = Buffer.alloc(32, 19).toString('base64');
  let stored:SmsSettings=initial??{enabled:false};
  let clock=0, disableLimit=false, deny=false, vendorError=false, sendCount=0;
  const challenged=new Map<string,string>();
  const eventModes=new Set<string>();
  const revisions=new Map<string,number>();
  const sms=createRegistrationSms({
    load:async()=>stored,
    save:async(next,previous)=>stored.revision===previous?(stored=next):null,
    clock:()=>clock,
    limit:()=>!disableLimit,
    maySend:()=>!deny,
    eventPolicy:async p=>({enabled:eventModes.has(p),revision:String(revisions.get(p)??0)}),
    request:async (url,options)=>{
      const target=new URL(String(url)), data=JSON.parse(String(options?.body));
      assert.equal(target.origin,'https://api.gosms.ge');
      assert.equal(target.search,'');
      assert.equal(options?.redirect,'error');
      if (data.api_key!==fixtureKey) return Response.json({success:false},{status:400});
      if(vendorError)return new Response('provider failure',{status:503});
      if(target.pathname.endsWith('/sms-balance'))return Response.json({success:true,balance:20});
      if(target.pathname.endsWith('/otp/send')){
        sendCount++;
        const hash='vendor-'+sendCount;
        challenged.set(hash,data.phone);
        return Response.json({success:true,to:data.phone,hash});
      }
      return Response.json({success:true,verify:data.code==='123456'&&challenged.get(data.hash)===data.phone});
    }
  });
  return {sms,eventModes,revisions, get settings(){return stored;},advance:(ms:number)=>{clock+=ms;},get sends(){return sendCount;},
    rateLimit:()=>{disableLimit=true;},denySend:()=>{deny=true;},providerDown:()=>{vendorError=true;}};
}
const rejects=(promise:Promise<unknown>,code:string)=>assert.rejects(promise,{code});

test('disabled by default, key validated and encrypted, explicit enable, and no secret read-back',async()=>{
  const {sms}=fixture();
  assert.deepEqual(await sms.getStatus(),{enabled:false,keyConfigured:false});
  await sms.requireProof(issue.phone,'craftsman',undefined);
  await rejects(sms.send(issue,'local'),'REGISTRATION_SMS_DISABLED');
  await rejects(sms.update({enabled:true}),'REGISTRATION_SMS_KEY_REQUIRED');
  await rejects(sms.update({enabled:false,apiKey:'wrong_secret_but_long_enough'}),'REGISTRATION_SMS_INVALID_KEY');
  assert.deepEqual(await sms.update({enabled:false,apiKey:fixtureKey}),{enabled:false,keyConfigured:true});
  assert.deepEqual(await sms.update({enabled:true}),{enabled:true,keyConfigured:true});
});
test('code and proof are separate; proof cannot be reused, applied to another phone or applied across roles',async()=>{
  const f=fixture(), {sms}=f;
  await sms.update({enabled:true,apiKey:fixtureKey});
  await sms.update({enabled:true},'restaurant');
  assert.ok(f.settings.ciphertext?.startsWith('v1.'));
  assert.ok(!JSON.stringify(f.settings).includes(fixtureKey));
  const {challengeId}=await sms.send(issue,'local');
  await rejects(sms.verify({challengeId,code:'12345'},'local'),'REGISTRATION_SMS_INVALID_CODE');
  await rejects(sms.verify({challengeId,code:'000000'},'local'),'REGISTRATION_SMS_INVALID_CODE');
  await rejects(sms.requireProof(issue.phone,'craftsman',challengeId),'REGISTRATION_SMS_REQUIRED');
  const {proof}=await sms.verify({challengeId,code:'123456'},'local');
  await rejects(sms.verify({challengeId,code:'123456'},'local'),'REGISTRATION_SMS_EXPIRED');
  await rejects(sms.requireProof('+995555088888','craftsman',proof),'REGISTRATION_SMS_REQUIRED');
  await rejects(sms.requireProof(issue.phone,'restaurant',proof),'REGISTRATION_SMS_REQUIRED');
  const attempts=await Promise.allSettled([sms.requireProof(issue.phone,'craftsman',proof),sms.requireProof(issue.phone,'craftsman',proof)]);
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
});
test('expires codes, limits invalid attempts, invalidates prior proof on disable/re-enable',async()=>{
  const f=fixture(), {sms}=f;
  await sms.update({enabled:true,apiKey:fixtureKey});
  const {challengeId}=await sms.send(issue,'local');
  const verify=(id:string,code:string)=>sms.verify({challengeId:id,code},'local');
  for(let i=0;i<4;i++)await rejects(verify(challengeId,'000000'),'REGISTRATION_SMS_INVALID_CODE');
  await rejects(verify(challengeId,'000000'),'REGISTRATION_SMS_EXPIRED');
  await rejects(verify(challengeId,'123456'),'REGISTRATION_SMS_EXPIRED');
  f.advance(30_000);
  const expiring=await sms.send(issue,'local');
  f.advance(301_000);
  await rejects(verify(expiring.challengeId,'123456'),'REGISTRATION_SMS_EXPIRED');
  const last=await sms.send(issue,'local');
  const verified=await verify(last.challengeId,'123456');
  await sms.update({enabled:false});
  await sms.requireProof(issue.phone,'craftsman',undefined);
  await sms.update({enabled:true});
  await rejects(sms.requireProof(issue.phone,'craftsman',verified.proof),'REGISTRATION_SMS_REQUIRED');
});
test('blocked numbers and rate limits do not send; a provider outage cannot verify a phone',async()=>{
  let f=fixture();await f.sms.update({enabled:true,apiKey:fixtureKey});f.denySend();
  await rejects(f.sms.send(issue,'local'),'REGISTRATION_SMS_CANNOT_SEND');assert.equal(f.sends,0);
  f=fixture();await f.sms.update({enabled:true,apiKey:fixtureKey});f.rateLimit();
  await rejects(f.sms.send(issue,'local'),'REGISTRATION_SMS_RATE_LIMIT');assert.equal(f.sends,0);
  f=fixture();await f.sms.update({enabled:true,apiKey:fixtureKey});f.providerDown();
  await rejects(f.sms.send(issue,'local'),'REGISTRATION_SMS_UNAVAILABLE');assert.equal(f.sends,0);
});

test('legacy settings migrate on first scoped toggle; one switch cannot revoke the other purpose',async()=>{
 const initial=fixture();await initial.sms.update({enabled:true,apiKey:fixtureKey});
 const f=fixture({enabled:true,ciphertext:initial.settings.ciphertext,revision:'legacy-shared'});
 const {sms}=f, restaurant={...issue,phone:'+995555088888',purpose:'restaurant'};
 assert.equal((await sms.getStatus('restaurant')).enabled,true);
 const craft=await sms.send(issue,'local'),venue=await sms.send(restaurant,'local');
 await sms.update({enabled:false},'restaurant');
 assert.equal((await sms.getStatus()).enabled,true);
 assert.equal((await sms.getStatus('restaurant')).enabled,false);
 await rejects(sms.verify({challengeId:venue.challengeId,code:'123456'},'local'),'REGISTRATION_SMS_EXPIRED');
 const craftProof=await sms.verify({challengeId:craft.challengeId,code:'123456'},'local');
 await sms.requireProof(issue.phone,'craftsman',craftProof.proof);
 await sms.update({enabled:true},'restaurant');
 const restaurantChallenge=await sms.send(restaurant,'local');
 await sms.update({enabled:false});
 assert.equal((await sms.getStatus()).enabled,false);
 assert.equal((await sms.getStatus('restaurant')).enabled,true);
 assert.equal((await sms.recoveryStatus()).enabled,true); // Legacy ON is preserved independently.
 await rejects(sms.send(issue,'local'),'REGISTRATION_SMS_DISABLED');
 const restaurantProof=await sms.verify({challengeId:restaurantChallenge.challengeId,code:'123456'},'local');
 await sms.requireProof(restaurant.phone,'restaurant',restaurantProof.proof);
 await rejects(sms.requireProof(restaurant.phone,'restaurant',undefined),'REGISTRATION_SMS_REQUIRED');
 await rejects(sms.update({enabled:true,apiKey:fixtureKey},'restaurant'),'REGISTRATION_SMS_INVALID_SETTINGS');
 assert.equal(f.settings.ciphertext,initial.settings.ciphertext);
 const old=await sms.send(restaurant,'local');
 await sms.update({enabled:false,apiKey:fixtureKey});
 await rejects(sms.verify({challengeId:old.challengeId,code:'123456'},'local'),'REGISTRATION_SMS_EXPIRED');
 assert.equal((await sms.getStatus('restaurant')).enabled,true);
});

test('event scopes use independent switches and cannot reuse other category proofs',async()=>{
  const {sms,eventModes}=fixture();
  await sms.update({enabled:false,apiKey:fixtureKey});
  eventModes.add('event-hall');
  eventModes.add('event-both');
  assert.equal((await sms.getStatus('craftsman')).enabled,false);
  assert.equal((await sms.getStatus('restaurant')).enabled,false);
  assert.equal((await sms.getStatus('event-hall')).enabled,true);
  assert.equal((await sms.getStatus('event-organizer')).enabled,false);
  const {challengeId}=await sms.send({...issue,purpose:'event-hall'},'local');
  const {proof}=await sms.verify({challengeId,code:'123456'},'local');
  await rejects(sms.requireProof(issue.phone,'event-both',proof),'REGISTRATION_SMS_REQUIRED');
  await sms.requireProof(issue.phone,'event-hall',proof);
  await rejects(sms.requireProof(issue.phone,'event-hall',proof),'REGISTRATION_SMS_REQUIRED');
  const challenge=await sms.send({...issue,purpose:'event-hall'},'local');
  eventModes.delete('event-hall');
  await rejects(sms.verify({...challenge,code:'123456'},'local'),'REGISTRATION_SMS_EXPIRED');
});

test('recovery can be disabled independently; key-only saves do not change any switch',async()=>{
  const {sms}=fixture({enabled:true});
  await sms.update({apiKey:fixtureKey});
  for(const kind of ['craftsman','restaurant','recovery'] as const)assert.equal((await sms.getStatus(kind)).enabled,true);
  await sms.update({enabled:false},'recovery');
  assert.equal((await sms.recoveryStatus()).enabled,false);
  assert.equal((await sms.getStatus('craftsman')).enabled,true);
  assert.equal((await sms.getStatus('restaurant')).enabled,true);
  const challenge=await sms.send(issue,'local');
  await sms.update({enabled:false},'recovery');
  await sms.update({enabled:true}); // No-op save.
  assert.ok((await sms.verify({...challenge,code:'123456'},'local')).proof);
  await rejects(sms.update({apiKey:fixtureKey},'recovery'),'REGISTRATION_SMS_INVALID_SETTINGS');
});

test('event isolation also applies to verified proofs; key rotation and toggle cycles revoke stale work',async()=>{
  const {sms,eventModes,revisions}=fixture();
  await sms.update({apiKey:fixtureKey});
  eventModes.add('event-organizer');
  const event={...issue,purpose:'event-organizer'};
  const a=await sms.send(event,'local');
  const {proof}=await sms.verify({...a,code:'123456'},'local');
  await sms.update({enabled:true},'recovery');
  await sms.update({enabled:true},'restaurant');
  await sms.update({enabled:true});
  await sms.requireProof(issue.phone,'event-organizer',proof);
  const cycle=await sms.send(event,'local');
  revisions.set('event-organizer',2);
  await rejects(sms.verify({...cycle,code:'123456'},'local'),'REGISTRATION_SMS_EXPIRED');
  const rotation=await sms.send(event,'local');
  await sms.update({apiKey:fixtureKey});
  await rejects(sms.verify({...rotation,code:'123456'},'local'),'REGISTRATION_SMS_EXPIRED');
});
