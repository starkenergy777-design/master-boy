import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type {User} from '../types.js';
import type {EventPool} from './repository.js';
import {createEventDirectoryRouter} from './http.js';
import {eventKindsForStaff,mayPublishEventOwnerListing} from './service-integration.js';

test('holiday rental partial schema or unreadable ownership cannot expose private records or grant staff access',async()=>{
 const unavailable={query:async()=>{throw new Error('ownership schema unreadable');}} as unknown as EventPool;
 const admin={id:'staff',roles:['ADMIN'],status:'ACTIVE'} as User;
 assert.deepEqual(await eventKindsForStaff(unavailable,admin),[]);
 assert.equal(await mayPublishEventOwnerListing(unavailable,'unavailable'),false);
 const calls:string[]=[];
 const ready={query:async(sql:string)=>{calls.push(sql);return {rows:[{ready:true}]};}} as unknown as EventPool;
 const app=express();app.use('/rentals',createEventDirectoryRouter({pool:()=>ready,enabled:()=>true,requireAdmin:(_req,_res,next)=>next(),ownerFilter:async()=>false}));
 const server=app.listen(0,'127.0.0.1');
 try{
  await new Promise<void>(resolve=>server.once('listening',resolve));const addr=server.address();assert.ok(addr&&typeof addr==='object');
  const root=`http://127.0.0.1:${addr.port}/rentals`;
  assert.deepEqual(await (await fetch(root+'/availability')).json(),{enabled:false});
  for(const path of ['/listings','/listings/10000000-0000-4000-8000-000000000001/logo','/listings/10000000-0000-4000-8000-000000000001/gallery/1/1','/admin/listings'])assert.equal((await fetch(root+path)).status,503,path);
  assert.equal(calls.length,10,'only readiness queries ran; no private or public listing query was executed');
 }finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});
