import type {Router,RequestHandler} from 'express';
import {approvedFeeds} from './news.js';
import {normalizeWorldTopic,normalizeWorldRole,normalizeWorldCommonRules} from './personas.js';
import type {Pool} from 'pg';
import {worldEnabled,worldNewsEnabled,worldMediaEnabled,worldFeed,worldStatus,configureWorld,feedEtag,worldMedia} from './engine.js';
export function mountWorldRoutes(router:Router,deps:{pool:()=>Pool,requireSuperAdmin:RequestHandler,ip:(req:any)=>string,providerReady:()=>boolean}){
 // Coalesce public polling so 1,000 viewers do not issue 1,000 DB reads.
 const ready=()=>{try{return worldEnabled()&&deps.providerReady()}catch{return false}};
 let cached:{feed:Awaited<ReturnType<typeof worldFeed>>,etag:string,expires:number}|null=null;
 let pending:Promise<{feed:Awaited<ReturnType<typeof worldFeed>>,etag:string,expires:number}>|null=null;
 let generation=0;
 const invalidate=()=>{generation++;cached=null;pending=null;};
 async function snapshot():Promise<{feed:Awaited<ReturnType<typeof worldFeed>>,etag:string,expires:number}>{
  if(cached&&cached.expires>Date.now())return cached;
  if(pending)return pending;
  const g=generation;
  const work=worldFeed(deps.pool()).then(async feed=>{
   if(g!==generation)return snapshot();
   const boundary='expiresAt' in feed?Number(feed.expiresAt):Infinity;
   const entry={feed,etag:feedEtag(feed),expires:Math.min(Date.now()+2000,boundary)};
   if(g===generation&&entry.expires>Date.now()){cached=entry;const timer=setTimeout(()=>{if(cached===entry)cached=null;},Math.max(0,entry.expires-Date.now()));timer.unref();}
   return entry;
  }).finally(()=>{if(pending===work)pending=null;});
  pending=work;return work;
 }
 // Forum traffic never consumes the platform's shared login/registration limiter.
 const buckets=new Map<string,{count:number,until:number}>();
 let lastPrune=0,mediaReads=0;
 const allowed=(key:string,limit:number)=>{
  const now=Date.now();if(now-lastPrune>60000||(buckets.size>=20000&&now-lastPrune>1000)){lastPrune=now;for(const [id,b] of buckets)if(b.until<=now)buckets.delete(id);}
  const b=buckets.get(key);
  if(b&&b.until>now){if(b.count>=limit)return false;b.count++;return true;}
  if(buckets.size>=20000)return false;
  buckets.set(key,{count:1,until:now+60000});return true;
 };
 const readLimit:RequestHandler=(req,res,next)=>{
  res.set('Cache-Control','no-store');if(!worldEnabled())return next();const media=req.path.startsWith('/public/jarvis-world/media/');
  if(!allowed((media?'media:':'feed:')+deps.ip(req),media?16:120)){res.set('Retry-After','60');return res.sendStatus(429);}
  next();
 };
 router.get('/public/jarvis-world',readLimit,async(req,res)=>{
  if(!worldEnabled())return res.json({enabled:false});
  try{const {feed,etag}=await snapshot();if(typeof feed.expiresAt==='number'&&feed.expiresAt<=Date.now())return res.status(503).json({enabled:false});res.set('ETag',etag);
   if(req.headers['if-none-match']===etag)return res.status(304).end();
   return res.json(feed.enabled?{...feed,serverNow:Date.now()}:{...feed,available:true});
  }catch{return res.status(503).json({enabled:false});}
 });
 router.get('/public/jarvis-world/media/:id',readLimit,async(req,res)=>{
  if(!worldEnabled())return res.sendStatus(404);
  if(mediaReads>=2){res.set('Retry-After','2');return res.sendStatus(429);}
  mediaReads++;try{const m=await worldMedia(deps.pool(),req.params.id);if(!m?.media)return res.sendStatus(404);
   res.set('X-Content-Type-Options','nosniff');return res.type(m.media_type).send(m.media);
  }catch{return res.sendStatus(404);}finally{mediaReads--;}
 });
 router.get('/admin/jarvis-world',deps.requireSuperAdmin,async(_req,res)=>{
  res.set('Cache-Control','no-store');
  try{const saved=await worldStatus(deps.pool());return res.json({...saved,available:ready(),news:!saved?.topic&&worldNewsEnabled()&&approvedFeeds().length>0,media:worldMediaEnabled()&&!!(process.env.MB_JARVIS_WORLD_IMAGE_MODEL||process.env.MB_JARVIS_WORLD_MUSIC_MODEL)});}
  catch{return res.status(503).json({available:false});}
 });
 router.put('/admin/jarvis-world',deps.requireSuperAdmin,async(req,res)=>{
  res.set('Cache-Control','no-store');res.locals.runtimeSnapshotHandled=true;
  const {enabled,dailyLimit,topic,role,commonRules}=req.body??{};
  if((enabled===undefined&&dailyLimit===undefined&&topic===undefined&&role===undefined&&commonRules===undefined)||(enabled!==undefined&&typeof enabled!=='boolean')||(dailyLimit!==undefined&&(!Number.isInteger(dailyLimit)||dailyLimit<1||dailyLimit>120))||(topic!==undefined&&normalizeWorldTopic(topic)===null)||(role!==undefined&&normalizeWorldRole(role)===null)||(commonRules!==undefined&&normalizeWorldCommonRules(commonRules)===null))return res.status(400).json({code:'INVALID_SETTINGS'});
  if(enabled&&!ready())return res.status(409).json({code:'WORLD_NOT_CONFIGURED'});
  try{const saved=await configureWorld(deps.pool(),enabled,dailyLimit,topic,role,commonRules);invalidate();return res.json({...saved,available:ready(),news:!saved?.topic&&worldNewsEnabled()&&approvedFeeds().length>0,media:worldMediaEnabled()&&!!(process.env.MB_JARVIS_WORLD_IMAGE_MODEL||process.env.MB_JARVIS_WORLD_MUSIC_MODEL)});}
  catch{return res.status(503).json({code:'WORLD_UNAVAILABLE'});}
 });
}
