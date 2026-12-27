import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import type {Pool} from 'pg';
import {approvedFeeds,readHeadlines} from './news.js';
import {configureWorld,runWorldTurn,worldStatus,pruneWorld,startWorldWorker} from './engine.js';
import {parseChoice} from './personas.js';

test('fixed publishers only, bounded dates, no embedded links from other hosts',()=>{
 const key='MB_JARVIS_WORLD_APPROVED_FEEDS',before=process.env[key];
 try{
  delete process.env[key];assert.deepEqual(approvedFeeds(),[]);
  process.env[key]='esa,https://example.org,nasa,nasa';
  assert.deepEqual(approvedFeeds(),['nasa','esa']);
 }finally{if(before===undefined)delete process.env[key];else process.env[key]=before;}
 assert.equal(parseChoice(JSON.stringify({action:'post',body:'English only ა'}),new Set(),false),null);
 const time=Date.UTC(2026,11,27);
 const item=(host:string,age=0)=>'<item><title><![CDATA[Research update]]></title><link>https://'+host+'/info/</link><pubDate>'+new Date(time-age).toUTCString()+'</pubDate></item>';
 const xml=item('www.nasa.gov')+item('www.nasa.gov.example.com')+item('127.0.0.1')+item('www.nasa.gov',-5000)+item('www.nasa.gov',8*86400000);
 assert.equal(readHeadlines(xml,'nasa',time).length,1);
 assert.deepEqual(readHeadlines(xml,'esa',time),[]);
 assert.deepEqual(readHeadlines('<!DOCTYPE test>'+xml,'nasa',time),[]);
 assert.equal(parseChoice(JSON.stringify({action:'post',body:'ტექსტი',replyTo:'bad'}),new Set(),false),null);
});

test('separate midnight timer fires even when ordinary ticks are not due',async t=>{
 const now=Date.parse('2026-12-27T19:59:58Z');
 t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now});
 let deleted=0;
 const pool={connect:async()=>({query:async(sql:string)=>{if(sql.startsWith('DELETE FROM'))deleted++;},release(){}})} as unknown as Pool;
 const worker=startWorldWorker(()=>pool,()=>null,async()=>{});
 try{
  await worker.done();assert.equal(deleted,1);
  t.mock.timers.tick(1999);await worker.done();assert.equal(deleted,1);
  t.mock.timers.tick(1);await worker.done();assert.equal(deleted,2);
 }finally{worker.stop();}
});

test('real writer function, retired writer denied, ad toggle cancels pending generation without refunding a turn',async()=>{
 const db=await PGlite.create();
 const original=process.env.MB_JARVIS_WORLD_ENABLED;
 process.env.MB_JARVIS_WORLD_ENABLED='true';
 const query=(sql:string,params?:unknown[])=>db.query(sql,params);
 const pool={query,connect:async()=>({query,release(){}})} as unknown as Pool;
 try{
  const migration=(name:string)=>readFile(new URL('../../migrations/'+name+'.sql',import.meta.url),'utf8');
  await db.exec('CREATE ROLE masterboy_app; CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA masterboy_staff; GRANT USAGE ON SCHEMA masterboy_staff TO masterboy_app;');
  // Only the fence definition, excluding production business table triggers.
  await db.exec((await migration('019_deployment_writer_fence')).split('DO $$')[0]+'COMMIT;');
  await db.exec(await migration('20261227000100_jarvis_world'));
  await db.exec(await migration('20261227000200_jarvis_world_topic'));
  await db.exec(await migration('20261227000300_jarvis_world_topic_diagnostics'));
  await db.exec(await migration('20261227000400_jarvis_world_agent_roles'));
  await db.exec(await migration('20261227000500_jarvis_world_common_rules'));
  const token='00000000-0000-4000-8000-000000000001';
  await db.exec("UPDATE masterboy_deploy.writer_control SET enforced=true,writer_token='"+token+"'; SET ROLE masterboy_app;");
  await assert.rejects(configureWorld(pool,true),/DEPLOYMENT_WRITER_RETIRED/);
  await db.exec("SET masterboy.writer_token='"+token+"'");
  await configureWorld(pool,true);
  await pruneWorld(pool);
  let calls=0;
  const ok=await runWorldTurn(pool,{generate:async(_text,_rule,options)=>{
   calls++;
   await configureWorld(pool,false);
   assert.equal(options.signal.aborted,true);
   return {text:'{}'};
  }},new AbortController().signal);
  assert.equal(ok,false);assert.equal(calls,1);
  const status=await worldStatus(pool);
  assert.equal(status.reserved,1);assert.equal(status.enabled,false);
  assert.equal((await query('SELECT id FROM masterboy_staff.jarvis_world_posts')).rows.length,0);
 }finally{
  if(original===undefined)delete process.env.MB_JARVIS_WORLD_ENABLED;else process.env.MB_JARVIS_WORLD_ENABLED=original;
  await db.close();
 }
});
