import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {hourlyFour} from '../.audit-build/home-top15.js';
import {assertNicknameAvailable,nicknameTaken,NicknameTaken,isCraftsmanNickname} from '../.audit-build/craftsman-nicknames.js';
assert.equal(isCraftsmanNickname(undefined),false);assert.equal(isCraftsmanNickname(null),false);assert.equal(isCraftsmanNickname(123),false);
process.env.NODE_ENV='test';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD/.test(key))delete process.env[key];
for(let n=0;n<30;n++){
  const values=Array.from({length:n},(_,i)=>({id:String(i).padStart(2,'0')}));
  const seen=new Set();
  for(let h=0;h<Math.max(1,Math.ceil(n/4));h++){
    const batch=hourlyFour([...values,...values],h);
    assert.equal(batch.length,Math.min(4,n));assert.equal(new Set(batch.map(v=>v.id)).size,batch.length);
    batch.forEach(v=>seen.add(v.id));assert.deepEqual(batch,hourlyFour(values.toReversed(),h));
  }
  assert.equal(seen.size,n,'Every eligible craftsman appears within a cycle');
}
const pg=await PGlite.create();
await pg.exec(`CREATE TABLE craftsmen(id text PRIMARY KEY,name text);CREATE TABLE payment_intents(id text,status text,provider_checkout jsonb);`);
let locks=0;const sql={query:async(q,args)=>q.includes('pg_advisory_xact_lock')?(locks++,{rows:[]}):pg.query(q,args)};
try{
  await pg.query('INSERT INTO craftsmen VALUES($1,$2)',['one','MASTER123a']);
  assert.equal(await nicknameTaken(sql,' master123a '),true);
  await assert.rejects(assertNicknameAvailable(sql,'master123a','two'),NicknameTaken);
  await assertNicknameAvailable(sql,'master123a','one');
  await assertNicknameAvailable(sql,'გიორგი ბერიძე','other');
  await assertNicknameAvailable(sql,'master999z','new');
  await pg.query('INSERT INTO payment_intents VALUES($1,$2,$3)', ['order','PENDING',JSON.stringify({registration:{craftsman:{id:'pending',name:'master999z'}}})]);
  await assert.rejects(assertNicknameAvailable(sql,'MASTER999Z','another'),NicknameTaken);
  await assertNicknameAvailable(sql,'master999z','pending');
  await pg.query("UPDATE payment_intents SET status='FAILED'");
  await assertNicknameAvailable(sql,'master999z','another');
  await pg.query('DELETE FROM craftsmen');assert.equal(await nicknameTaken(sql,'master123a'),false);
  assert.ok(locks>=4);
}finally{await pg.close();}
console.log('PASS: hourly four-card coverage, stable ordering, final-batch padding, deduplication and short/empty catalogs; SQL nickname case/space collisions, pending checkout ownership/retry, failed-order release, legacy names and deleted accounts.');
const [{default:express},{apiRouter},{db},{storage}]=await Promise.all([import('express'),import('../.audit-build/routes.js'),import('../.audit-build/db.js'),import('../.audit-build/storage.js')]);
db.users.clear();db.craftsmen.clear();db.craftsmanListings.clear();db.top15Memberships.clear();
const city=db.cities[0].id,profession=db.professions[0].id,future=new Date(Date.now()+86400000).toISOString();
for(let i=0;i<7;i++){
  const id='public-'+i;db.users.set(id,{id,status:'ACTIVE',roles:['CRAFTSMAN'],phone:'+99555500000'+i});
  db.craftsmen.set(id,{id,userId:id,name:i===5?'BLOCKED_CANARY':i===6?'EXPIRED_CANARY':'Public '+i,phone:'+99555500000'+i,phoneVisible:i!==0,status:i===5?'BLOCKED':'ACTIVE',cityId:city,professionId:profession,bankAccount:'PRIVATE_BANK_CANARY',photos:[],description:'',workingHours:{}});
  db.craftsmanListings.set(id,{craftsmanId:id,status:'ACTIVE',expiresAt:future});
  db.top15Memberships.set(id,{id,craftsmanId:id,cityId:city,professionId:profession,status:'ACTIVE',expiresAt:i===6?'2000-01-01T00:00:00Z':future});
}
const old=storage.readTop15OfferData;storage.readTop15OfferData=async read=>read({query:async()=>({rows:[]})});
const app=express();app.use('/api/v1',apiRouter);const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
try{
  const origin='http://127.0.0.1:'+server.address().port;
  for(const lang of ['ka','ru','en']){
    const response=await fetch(origin+'/api/v1/public/home-top15',{headers:{'Accept-Language':lang}});assert.equal(response.status,200);
    const result=await response.json();assert.equal(result.cards.length,4);assert.equal(new Set(result.cards.map(c=>c.id)).size,4);
    assert.ok(Date.parse(result.refreshAt)>Date.parse(result.serverNow));
    const text=JSON.stringify(result);for(const secret of ['PRIVATE_BANK_CANARY','BLOCKED_CANARY','EXPIRED_CANARY','+995555000000'])assert.ok(!text.includes(secret));
  }
  const names=await(await fetch(origin+'/api/v1/craftsmen/nicknames')).json();assert.equal(names.names.length,3);assert.equal(new Set(names.names).size,3);names.names.forEach(name=>assert.match(name,/^master\d+[a-f0-9]+$/));
}finally{storage.readTop15OfferData=old;await new Promise(r=>server.close(r));}
console.log('PASS: anonymous showcase exposes only eligible public DTOs in three languages; hidden phones/banking/blocked/expired records stay excluded; suggestions are generated server-side.');
