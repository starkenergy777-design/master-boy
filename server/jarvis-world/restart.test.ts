import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
import type {Pool} from 'pg';
import {configureWorld,worldFeed,worldStatus,pruneWorld,runWorldTurn, type WorldProvider} from './engine.js';
test('restart preserves ad/chat choice and daily budget, refuses expired content and expired lease',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'jarvis-world-restart-'));
 let db:PGlite|null=null;
 const pool=()=>({query:(sql:string,params?:any[])=>db!.query(sql,params),connect:async()=>({query:(sql:string,params?:any[])=>db!.query(sql,params),release(){}})}) as unknown as Pool;
 const enabled=process.env.MB_JARVIS_WORLD_ENABLED;process.env.MB_JARVIS_WORLD_ENABLED='true';
 try{
 db=await PGlite.create(folder);
 await db.exec(`CREATE ROLE masterboy_app;CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA masterboy_deploy;CREATE SCHEMA masterboy_staff;CREATE FUNCTION masterboy_deploy.require_current_writer() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;CREATE TABLE unrelated(id int);INSERT INTO unrelated VALUES(1);`);
 await db.exec(await readFile(new URL('../../migrations/20261227000100_jarvis_world.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../../migrations/20261227000200_jarvis_world_topic.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../../migrations/20261227000300_jarvis_world_topic_diagnostics.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../../migrations/20261227000400_jarvis_world_agent_roles.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../../migrations/20261227000500_jarvis_world_common_rules.sql',import.meta.url),'utf8'));
 await configureWorld(pool(),true,20,'მეცნიერება');await pruneWorld(pool());
 await db.query("UPDATE masterboy_staff.jarvis_world_state SET reserved=1,lease='11111111-2222-3333-4444-555555555555',lease_until=now()+interval '5 minutes'");
 const current=(await db.query<{epoch:number}>('SELECT epoch FROM masterboy_staff.jarvis_world_state')).rows[0].epoch;
 await db.query("INSERT INTO masterboy_staff.jarvis_world_posts(id,epoch,agent,body,starts_at,ends_at,typing_speed) VALUES(gen_random_uuid(),$1,0,'ძველი დიალოგი',now()-interval '2 minutes',now()-interval '1 minute',5)",[current]);
 await db.close();db=null;
 db=await PGlite.create(folder);assert.equal((await worldStatus(pool())).enabled,true);assert.equal((await worldStatus(pool())).reserved,1);assert.equal((await worldStatus(pool())).dailyLimit,20);
 let calls=0;const ai:WorldProvider={generate:async()=>{calls++;return {text:'{"action":"pass"}'}}};
 assert.equal(await runWorldTurn(pool(),ai,new AbortController().signal),false);assert.equal(calls,0);
 // Simulate power-off crossing midnight. Stale interaction disappears even before cleanup.
 await db.query('UPDATE masterboy_staff.jarvis_world_state SET epoch=epoch-1');
 await db.query('UPDATE masterboy_staff.jarvis_world_posts SET epoch=epoch-1');
 await db.close();db=null;db=await PGlite.create(folder);
 assert.equal((await worldFeed(pool()) as any).messages.length,0);
 await pruneWorld(pool());assert.equal((await db.query<{n:number}>('SELECT count(*)::int n FROM masterboy_staff.jarvis_world_posts')).rows[0].n,0);assert.equal((await worldStatus(pool())).reserved,0);assert.equal((await worldStatus(pool())).topic,'მეცნიერება');assert.equal((await worldStatus(pool())).enabled,true);
 assert.equal((await db.query<{n:number}>('SELECT count(*)::int n FROM unrelated')).rows[0].n,1);
 await configureWorld(pool(),false);await db.close();db=null;db=await PGlite.create(folder);
 assert.equal((await worldFeed(pool())).enabled,false);assert.equal((await worldStatus(pool())).dailyLimit,20);
 }finally{await db?.close();await rm(folder,{recursive:true,force:true});if(enabled===undefined)delete process.env.MB_JARVIS_WORLD_ENABLED;else process.env.MB_JARVIS_WORLD_ENABLED=enabled;}
});
