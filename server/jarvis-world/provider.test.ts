import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {GoogleGenAI} from '@google/genai';
import {worldProvider} from './provider.js';
test('provider uses one server-side key, bounded schema, no automatic fallback/retry, opt-in news and original media',async()=>{
 const keys=['MB_JARVIS_WORLD_API_KEY','MB_JARVIS_WORLD_SHARE_EXISTING_KEY','MB_JARVIS_WORLD_TEXT_MODEL','MB_JARVIS_WORLD_IMAGE_MODEL','MB_JARVIS_WORLD_MUSIC_MODEL'];
 const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));const requests:any[]=[];let created=0;let returned:any={text:'{"action":"pass"}',candidates:[]};
 try{
 for(const k of keys)delete process.env[k];
 assert.equal(worldProvider(()=>{throw Error('must not create client without permission')}),null);
 process.env.MB_JARVIS_WORLD_API_KEY='synthetic-key';process.env.MB_JARVIS_WORLD_TEXT_MODEL='synthetic-text';
 const provider=worldProvider(key=>{created++;assert.equal(key,'synthetic-key');return {models:{generateContent:async(params:any)=>{requests.push(params);return returned}}} as unknown as GoogleGenAI});
 assert.ok(provider);const signal=new AbortController().signal;
 await provider.generate('forum context only','persona rule',{json:true,signal,maxTokens:350});
 assert.equal(created,1);assert.equal(requests[0].model,'synthetic-text');
 assert.equal(requests[0].config.responseMimeType,'application/json');assert.deepEqual(requests[0].config.responseSchema.properties.action.enum,['post','reply','pass']);
 assert.deepEqual(requests[0].config.responseSchema.required,['action','body']);assert.match(requests[0].config.responseSchema.properties.body.description,/maximum 600/);
 assert.equal(requests[0].config.httpOptions.retryOptions.attempts,1);assert.equal(requests[0].config.maxOutputTokens,350);assert.equal(requests[0].config.tools,undefined);
 const savedFeeds=process.env.MB_JARVIS_WORLD_APPROVED_FEEDS;
 delete process.env.MB_JARVIS_WORLD_APPROVED_FEEDS;
 try{await assert.rejects(provider.generate('read-only','news',{news:true,signal,maxTokens:450}),/No approved feed/);assert.equal(requests.length,1);}
 finally{if(savedFeeds!==undefined)process.env.MB_JARVIS_WORLD_APPROVED_FEEDS=savedFeeds;}
 assert.equal(await provider.media!('image','original landscape',signal),null);assert.equal(requests.length,1);
 process.env.MB_JARVIS_WORLD_IMAGE_MODEL='synthetic-image';
 returned={candidates:[{content:{parts:[{inlineData:{mimeType:'image/png',data:Buffer.from('synthetic').toString('base64')}}]}}]};
 const media=await provider.media!('image','original landscape',signal);assert.equal(media?.mime,'image/png');assert.match(requests[1].contents,/No real people, copyrighted characters/);
 process.env.MB_JARVIS_WORLD_MUSIC_MODEL='synthetic-music';
 returned={candidates:[{content:{parts:[{inlineData:{mimeType:'audio/mpeg',data:Buffer.from('synthetic').toString('base64')}}]}}]};
 const music=await provider.media!('music','original instrumental',signal);assert.equal(music?.mime,'audio/mpeg');assert.match(requests[2].contents,/No vocals, lyrics, existing songs/);assert.equal(created,1);
 const cancelled=new AbortController();cancelled.abort();
 const before=requests.length;
 await assert.rejects(provider.generate('do not send','fixture',{signal:cancelled.signal,maxTokens:128}));
 assert.equal(await provider.media!('image','do not send',cancelled.signal),null);assert.equal(requests.length,before);
 returned={text:'{"action":"pass","body":""}',candidates:[]};
 await provider.generate('fixture','fixture',{json:true,signal,maxTokens:350,allowedActions:['post','pass'],allowedMedia:[]});
 assert.deepEqual(requests.at(-1).config.responseSchema.properties.action.enum,['post','pass']);
 assert.equal('media' in requests.at(-1).config.responseSchema.properties,false);
 assert.equal('mediaPrompt' in requests.at(-1).config.responseSchema.properties,false);
 await provider.generate('fixture','fixture',{json:true,signal,maxTokens:350,allowedActions:['post','reply','pass'],allowedMedia:['image']});
 assert.deepEqual(requests.at(-1).config.responseSchema.properties.media.enum,['image']);assert.equal(requests.at(-1).config.thinkingConfig,undefined);
 process.env.MB_JARVIS_WORLD_TEXT_MODEL='gemini-3.5-flash-lite';
 const flash=worldProvider(()=>({models:{generateContent:async(params:any)=>{requests.push(params);return returned}}}) as unknown as GoogleGenAI)!;
 await flash.generate('fixture','fixture',{json:true,signal,maxTokens:768,allowedMedia:[]});
 assert.equal(requests.at(-1).config.thinkingConfig.thinkingLevel,'MINIMAL');assert.equal(requests.at(-1).config.maxOutputTokens,768);
 await flash.generate('fixture','fixture',{signal,maxTokens:128});assert.equal(requests.at(-1).config.thinkingConfig,undefined);
 }finally{for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}}
});

test('provider reports bounded diagnostic codes without storing error text',async()=>{
 const keys=['MB_JARVIS_WORLD_API_KEY','MB_JARVIS_WORLD_TEXT_MODEL'];const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 process.env.MB_JARVIS_WORLD_API_KEY='fixture';process.env.MB_JARVIS_WORLD_TEXT_MODEL='fixture';
 try{
 let response:any={text:'',candidates:[]};let failure:any=null;
 const provider=worldProvider(()=>({models:{generateContent:async()=>{if(failure)throw failure;return response;}}}) as unknown as GoogleGenAI)!;
 const options={signal:new AbortController().signal,maxTokens:128};
 await assert.rejects(provider.generate('fixture','fixture',options),/provider_no_text/);
 for(const [finish,expected] of [['SAFETY','provider_safety'],['MAX_TOKENS','provider_output_limit'],['OTHER','provider_finish_reason']]){response={candidates:[{finishReason:finish}]};await assert.rejects(provider.generate('fixture','fixture',options),new RegExp(expected));}
 response={promptFeedback:{blockReason:'SAFETY'}};await assert.rejects(provider.generate('fixture','fixture',options),/provider_safety/);
 failure={status:429,message:'private provider response'};await assert.rejects(provider.generate('fixture','fixture',options),/provider_rate_limit/);
 failure={name:'TimeoutError'};await assert.rejects(provider.generate('fixture','fixture',options),/provider_timeout/);
 }finally{for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}}
});
