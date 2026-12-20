import {Router,type RequestHandler,type Response} from 'express';
import {EventDirectoryError,isEventCityKey,isEventKind} from './model.js';
import {listEventCampaigns,parseEventCampaignWrite,saveEventCampaign} from './campaigns.js';
import type {EventPool} from './repository.js';

export function createEventCampaignRouter({pool,enabled,requireSuperAdmin}:{pool:()=>EventPool;enabled:()=>boolean|Promise<boolean>;requireSuperAdmin:RequestHandler}){
 const r=Router();
 const failure=(res:Response,e:unknown)=>e instanceof EventDirectoryError?res.status(e.status).json({code:e.code}):res.status(503).json({code:'EVENT_CAMPAIGN_UNAVAILABLE'});
 r.use(async(req,res,next)=>{
  res.locals.runtimeSnapshotHandled=true;res.set('Cache-Control','no-store');
  try{if(!await enabled())return res.status(404).json({code:'EVENT_DIRECTORY_DISABLED'});}catch(e){return failure(res,e);}
  if(req.method==='PUT'&&req.get('Sec-Fetch-Site')==='cross-site')return res.sendStatus(403);
  if(req.method==='PUT'&&!req.is('application/json'))return res.sendStatus(415);
  return next();
 },requireSuperAdmin);
 r.get('/:kind',async(req,res)=>{
  const {kind}=req.params;if(!isEventKind(kind))return res.status(400).json({code:'EVENT_INVALID_CAMPAIGN'});
  try{return res.json({campaigns:await listEventCampaigns(pool(),kind)});}catch(e){return failure(res,e);}
 });
 r.put('/:kind/:cityId',async(req,res)=>{
  const {kind,cityId}=req.params;if(!isEventKind(kind)||!isEventCityKey(cityId))return res.status(400).json({code:'EVENT_INVALID_CAMPAIGN'});
  try{return res.json({campaign:await saveEventCampaign(pool(),kind,cityId,parseEventCampaignWrite(req.body))});}catch(e){return failure(res,e);}
 });
 return r;
}
