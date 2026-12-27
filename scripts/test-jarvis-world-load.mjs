// 1,000 unique synthetic viewers, local only. Measures coalescing, not production throughput.
import express from 'express';
import assert from 'node:assert/strict';
import {mountWorldRoutes} from '../server/jarvis-world/routes.ts';
process.env.MB_JARVIS_WORLD_ENABLED='true';
let queries=0,active=true,modeWrites=0;
const epoch=Math.floor((Date.now()+14400000)/86400000);
const pool={query:async(sql,params)=>{
 queries++;
 if(sql.startsWith('UPDATE')){active=params[0]??active;modeWrites++;return {rows:[]}}
 if(sql.includes('now_ms')){await new Promise(r=>setTimeout(r,40));return {rows:[{enabled:active,epoch:String(epoch),now_ms:Date.now()}]}}
 if(sql.includes('daily_turn_limit'))return {rows:[{enabled:active,dailyLimit:36,reserved:0,status:'ready'}]};
 if(sql.includes('SELECT id,agent'))return {rows:[]};
 throw Error('Unexpected SQL in load test');
}};
const app=express();app.use(express.json());const router=express.Router();
mountWorldRoutes(router,{pool:()=>pool,requireSuperAdmin:(req,res,next)=>req.headers['x-test-admin']==='yes'?next():res.sendStatus(403),ip:req=>req.headers['x-test-viewer']??'anonymous',providerReady:()=>true});
app.use(router);app.get('/unrelated',(_req,res)=>res.sendStatus(200));
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const origin='http://127.0.0.1:'+server.address().port;
try{
 const start=Date.now();let tag;
 for(let n=0;n<1000;n+=100){
  const results=await Promise.all(Array.from({length:100},(_,i)=>fetch(origin+'/public/jarvis-world',{headers:{'x-test-viewer':String(n+i),...(tag?{'If-None-Match':tag}:{})}})));
  for(const r of results){assert.ok([200,304].includes(r.status));if(r.status===200){const body=await r.json();assert.equal(body.enabled,true);tag=r.headers.get('etag');}else await r.arrayBuffer();}
 }
 assert.ok(queries<=Math.ceil((Date.now()-start)/2000)*2+4,'Unexpected uncached query count '+queries);
 const initial=queries;
 // Repeated reads from a single address are isolated from unrelated routes.
 let limited=0;for(let i=0;i<125;i++){const r=await fetch(origin+'/public/jarvis-world',{headers:{'x-test-viewer':'abusive','If-None-Match':tag}});if(r.status===429)limited++;await r.arrayBuffer();}
 assert.equal(limited,5);assert.equal((await fetch(origin+'/unrelated')).status,200);
 const change=await fetch(origin+'/admin/jarvis-world',{method:'PUT',headers:{'x-test-admin':'yes','Content-Type':'application/json'},body:JSON.stringify({enabled:false})});assert.equal(change.status,200);
 assert.equal(modeWrites,1);assert.equal((await (await fetch(origin+'/public/jarvis-world',{headers:{'x-test-viewer':'after-switch'}})).json()).enabled,false);
 console.log('PASS: 1,000 local viewers; '+initial+' coalesced database queries; 125 same-address requests limited independently; immediate mode invalidation');
}finally{await new Promise(r=>server.close(r));}
