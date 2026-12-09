import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
process.env.NODE_ENV='test';
process.env.CRAFTSMAN_ACCESS_BLOCKS_ENABLED='true';
for(const k of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD/.test(k))delete process.env[k];
const [{default:express},{apiRouter},{db,hashPassword},{storage},{accessBlockGuard,accessBlockIndex,canonicalAccessIp}]=await Promise.all([
  import('express'),import('../.audit-build/routes.js'),import('../.audit-build/db.js'),import('../.audit-build/storage.js'),
  import('../.audit-build/craftsman-access-blocks.js'),
]);
assert.equal(canonicalAccessIp('::ffff:192.0.2.42'),'192.0.2.42');
assert.equal(canonicalAccessIp('2001:0DB8:0:0:0:0:0:042'),'2001:db8::42');
assert.equal(canonicalAccessIp('192.0.2.42, 198.51.100.18'),null);
assert.equal(canonicalAccessIp('fe80::1%wlan0'),null);
const pg=await PGlite.create();
let tail=Promise.resolve(),failCase=false,server,origin;
async function connect() {
  const last=tail;let release;tail=new Promise(resolve=>release=resolve);await last;
  return {query:async(sql,args)=>{if(failCase&&sql.includes('INSERT INTO masterboy_block.cases'))throw new Error('fixture rollback');
    const params=sql.includes("::user_role[]")&&args?args.map(v=>Array.isArray(v)&&v.every(s=>typeof s==="string"&&/^[A-Z_]+$/.test(s))?"{"+v.join(",")+"}":v):args;
    const r=await pg.query(sql,params).catch(e=>{console.error(e.code,e.message,sql.trim().split('\n')[0]);throw e;});return {...r,rowCount:r.affectedRows??r.rows.length};},release};
}
const pool={connect,query:async(sql,args)=>{const client=await connect();try{return await client.query(sql,args);}finally{client.release();}}};
storage.pool=pool;
const migrations=['001_initial_schema.sql','003_advertisements_schema.sql','004_runtime_storage.sql','008_ai_provider_secrets.sql',
  '009_superadmin_provider_config_secrets.sql','011_hard_delete_craftsmen_and_reconcile_top15.sql','012_admin_share_percentage.sql',
  '014_top15_candidate_reservations.sql','015_financial_terms_and_cases.sql','016_unipay_terms_consent.sql','017_bog_payment_checkout.sql','019_deployment_writer_fence.sql'];
