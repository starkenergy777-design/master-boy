import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {quoteRestaurantTop15,startRestaurantTop15} from '../server/restaurants/top15.ts';
import {listManagedRestaurants} from '../server/restaurants/owner.ts';
const pg=await PGlite.create();
const migration=async file=>pg.exec((await readFile(new URL('../migrations/'+file,import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
const pool={connect:async()=>({query:(q,a)=>pg.query(q,a),release(){}}),query:(q,a)=>pg.query(q,a)};
const scalar=async(q,a)=> (await pg.query(q,a)).rows[0]?.n;
try{
 await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
 const filename='20261218000500_restaurant_registration_grace.sql';
 for(const file of (await readdir(new URL('../migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')&&!f.startsWith('002_')&&f!==filename).sort()) await migration(file);
 await pg.exec(`INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng) VALUES('trial-city','trial','trial','trial',42,41);
 INSERT INTO users(id,phone,password_hash,roles) VALUES('staff-grace','+995555000000','test',ARRAY['SUPER_ADMIN']::user_role[]);
 INSERT INTO masterboy_restaurant_top15.city_config(city_id,amount_minor) VALUES('trial-city',3000);`);
 async function venue(n,status='ACTIVE'){
   await pg.query("INSERT INTO users(id,phone,password_hash,roles) VALUES($1,$2,'secret-fixture',ARRAY['RESTAURANT_OWNER']::user_role[])",['u'+n,'+99555500'+String(n).padStart(4,'0')]);
   await pg.query("INSERT INTO restaurants(id,owner_user_id,city_id,name,address,phone,latitude,longitude,description,status) VALUES($1,$2,'trial-city','test name','test addr','555111111',42,41,'test desc',$3)",['r'+n,'u'+n,status]);
 }
 await venue(1);
 await migration(filename);
 assert.equal(await scalar("SELECT count(*)::int n FROM restaurants WHERE id='r1' AND registration_started_at>now()-interval '1 minute'"),1,'existing venues get a new period');
 for(let n=2;n<=9;n++)await venue(n,n===8?'DRAFT':'ACTIVE');
 assert.equal(await scalar("SELECT count(*)::int n FROM restaurants WHERE id='r8' AND registration_started_at IS NULL"),1);
 await pg.exec("UPDATE restaurants SET status='ACTIVE' WHERE id='r8'");
 assert.equal(await scalar("SELECT count(*)::int n FROM restaurants WHERE id='r8' AND registration_started_at>now()-interval '1 minute'"),1);
 await pg.exec("UPDATE restaurants SET registration_started_at=now()-interval '8 days' WHERE id IN ('r2','r3','r4','r5','r6','r7','r9')");
 // r2 = no paid history; r3 = expired more than 7 days; r4 = grace after TOP15;
 // r5 = active TOP15; r6 = unresolved bank; r7 = blocked, must preserve evidence.
 await pg.exec("UPDATE restaurants SET status='BLOCKED' WHERE id='r7'");
 for(const n of [2,3,5,7,9])await pg.query("INSERT INTO masterboy_restaurant_top15.bank_accounts(restaurant_id,owner_user_id,iban) VALUES($1,$2,'GE71ZZ0000000000000001')",['r'+n,'u'+n]);
 async function order(n,state,end,slot,input={}) {
  const start=end?new Date(Date.parse(end)-30*86400000).toISOString():null;
  const id=randomUUID();
  await pg.query("INSERT INTO masterboy_restaurant_top15.orders(id,client_request_id,restaurant_id,city_id,slot,amount_minor,environment,terms_version,state,starts_at,ends_at,bank_id,gross_minor) VALUES($1,$2,$3,'trial-city',$4,3000,'live','test-terms',$5,$6,$7,$8,$9)",[id,randomUUID(),'r'+n,slot,state,start,end,input.bankId??'bank-'+n,end?3000:0]);
  return id;
 }
 const past=days=>new Date(Date.now()-days*86400000).toISOString();
 const expired=await order(3,'EXPIRED',past(8),1),grace=await order(4,'EXPIRED',past(4),2);
 await order(5,'ACTIVE',past(-12),3);
 await order(6,'PENDING',null,4);
 const refund=await order(9,'REFUNDED',past(-10),5);
 await pg.query("UPDATE masterboy_restaurant_top15.orders SET refunded_minor=3000,updated_at=now()-interval '8 days' WHERE id=$1",[refund]);
 await pg.exec("INSERT INTO restaurant_dishes(id,restaurant_id,name,price_tetri) VALUES('d2','r2','fixture',1500),('d3','r3','fixture',1500),('d5','r5','keep',1500); INSERT INTO user_sessions(token,user_id,expires_at) VALUES('fixture-session','u2',now()+interval '1 day')");
 const photo=randomUUID();
 await pg.query("INSERT INTO masterboy_photos.uploads(id,object_key,kind,owner_id,target_id,state,expires_at,purge_after,width,height,bytes) VALUES($1,$2,'restaurant-dish','u3','d3','ACTIVE',now()+interval '1 hour',now(),10,10,20)",[photo,'managed/'+photo+'.webp']);
 await pg.exec('SET ROLE anon');
 await assert.rejects(pg.query('SELECT * FROM public.expire_one_restaurant_registration()'),/permission denied/);
 await pg.exec('RESET ROLE');
 const writer=randomUUID();
 await pg.query('UPDATE masterboy_deploy.writer_control SET enforced=true,writer_token=$1',[writer]);
 await pg.exec('SET ROLE masterboy_app');
 await assert.rejects(pg.query('SELECT * FROM public.expire_one_restaurant_registration()'),/DEPLOYMENT_WRITER_RETIRED/);
 await pg.query("SELECT set_config('masterboy.writer_token',$1,false)",[writer]);
 // A caller cannot buy a new place after the 7-day deadline even before sweep.
 await assert.rejects(startRestaurantTop15(pool,{ownerId:'u2',restaurantId:'r2',requestKey:randomUUID(),expectedAmountMinor:3000,environment:'live',termsVersion:'test-terms'}),e=>e.code==='RESTAURANT_REGISTRATION_EXPIRED');
 const q=await quoteRestaurantTop15(pool,'u4','r4');
 assert.ok(Math.abs(Date.parse(q.registrationGraceEndsAt)-Date.parse(past(-3)))<5000,'7 days after previous term');
 const removed=[];
 for(let i=0;i<5;i++){const {rows}=await pg.query('SELECT * FROM public.expire_one_restaurant_registration()');if(!rows.length)break;removed.push(rows[0]);}
 assert.deepEqual(removed.map(x=>x.owner_id).sort(),['u2','u3','u9']);
 const admin=await listManagedRestaurants(pool,'staff-grace');
 assert.ok(!admin.restaurants.some(r=>r.id==='r2'||r.id==='r3'||r.id==='r9'));
 assert.equal(admin.statusCounts.active,5);
 await pg.exec('RESET ROLE');
 assert.equal(await scalar("SELECT count(*)::int n FROM users WHERE id='u2'"),0);
 assert.equal(await scalar("SELECT count(*)::int n FROM masterboy_restaurant_top15.bank_accounts WHERE restaurant_id IN ('r2','r3','r9')"),0,'IBAN deleted even if ledger anchors retained');
 assert.equal(await scalar("SELECT count(*)::int n FROM masterboy_restaurant_top15.bank_accounts WHERE restaurant_id IN ('r5','r7')"),2,'Active and blocked records preserved');
 assert.equal(await scalar("SELECT count(*)::int n FROM restaurants WHERE id='r2'"),0);
 assert.equal(await scalar("SELECT count(*)::int n FROM user_sessions WHERE token='fixture-session'"),0);
 assert.equal(await scalar("SELECT count(*)::int n FROM restaurant_dishes WHERE id IN ('d2','d3')"),0);
 assert.equal(await scalar("SELECT count(*)::int n FROM restaurant_dishes WHERE id='d5'"),1);
 assert.equal(await scalar("SELECT count(*)::int n FROM users WHERE id='u3' AND status='DELETED' AND password_hash='' AND cardinality(roles)=0 AND phone NOT LIKE '+995%'"),1);
 assert.equal(await scalar("SELECT count(*)::int n FROM restaurants WHERE id='r3' AND registration_removed_at IS NOT NULL AND address='' AND phone='' AND description='' AND latitude=0 AND longitude=0"),1);
 assert.equal(await scalar("SELECT count(*)::int n FROM masterboy_restaurant_top15.orders WHERE id=$1 AND gross_minor=3000",[expired]),1);
 assert.equal(await scalar("SELECT count(*)::int n FROM masterboy_restaurant_top15.orders WHERE id=$1 AND refunded_minor=3000",[refund]),1);
 assert.equal(await scalar("SELECT count(*)::int n FROM masterboy_photos.uploads WHERE id=$1 AND state='RETIRED'",[photo]),1);
 assert.equal(await scalar("SELECT count(*)::int n FROM restaurants WHERE id IN ('r1','r4','r5','r6','r7','r8')"),6);
 // Verify renewed placement protects the old grace deadline.
 await pg.exec("UPDATE restaurants SET registration_started_at=now()-interval '30 days' WHERE id='r4'");
 assert.equal(await scalar("SELECT count(*)::int n FROM masterboy_restaurant_top15.orders WHERE id=$1",[grace]),1);
 console.log('PASS isolated restaurant grace: 7 days from activation, active/expired TOP15, pending payment, account/session/menu deletion, anonymized financial anchors, photo retirement, staff filters and no deletion of blocked/active venues.');
}finally{await pg.close();}
