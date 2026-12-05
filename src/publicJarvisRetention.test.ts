import assert from 'node:assert/strict';
import {test} from 'node:test';
import {acceptPublicJarvisQuota,publicJarvisReplyDeadline,PUBLIC_JARVIS_MESSAGE_TTL_MS} from './publicJarvisRetention.js';

const quota=(remaining=4,server=0,reset=86400000)=>({limit:4,remaining,serverNow:new Date(server).toISOString(),resetAt:new Date(reset).toISOString()});
test('the daily quota uses server time, survives refresh, and never slides its expiry',()=>{
  const initial=acceptPublicJarvisQuota(null,quota(),100000000)!;
  assert.equal(initial.deadline,186400000);assert.equal(initial.remaining,4);
  const used=acceptPublicJarvisQuota(initial,quota(0,100),100000100)!;
  assert.equal(used.remaining,0);assert.equal(used.deadline,initial.deadline);
  assert.equal(acceptPublicJarvisQuota(used,quota(4,0),100000200),used,'out-of-order responses cannot replenish an exhausted budget');
  assert.equal(acceptPublicJarvisQuota(null,{...quota(),remaining:5}),null);
  assert.equal(acceptPublicJarvisQuota(null,{...quota(),limit:100}),null);
  assert.equal(acceptPublicJarvisQuota(null,quota(0,86400000)),null);
  const tomorrow=acceptPublicJarvisQuota(used,quota(4,86400000,172800000),186400000)!;
  assert.equal(tomorrow.remaining,4);assert.equal(tomorrow.deadline,272800000);
  assert.equal(acceptPublicJarvisQuota(tomorrow,quota(0,200),186400001),tomorrow,'a delayed old-day reply cannot replace the new daily window');
});
test('late answers cannot restore expired text or extend the original five-minute deadline',()=>{
  assert.equal(PUBLIC_JARVIS_MESSAGE_TTL_MS,300000);
  const sentDeadline=301000;
  assert.equal(publicJarvisReplyDeadline(sentDeadline,new Date(300000).toISOString(),new Date(1000).toISOString(),2000),sentDeadline);
  assert.equal(publicJarvisReplyDeadline(sentDeadline,new Date(500000).toISOString(),new Date(0).toISOString(),2000),sentDeadline);
  assert.equal(publicJarvisReplyDeadline(sentDeadline,new Date(300000).toISOString(),new Date(300000).toISOString(),400000),0);
  assert.equal(publicJarvisReplyDeadline(sentDeadline,'invalid',new Date(0).toISOString()),0);
});