const readMigration=async file=>(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";','');
const password='fixture Password! never exported',iban='GE00BG0000000000000001';
function actor(id, phone, role, status='ACTIVE', bankAccount) {
  const now=new Date().toISOString();
  const user={id,phone,password:hashPassword(password),roles:[role],status,createdAt:now};
  db.users.set(id,user);
  db.sessions.set('fixture-'+id,{userId:id,createdAt:Date.now()});
  if(role==='CRAFTSMAN'){
    const c={id:'profile-'+id,userId:id,name:'Craftsman '+id,description:'Unrelated private field',phone,phoneVisible:false,
      cityId:'city-tbilisi',professionId:'prof-plumber',status,bankAccount,photos:[],workingHours:{},createdAt:now,updatedAt:now};
    db.craftsmen.set(c.id,c);
  }
  return user;
}
async function go(url,{method='GET',actor,ip='203.0.113.1',cookie,body}={}) {
  const r=await fetch(origin+url,{method,headers:{'CF-Connecting-IP':ip,...(cookie?{Cookie:cookie}:{}),
    ...(actor?{Authorization:'Bearer fixture-'+actor}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  return {status:r.status,data:await r.json(),headers:r.headers};
}
const api='/api/v1';
const warnings=api+'/admin/craftsmen/access-block-warnings';
const block=id=>api+'/admin/craftsmen/profile-'+id+'/block';
const unblock=id=>api+'/admin/craftsmen/profile-'+id+'/unblock';
const report=(id,kind)=>api+'/admin/craftsmen/profile-'+id+'/access-block/'+kind;
try {
  await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  for(const f of migrations)await pg.exec(await readMigration(f));
  db.users.clear();db.sessions.clear();db.craftsmen.clear();
  db.craftsmanListings.clear();db.top15Prices.clear();db.top15Memberships.clear();db.top15Reservations.clear();db.paymentIntents.clear();
  db.auditLog=[];db.aiReports=[];db.supportMessages=[];db.advertisements.clear();
  db.bootstrap.enabled=false;db.listingPrice.amountMinor=0;
  actor('admin','+995555222001','ADMIN');
  actor('super','+995555222002','SUPER_ADMIN');
  const target=actor('target','+995555222003','CRAFTSMAN','ACTIVE',iban);
  const legacy=actor('legacy','+995555222004','CRAFTSMAN','BLOCKED','GE00BG0000000000000002');
  const other=actor('other','+995555222005','CRAFTSMAN','ACTIVE');
  await pg.query("INSERT INTO cities (id,name_ka,name_ru,name_en,lat,lng) VALUES('city-tbilisi','თბილისი','Tbilisi','Tbilisi',41,44) ON CONFLICT DO NOTHING");
  await pg.query("INSERT INTO professions (id,name_ka,name_ru,name_en) VALUES('prof-plumber','სანტექნიკოსი','Plumber','Plumber') ON CONFLICT DO NOTHING");
  await db.persistRuntimeState();
  await pg.exec(await readMigration('20261209110000_craftsman_access_blocks.sql'));
  const backendRights=await pg.query(`SELECT has_schema_privilege('anon','masterboy_block','USAGE') anon,
    has_schema_privilege('authenticated','masterboy_block','USAGE') authenticated,
    has_schema_privilege('masterboy_app','masterboy_block','USAGE') backend`);
  assert.deepEqual(backendRights.rows[0],{anon:false,authenticated:false,backend:true});
  await accessBlockIndex.load(pool);
  assert.equal(accessBlockIndex.matchesPhone(legacy.phone),true);
  assert.equal(accessBlockIndex.matchesBank('ge00 BG00 0000 0000 0000 02'),true);
  const app=express();app.use(accessBlockGuard());app.use(express.json());app.use(api,apiRouter);
  app.get('/',(_req,res)=>res.json({public:true}));
  app.get('/health',(_req,res)=>res.json({ready:true}));
  server=app.listen(0,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:'+server.address().port;
  const ip='2001:db8::42',differentIp='198.51.100.3';
  assert.equal((await go(api+'/auth/login',{ip,method:'POST',body:{phone:target.phone,password:'incorrect'}})).status,401);
  assert.equal((await pg.query("SELECT COUNT(*)::int count FROM masterboy_block.observed_access")).rows[0].count,0);
  const login=await go(api+'/auth/login',{ip,method:'POST',body:{phone:target.phone,password}});
  assert.equal(login.status,200);
  assert.match(login.headers.get('set-cookie'),/HttpOnly/i);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  assert.equal((await go('/',{ip,cookie})).status,200);
  const otherLogin=await go(api+'/auth/login',{ip:differentIp,method:'POST',body:{phone:other.phone,password}});
  assert.equal(otherLogin.status,200);
  const otherCookie=otherLogin.headers.get('set-cookie').split(';')[0];
  assert.equal((await go(block('target'),{method:'PUT',actor:'admin',body:{mode:'foo'}})).status,422);
  assert.equal((await go(block('target'),{method:'PUT',actor:'other'})).status,403);
  failCase=true;
  assert.equal((await go(block('target'),{method:'PUT',actor:'admin'})).status,503);
  assert.equal(db.users.get(target.id).status,'ACTIVE');
  assert.equal((await pg.query('SELECT status FROM public.users WHERE id=$1',[target.id])).rows[0].status,'ACTIVE');
  assert.equal((await go('/',{ip,cookie})).status,200);
  failCase=false;
  assert.equal((await go(block('target'),{method:'PUT',actor:'admin'})).status,200);
  assert.equal(db.sessions.has('fixture-target'),false);
  assert.equal((await go('/',{ip:'2001:0db8::0042'})).status,200,'Default partial mode must not block a shared network');
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM masterboy_block.observed_access WHERE user_id='other' AND ip_key=$1",[ip])).rows[0].n,0,
    'Anonymous page access is not attributed to another user');
  for(const actor of ['admin','super'])assert.deepEqual((await go(warnings,{actor})).data,{profileIds:[]});
  assert.equal((await go(api+'/auth/me',{ip,cookie:otherCookie,actor:'other'})).status,200);
  assert.equal((await go('/',{ip,cookie:otherCookie})).status,200,'The warning must not block the other browser');
  assert.equal((await pg.query("SELECT status FROM public.users WHERE id='other'")).rows[0].status,'ACTIVE');
  for(const actor of ['admin','super']){
    const warning=await go(warnings,{actor});
    assert.equal(warning.status,200);
    assert.match(warning.headers.get('cache-control'),/no-store/);
    assert.deepEqual(warning.data,{profileIds:['profile-other']});
    assert.ok(!JSON.stringify(warning.data).includes(ip));
  }
  assert.equal((await go(warnings)).status,401);
  assert.equal((await go(warnings,{actor:'other'})).status,403);
  assert.equal((await go('/',{ip:differentIp,cookie})).status,403);
  assert.equal((await go('/',{ip:differentIp})).status,200);
  assert.equal((await go('/health',{ip,cookie})).status,200);
  assert.equal((await go(api+'/auth/login',{ip:differentIp,method:'POST',body:{phone:target.phone,password}})).status,401);
  const reg={phone:other.phone.replace(/5$/,'6'),password,name:'Different fixture',cityId:'city-tbilisi',professionId:'prof-plumber',bankAccount:'ge00-bg00 0000 0000 0000 01'};
  assert.equal((await go(api+'/auth/register',{ip:differentIp,method:'POST',body:reg})).status,403);
  assert.equal((await go(api+'/auth/register',{ip:differentIp,method:'POST',body:{...reg,phone:target.phone,bankAccount:''}})).status,403);
  assert.equal((await go(report('target','view'),{method:'POST'})).status,401);
  assert.equal((await go(report('target','export'),{method:'POST',actor:'other'})).status,403);
  await pg.exec('SET ROLE anon;');
  try {await assert.rejects(()=>pg.query('SELECT * FROM masterboy_block.cases'),{code:'42501'});}
  finally {await pg.exec('RESET ROLE;');}
  await pg.exec('SET ROLE authenticated;');
  try {await assert.rejects(()=>pg.query('SELECT * FROM masterboy_block.report_access'),{code:'42501'});}
  finally {await pg.exec('RESET ROLE;');}

  assert.equal((await go(report('other','export'),{method:'POST',actor:'admin'})).status,404);
  for(const staff of ['admin','super']){
    const viewed=await go(report('target','view'),{method:'POST',actor:staff});
    assert.equal(viewed.status,200);assert.match(viewed.headers.get('cache-control'),/no-store/);
    assert.equal(viewed.data.mode,'partial');
    assert.deepEqual(viewed.data.bankAccounts,[iban]);assert.deepEqual(viewed.data.phones,[target.phone.slice(1)]);
    assert.equal(viewed.data.observations[0].ip,ip);assert.match(viewed.data.observations[0].browserReference,/^[a-f\d]{24}$/);
    const exported=await go(report('target','export'),{method:'POST',actor:staff});
    assert.equal(exported.status,200);assert.match(exported.headers.get('content-disposition'),/^attachment; filename="master-boy-block-/);
    const {checksumSha256,...safe}=exported.data;
    assert.equal(checksumSha256,createHash('sha256').update(JSON.stringify(safe)).digest('hex'));
    for(const secret of [cookie,cookie.split('=')[1],password,'fixture-target','Unrelated private field','password','browserId']) {
      if(secret==='fixture-target') {assert.ok(!JSON.stringify(safe).includes('"'+secret+'"'));continue;}
      assert.ok(!JSON.stringify(safe).includes(secret));
    }
  }
  const legacyReport=await go(report('legacy','view'),{method:'POST',actor:'admin'});
  assert.equal(legacyReport.status,200);assert.equal(legacyReport.data.mode,'partial');assert.deepEqual(legacyReport.data.observations,[]);
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM masterboy_block.report_access WHERE user_id=$1",[target.id])).rows[0].n,4);
  await accessBlockIndex.load(pool);
  assert.equal((await go('/',{ip:differentIp,cookie})).status,403);
  assert.equal((await go(block('other'),{method:'PUT',actor:'admin',body:{mode:'full'}})).status,200);
  assert.equal((await go('/',{ip,cookie:otherCookie})).status,403);
  assert.equal((await go('/',{ip:'2001:0db8::0042'})).status,403);
  assert.equal((await go(report('other','view'),{method:'POST',actor:'super'})).data.mode,'full');
  await accessBlockIndex.load(pool);
  assert.equal((await go('/',{ip})).status,403,'The full IP restriction survives a restart');
  assert.equal((await go('/',{ip:'203.0.113.2'})).status,200);
  assert.equal((await go(unblock('target'),{method:'PUT',actor:'super'})).status,200);
  assert.equal((await go('/',{ip,cookie})).status,403, 'A separate case still blocks the shared IP');
  assert.equal((await go('/',{ip:'203.0.113.2',cookie})).status,200, 'Unblocking clears only the released case browser');
  assert.equal((await go(unblock('other'),{method:'PUT',actor:'admin'})).status,200);
  assert.equal((await go('/',{ip,cookie})).status,200);
  assert.equal(accessBlockIndex.matchesBank(iban),false);
  assert.deepEqual((await go(warnings,{actor:'admin'})).data,{profileIds:[]});
  assert.equal((await go(report('target','view'),{method:'POST',actor:'admin'})).status,404);
  assert.equal((await pg.query("SELECT status FROM users WHERE id=$1",[target.id])).rows[0].status,'ACTIVE');
  assert.equal((await go(api+'/auth/login',{ip,method:'POST',body:{phone:target.phone,password},cookie})).status,200);
  assert.equal((await go(block('target'),{method:'PUT',actor:'super',body:{mode:'partial'}})).status,200);
  assert.equal((await go('/',{ip})).status,200);
  process.env.CRAFTSMAN_ACCESS_BLOCKS_ENABLED='false';
  assert.equal((await go('/',{ip,cookie})).status,200);
  assert.equal((await go(report('target','view'),{method:'POST',actor:'super'})).status,404);
  process.env.CRAFTSMAN_ACCESS_BLOCKS_ENABLED='true';
  assert.equal((await go(api+'/admin/craftsmen/profile-target',{method:'DELETE',actor:'super'})).status,200);
  assert.equal((await go('/',{ip,cookie})).status,200);
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM masterboy_block.cases WHERE user_id=$1",[target.id])).rows[0].n,0);
  console.log('PASS: partial mode warns without blocking shared IP; explicit full mode blocks shared IP; both staff roles see only warning IDs. Verified migration/role grants, normalized phone+IBAN, atomic rollback, audited exports for both roles, reload, unblock and hard-delete cleanup');
} finally {
  if(server)await new Promise(resolve=>server.close(resolve));await pg.close();
}
