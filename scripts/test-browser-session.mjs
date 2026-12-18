import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile,readdir} from 'node:fs/promises';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';

// All accounts and the PostgreSQL database are isolated fixtures.
for (const key of Object.keys(process.env)) if (/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOOTSTRAP|ACCESS_BLOCK/.test(key)) delete process.env[key];
process.env.NODE_ENV='test';
const [{apiRouter}, {db,hashPassword}, {storage}, {reserveDurableLoginAttempt}, {DeploymentWriter}] = await Promise.all([
  import('../server/routes.ts'), import('../server/db.ts'), import('../server/storage.ts'), import('../server/login-limit.ts'), import('../server/deployment-safety.ts'),
]);
const pg=await PGlite.create();
await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
for (const file of (await readdir(new URL('../migrations/',import.meta.url))).filter(file=>file.endsWith('.sql')&&!file.startsWith('002_')).sort()) {
  await pg.exec((await readFile(new URL('../migrations/'+file,import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
}
await pg.exec(`INSERT INTO public.server_secrets(secret_name,secret_value)
  VALUES ('provider_config','{"otherSetting":{"mustRemain":true}}') ON CONFLICT(secret_name) DO UPDATE SET secret_value=excluded.secret_value;`);
let queue=Promise.resolve();
function newPool() {
  return {async connect() {
    const previous=queue;
    let release;
    queue=new Promise(resolve=>{release=resolve;});
    await previous;
    return { query:async(sql,params)=>{ const r=await pg.query(sql,params);return {...r,rowCount:r.affectedRows??r.rows.length}; }, release };
  }};
}
storage.pool=newPool();
const app=express();
app.use(express.json());
app.use('/api/v1',apiRouter);
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const host='127.0.0.1:'+server.address().port;
const fakeSuper={id:'fixture-superadmin',phone:'+995555012310',password:hashPassword('synthetic-staff-pass-123'),roles:['SUPER_ADMIN'],status:'ACTIVE',createdAt:new Date().toISOString()};
db.users.set(fakeSuper.id,fakeSuper);
process.env.NODE_ENV='production';
await storage.claimDeploymentWriter();
async function request(path,{method='GET',browser=false,cookie,body,origin,site='same-origin',token}={}) {
  const response=await fetch(`http://${host}/api/v1${path}`,{
    method,headers:{
      ...(browser?{'X-Master-Boy-Browser':'session-v1','Sec-Fetch-Site':site,...(method!=='GET'?{Origin:origin??'https://'+host}:{})}:{}),
      ...(cookie?{Cookie:cookie}:{}),...(token?{Authorization:'Bearer '+token}:{}),
      ...(body?{'Content-Type':'application/json'}:{}),
    },...(body?{body:JSON.stringify(body)}:{}),
  });
  return {
    status:response.status,
    cache:response.headers.get('cache-control'),
    cookie:response.headers.get('set-cookie'),
    data:await response.json(),
  };
}
const credentials={phone:fakeSuper.phone,password:'synthetic-staff-pass-123'};
try {
  const login=await request('/auth/password/login',{method:'POST',browser:true,body:credentials});
  assert.equal(login.status,200,JSON.stringify(login.data));
  assert.equal(login.data.sessionEstablished,true);
  assert.deepEqual(login.data.user.roles,['SUPER_ADMIN']);
  assert.equal(login.data.sessionToken,undefined);
  assert.equal(login.data.token,undefined);
  assert.match(login.cookie,/^__Host-mb_session=mb_sess_[a-f0-9]{48};/);
  for (const directive of ['HttpOnly','Secure','SameSite=Lax','Path=/','Max-Age=43200']) assert.ok(login.cookie.includes(directive));
  assert.ok(!login.cookie.includes('Domain='));
  assert.equal(login.cache,'no-store');
  const cookie=login.cookie.split(';')[0];
  const otherOrigin=await request('/auth/logout',{method:'POST',browser:true,cookie,origin:'https://irrelevant.fixture',site:'cross-site'});
  assert.equal(otherOrigin.status,403);
  assert.equal(otherOrigin.cookie,null);
  const missingHeader=await request('/auth/me',{cookie});
  assert.equal(missingHeader.status,401);
  const current=await request('/auth/me',{browser:true,cookie});
  assert.equal(current.data.id,fakeSuper.id);
  assert.equal(current.cache,'no-store');
  const logout=await request('/auth/logout',{method:'POST',browser:true,cookie});
  assert.equal(logout.status,200);
  assert.match(logout.cookie,/^__Host-mb_session=;/);
  assert.equal((await request('/auth/me',{browser:true,cookie})).status,401);
  const apiLogin=await request('/auth/password/login',{method:'POST',body:credentials});
  assert.equal(apiLogin.status,200);
  assert.match(apiLogin.data.sessionToken,/^mb_sess_[a-f0-9]{48}$/);
  assert.equal(apiLogin.cookie,null);
  assert.equal((await request('/auth/me',{token:apiLogin.data.sessionToken})).status,200);
  console.log('PASS: built-in browser session is cookie-only, Secure HttpOnly, authenticated reload and logout, same-origin scope, Super Admin and legacy bearer access unchanged.');

  const craft={id:'fixture-craft-auto',phone:'+995555012311',password:hashPassword('synthetic-craft-pass-123'),roles:['CRAFTSMAN'],status:'ACTIVE',createdAt:new Date().toISOString()};
  db.users.set(craft.id,craft);
  const auto={phone:craft.phone,password:'synthetic-craft-pass-123',craftsmanAutoSignIn:true,expectedUserId:craft.id};
  const blockedStaff=await request('/auth/password/login',{method:'POST',browser:true,body:{...credentials,craftsmanAutoSignIn:true,expectedUserId:fakeSuper.id}});
  assert.equal(blockedStaff.status,401);assert.equal(blockedStaff.cookie,null);
  const wrongAccount=await request('/auth/password/login',{method:'POST',browser:true,body:{...auto,expectedUserId:'different'}});
  assert.equal(wrongAccount.status,401);assert.equal(wrongAccount.cookie,null);
  const noBrowser=await request('/auth/password/login',{method:'POST',body:auto});
  assert.equal(noBrowser.status,401);assert.equal(noBrowser.data.sessionToken,undefined);
  const automatic=await request('/auth/password/login',{method:'POST',browser:true,body:auto});
  assert.equal(automatic.status,200);assert.equal(automatic.data.sessionEstablished,true);assert.deepEqual(automatic.data.user.roles,['CRAFTSMAN']);
  craft.status='BLOCKED';
  const blockedCraft=await request('/auth/password/login',{method:'POST',browser:true,body:auto});
  assert.equal(blockedCraft.status,401);assert.equal(blockedCraft.cookie,null);
  assert.equal((await request('/auth/me',{browser:true,cookie:automatic.cookie.split(';')[0]})).status,403);
  console.log('PASS: automatic native sign-in is restricted to the expected active ordinary craftsman, never staff or bearer, and blocked accounts remain blocked.');

  const syntheticPhone='555-fixture-phone';
  const attempts=await Promise.all(Array.from({length:12},()=>reserveDurableLoginAttempt(storage.extensionDatabase(),syntheticPhone,'127.0.0.2')));
  assert.equal(attempts.filter(n=>n===0).length,10);
  const replacementWriter=new DeploymentWriter();
  const replacementPool=newPool();
  await replacementWriter.claim(replacementPool);
  assert.ok(await reserveDurableLoginAttempt(replacementWriter.wrap(replacementPool),syntheticPhone,'127.0.0.2')>0);
  const row=(await pg.query("SELECT secret_value FROM public.server_secrets WHERE secret_name='provider_config'")).rows[0].secret_value;
  assert.equal(row.otherSetting.mustRemain,true);
  assert.ok(!JSON.stringify(row.loginRateBudget).includes(syntheticPhone));
  assert.ok(!JSON.stringify(row.loginRateBudget).includes('127.0.0.2'));
  assert.ok(row.loginRateBudget.buckets.length<=4096);
  console.log('PASS: durable login budget admits only the configured attempts across independent pool instances, keeps co-located settings, stores digest keys only.');
} finally {
  await new Promise(resolve=>server.close(resolve));
  await pg.close();
  storage.pool=null;
}
