import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
process.env.NODE_ENV='test';
const [{default:express},{apiRouter},{db},{storage},{recordCraftsmanVisit}]=await Promise.all([
  import('express'),import('../server/routes.ts'),import('../server/db.ts'),import('../server/storage.ts'),import('../server/craftsman-presence.ts')
]);
const pg=await PGlite.create();
let server;
try{
  await pg.exec('CREATE ROLE anon;CREATE ROLE authenticated;');
  await pg.exec((await readFile(new URL('../migrations/001_initial_schema.sql',import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
  for(const file of ['003_advertisements_schema.sql','004_runtime_storage.sql','008_ai_provider_secrets.sql','009_superadmin_provider_config_secrets.sql','011_hard_delete_craftsmen_and_reconcile_top15.sql','012_admin_share_percentage.sql','014_top15_candidate_reservations.sql','015_financial_terms_and_cases.sql','016_unipay_terms_consent.sql','017_bog_payment_checkout.sql','019_deployment_writer_fence.sql','20261129092233_staff_group_chat.sql','20261218000100_craftsman_last_seen.sql'])await pg.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
  storage.pool={query:async(sql,args)=>pg.query(sql,args?.map(value=>Array.isArray(value)?'{'+value.join(',')+'}':value))};
  db.users.clear();db.sessions.clear();db.craftsmen.clear();
  const city=db.cities[0], profession=db.professions[0];
  await pg.query('INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng,is_active) VALUES($1,$2,$3,$4,$5,$6,true)',[city.id,city.name.ka,city.name.ru,city.name.en,city.lat,city.lng]);
  await pg.query('INSERT INTO professions(id,name_ka,name_ru,name_en) VALUES($1,$2,$3,$4)',[profession.id,profession.name.ka,profession.name.ru,profession.name.en]);
  let n=0;
  for(const [id,role] of [['one','CRAFTSMAN'],['two','CRAFTSMAN'],['admin','ADMIN'],['super','SUPER_ADMIN']]){
    const user={id,phone:'+995555'+String(++n).padStart(6,'0'),roles:[role],status:'ACTIVE',createdAt:new Date().toISOString()};
    db.users.set(id,user);db.sessions.set(id,{userId:id,createdAt:Date.now()});
    await pg.query("INSERT INTO users(id,phone,password_hash,roles,status) VALUES($1,$2,'synthetic',ARRAY[$3::user_role],'ACTIVE')",[id,user.phone,role]);
    if(role==='CRAFTSMAN'){
      const c={id:'cm-'+id,userId:id,name:id,phone:user.phone,cityId:city.id,professionId:profession.id,status:'ACTIVE'};
      db.craftsmen.set(c.id,c);
      await pg.query("INSERT INTO craftsmen(id,user_id,name,phone,city_id,profession_id,status) VALUES($1,$2,$3,$4,$5,$6,'ACTIVE')",[c.id,id,id,user.phone,city.id,profession.id]);
    }
  }
  const app=express();app.use(express.json());app.use('/api/v1',apiRouter);
  server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/api/v1';
  async function req(path,token,status,body){
    const res=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const data=await res.json();assert.equal(res.status,status,JSON.stringify(data));return data;
  }
  const visits='/admin/craftsmen/presence?ids=cm-one,cm-two';
  const send='/craftsmen/me/site-presence';
  const a=crypto.randomUUID(),b=crypto.randomUUID();
  const read=async(token='admin')=>Object.fromEntries((await req(visits,token,200)).map(row=>[row.id,row]));
  await req(visits,null,401);await req(visits,'one',403);await req(send,'admin',403,{viewId:a,visible:true});
  await req(send,'one',400,{viewId:'invalid',visible:true});
  assert.equal((await read())['cm-one'].lastSeenAt,null);
  await req(send,'one',200,{viewId:a,visible:true,craftsmanId:'cm-two'});
  let rows=await read();
  assert.equal(rows['cm-one'].online,true);assert.ok(rows['cm-one'].lastSeenAt);assert.equal(rows['cm-two'].online,false);assert.equal(rows['cm-two'].lastSeenAt,null);
  assert.deepEqual(await read('super'),rows);
  await req(send,'one',200,{viewId:b,visible:true});
  await req(send,'one',200,{viewId:a,visible:false});
  assert.equal((await read())['cm-one'].online,true);
  await req(send,'one',200,{viewId:b,visible:false});
  rows=await read();assert.equal(rows['cm-one'].online,false);assert.ok(rows['cm-one'].lastSeenAt);
  await req(send,'one',200,{viewId:a,visible:true});db.sessions.delete('one');
  rows=await read();assert.equal(rows['cm-one'].online,false);assert.ok(rows['cm-one'].lastSeenAt);
  await recordCraftsmanVisit(storage.extensionDatabase(),'cm-two','one');
  assert.equal((await read())['cm-two'].lastSeenAt,null);
  db.sessions.set('one',{userId:'one',createdAt:Date.now()});
  await req(send,'one',200,{viewId:a,visible:true});db.users.get('one').status='BLOCKED';
  assert.equal((await read())['cm-one'].online,false);await req(send,'one',403,{viewId:a,visible:true});
  for(const role of ['anon','authenticated']){
    await pg.exec('SET ROLE '+role);
    await assert.rejects(pg.query('SELECT * FROM masterboy_staff.craftsman_last_seen'));
    await pg.exec('RESET ROLE');
  }
  await pg.exec('SET ROLE masterboy_app');
  assert.equal((await pg.query('SELECT * FROM masterboy_staff.craftsman_last_seen')).rows.length,1);
  await pg.exec('RESET ROLE');
  console.log('PASS: both staff roles, authentication, spoofing, multiple tabs, logout, blocking, durable last visit and restricted SQL access');
}finally{if(server)await new Promise(resolve=>server.close(resolve));await pg.close();}
