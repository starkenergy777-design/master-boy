import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
const data=new Map();let stored=null,storeCalls=0,getCalls=0,mediationCalls=0,mode='normal';
const localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
class PasswordCredential{constructor({id,password}){this.id=id;this.password=password;this.type='password';}}
const credentials={async store(c){storeCalls++;if(mode==='reject')throw new Error('Native saving disabled');stored=c;return c;},
 async get(options){getCalls++;assert.equal(options.mediation,'silent');assert.equal(options.password,true);return mode==='no-credential'?null:stored;},
 async preventSilentAccess(){mediationCalls++;}};
Object.defineProperty(globalThis,'localStorage',{value:localStorage,configurable:true});
Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
Object.defineProperty(globalThis,'window',{value:{isSecureContext:true,PasswordCredential},configurable:true});
Object.defineProperty(globalThis,'navigator',{value:{credentials},configurable:true});
const m=await import('../src/craftsmanAutoSignIn.ts');
const user={id:'fixture-craft',roles:['CRAFTSMAN']};const phone='+995555010900',password='Synthetic fixture password';
assert.equal(m.supportsCraftsmanAutoSignIn(),true);
assert.equal(await m.getRememberedCraftsmanCredential(),null);
assert.equal(getCalls,0,'No native access before consent');
await m.offerCraftsmanAutoSignIn(user,phone,password,false);
assert.equal(storeCalls,0);
for(const role of ['ADMIN','SUPER_ADMIN','RESTAURANT_OWNER','AD_PARTNER'])await m.offerCraftsmanAutoSignIn({...user,roles:[role]},phone,password,true);
assert.equal(storeCalls,0,'Privileged and other roles never enroll in automatic sign-in');
await m.offerCraftsmanAutoSignIn(user,phone,password,true);
assert.equal(storeCalls,1);assert.ok(m.rememberedCraftsman(user));
assert.deepEqual(await m.getRememberedCraftsmanCredential(),{phone,password,userId:user.id});
const marker=JSON.stringify([...data]);
assert.ok(!marker.includes(password)&&!marker.includes(phone),'No raw credentials in local storage');
stored=new PasswordCredential({id:'+995555010901',password:'another fixture'});assert.equal(await m.getRememberedCraftsmanCredential(),null,'Do not submit a different credential');
mode='no-credential';assert.equal(await m.getRememberedCraftsmanCredential(),null,'Native manager may decline silent sign-in');
m.forgetCraftsmanAutoSignIn(true);assert.equal(mediationCalls,1);assert.equal(await m.getRememberedCraftsmanCredential(),null);
mode='reject';await m.offerCraftsmanAutoSignIn(user,phone,password,true);assert.equal(m.rememberedCraftsman(),false,'Rejected native save never sets opt-in');
mode='normal';await m.offerCraftsmanAutoSignIn(user,phone,password,true);
const controller=new AbortController();controller.abort();assert.equal(await m.getRememberedCraftsmanCredential(controller.signal),null);
assert.equal(m.rememberedCraftsman({...user,roles:['CRAFTSMAN','ADMIN']}),false);
console.log('PASS: explicit craftsman opt-in, native save and silent retrieval, no raw local credentials, mismatch, unsupported/declined save, logout and cancellation.');
