import type {Router,RequestHandler,Request,Response} from 'express';
import {confirmPromotionSwitch,Top15OfferError} from './top15-offers.js';
import {simpleReferralState,toggleSimpleReferral} from './simple-referrals.js';
import {db} from './db.js';
import {storage} from './storage.js';
import type {User} from './types.js';
import {REFERRAL_TERMS,SIMPLE_REFERRAL_INVITER_LIMIT} from './referral-types.js';
import {quoteTop15} from './top15-pricing.js';
import {publicReferralAvailability,maintainSimpleReferralInviters,autoUseSimpleReferralRewards,incomingReferral,referralGroups,controlReferralGroup,topUpReferralBudget,compensateReferralWindow} from './referrals.js';
import {approveReferralIdentity,createReferralCampaign,joinReferralCampaign,listReferralCampaigns,ownReferralSummary,previewReferral,processReferralEvents,referralCampaignStatus,referralIdentityReady,referralIdentityReviews,referralSchema,ReferralError,useReferralReward} from './referrals.js';

export async function reconcileReferralCampaign(){
  if(!storage.getStatus().databaseConfigured)return;
  await storage.commitTop15Offer(sql=>processReferralEvents(sql));
  await storage.commitTop15Offer(autoUseSimpleReferralRewards,updates=>{for(const v of updates){const m=db.top15Memberships.get(v.membershipId);if(m)m.expiresAt=v.expiresAt;}});
  await storage.commitTop15Offer(maintainSimpleReferralInviters);
}
function failure(res:Response,error:unknown){
  if(error instanceof Top15OfferError)return res.status(error.status).json({code:error.code,conflicts:error.conflicts});
  if(error instanceof ReferralError)return res.status(error.status).json({code:error.code});
  return res.status(503).json({code:'REFERRAL_UNAVAILABLE'});
}
export function mountReferralRoutes(router:Router,deps:{
  requireSuperAdmin:RequestHandler;requireCraftsman:RequestHandler;checkConfigLock:RequestHandler;
  rateLimit:(key:string,limit:number,ms:number)=>boolean;clientIp:(req:Request)=>string;
  smsEnabled:()=>Promise<boolean>;
}){
  const mine=(req:Request)=>{
    const user=(req as Request&{user:User}).user;
    const c=[...db.craftsmen.values()].find(c=>c.userId===user.id&&!['DELETED','PURGED','BLOCKED'].includes(c.status));
    if(!c)throw new ReferralError('REFERRAL_ACCOUNT_UNAVAILABLE',403);
    return {user,c};
  };
  const limit=(req:Request,res:Response,operation:string,max=10)=>{
    const actor=(req as Request&{user?:User}).user?.id||deps.clientIp(req);
    if(deps.rateLimit('referral:'+operation+':'+actor,max,60_000))return true;
    res.status(429).json({code:'REFERRAL_RATE_LIMIT'});return false;
  };
  router.get('/public/referral-campaign',async(req,res)=>{
    if(!limit(req,res,'public',30))return;
    try{const cityId=typeof req.query.cityId==='string'?req.query.cityId:'',professionId=typeof req.query.professionId==='string'?req.query.professionId:'';
      const scope=cityId&&professionId?{cityId,professionId}:undefined;
      res.set('Cache-Control','no-store').json(await storage.readTop15OfferData(sql=>publicReferralAvailability(sql,scope),{active:false,freeTariff:false}));}
    catch(error){failure(res,error);}
  });
  router.get('/public/referrals/:code',async(req,res)=>{
    if(!limit(req,res,'preview',20))return;
    try{res.set('Cache-Control','no-store').json(await storage.readTop15OfferData(async sql=>{
      const value=await previewReferral(sql,req.params.code),lang=req.query.lang==='ru'?'ru':req.query.lang==='en'?'en':'ka';
      return {...value,eligibleCategories:value.eligibleCategories.map((s:{cityId:string;professionId:string;amountMinor:number})=>({...s,cityName:db.cities.find(c=>c.id===s.cityId)?.name[lang]||'',professionName:db.professions.find(p=>p.id===s.professionId)?.name[lang]||'',amountMinor:s.amountMinor}))};
    },null));}
    catch(error){failure(res,error);}
  });
  router.get('/craftsmen/me/referrals',deps.requireCraftsman,async(req,res)=>{
    if(!limit(req,res,'summary',30))return;
    try{const {user,c}=mine(req);res.set('Cache-Control','no-store').json(await storage.readTop15OfferData(sql=>ownReferralSummary(sql,user.id,c.id),{available:false,canJoin:false}));}
    catch(error){failure(res,error);}
  });
  router.get('/craftsmen/me/referrals/incoming',deps.requireCraftsman,async(req,res)=>{
    if(!limit(req,res,'incoming',30))return;
    try{
      const {user,c}=mine(req),cityId=typeof req.query.cityId==='string'?req.query.cityId:'',professionId=typeof req.query.professionId==='string'?req.query.professionId:'';
      if(cityId!==c.cityId||professionId!==c.professionId)return res.json(null);
      const price=await quoteTop15(cityId,professionId,user.id);
      res.set('Cache-Control','no-store').json(await storage.readTop15OfferData(sql=>incomingReferral(sql,c.id,price,cityId,professionId),null));
    }catch(error){failure(res,error);}
  });
  router.post('/craftsmen/me/referrals/join',deps.requireCraftsman,async(req,res)=>{
    res.locals.runtimeSnapshotHandled=true;if(!limit(req,res,'join',5))return;
    try{
      if(req.body?.termsVersion!==REFERRAL_TERMS&&req.body?.termsVersion!=='master-boy-referrals-simple-v1'||req.body?.accepted!==true)throw new ReferralError('REFERRAL_TERMS_REQUIRED',422);
      const {user,c}=mine(req);
      await storage.commitTop15Offer(sql=>joinReferralCampaign(sql,user.id,c.id,req.body.termsVersion));
      res.json(await storage.readTop15OfferData(sql=>ownReferralSummary(sql,user.id,c.id),{available:false,canJoin:false}));
    }catch(error){failure(res,error);}
  });
  router.post('/craftsmen/me/referrals/:id/use',deps.requireCraftsman,async(req,res)=>{
    res.locals.runtimeSnapshotHandled=true;if(!limit(req,res,'use',5))return;
    try{
      const {user,c}=mine(req);
      const result=await storage.commitTop15Offer(sql=>useReferralReward(sql,user.id,c.id,req.params.id),value=>{
        const member=db.top15Memberships.get(value.membershipId);if(member)member.expiresAt=value.expiresAt;
      });
      res.json(result);
    }catch(error){failure(res,error);}
  });
  router.get('/admin/top15/referrals',deps.requireSuperAdmin,async(req,res)=>{
    if(!limit(req,res,'admin',30))return;
    try{res.set('Cache-Control','no-store').json(await storage.readTop15OfferData(async sql=>({
      migrationReady:await referralSchema(sql),identityReady:referralIdentityReady(),smsEnabled:await deps.smsEnabled(),
      simple:await simpleReferralState(sql),campaigns:await listReferralCampaigns(sql),reviews:await referralIdentityReviews(sql),groups:await referralGroups(sql),
    }),{simple:{ready:false,enabled:false,version:0,participants:0,limit:SIMPLE_REFERRAL_INVITER_LIMIT,discountPercent:30,rewardDays:30},migrationReady:false,identityReady:false,smsEnabled:false,campaigns:[],reviews:[],groups:[]}));}
    catch(error){failure(res,error);}
  });
  router.post('/admin/top15/referrals/simple',deps.requireSuperAdmin,deps.checkConfigLock,async(req,res)=>{
    res.locals.runtimeSnapshotHandled=true;if(!limit(req,res,'simple-toggle',10))return;
    try{const user=(req as Request&{user:User}).user;res.json(await storage.commitTop15Offer(async sql=>{
      if(req.body?.enabled===true)await confirmPromotionSwitch(sql,user.id,{type:'referral'},req.body.confirmPause);
      return toggleSimpleReferral(sql,user.id,req.body?.enabled);
    }));}catch(e){failure(res,e);}
  });
  router.post('/admin/top15/referrals',deps.requireSuperAdmin,deps.checkConfigLock,async(req,res)=>{
    res.locals.runtimeSnapshotHandled=true;if(!limit(req,res,'create',5))return;
    try{const actor=(req as Request&{user:User}).user;const id=await storage.commitTop15Offer(sql=>createReferralCampaign(sql,actor.id,req.body));res.status(201).json({id});}
    catch(error){failure(res,error);}
  });
  router.patch('/admin/top15/referrals/:id/status',deps.requireSuperAdmin,deps.checkConfigLock,async(req,res)=>{
    res.locals.runtimeSnapshotHandled=true;if(!limit(req,res,'status',20))return;
    try{const actor=(req as Request&{user:User}).user,sms=await deps.smsEnabled();await storage.commitTop15Offer(sql=>referralCampaignStatus(sql,actor.id,req.params.id,req.body?.version,req.body?.status,sms));res.json({success:true});}
    catch(error){failure(res,error);}
  });
  router.post('/admin/top15/referrals/identity/:id',deps.requireSuperAdmin,async(req,res)=>{
    res.locals.runtimeSnapshotHandled=true;if(!limit(req,res,'identity',10))return;
    try{
      if(req.body?.confirmed!==true)throw new ReferralError('REFERRAL_REVIEW_NOTE_REQUIRED',422);
      const actor=(req as Request&{user:User}).user;
      await storage.commitTop15Offer(async sql=>{await approveReferralIdentity(sql,actor.id,req.params.id,req.body?.note);await processReferralEvents(sql);});res.json({success:true});
    }catch(error){failure(res,error);}
  });
  router.post('/admin/top15/referrals/groups/:id',deps.requireSuperAdmin,deps.checkConfigLock,async(req,res)=>{
    res.locals.runtimeSnapshotHandled=true;if(!limit(req,res,'group',10))return;
    try{
      if(typeof req.body?.freeze!=='boolean')throw new ReferralError('REFERRAL_CONFIG_INVALID',422);
      const actor=(req as Request&{user:User}).user;
      await storage.commitTop15Offer(sql=>controlReferralGroup(sql,actor.id,req.params.id,req.body.freeze,req.body.note));res.json({success:true});
    }catch(error){failure(res,error);}
  });
  router.patch('/admin/top15/referrals/:id/budget',deps.requireSuperAdmin,deps.checkConfigLock,async(req,res)=>{
    res.locals.runtimeSnapshotHandled=true;if(!limit(req,res,'budget',10))return;
    try{const actor=(req as Request&{user:User}).user;await storage.commitTop15Offer(sql=>topUpReferralBudget(sql,actor.id,req.params.id,req.body?.version,req.body?.budgetMinor));res.json({success:true});}
    catch(error){failure(res,error);}
  });
  router.post('/admin/top15/referrals/groups/:id/compensate',deps.requireSuperAdmin,deps.checkConfigLock,async(req,res)=>{
    res.locals.runtimeSnapshotHandled=true;if(!limit(req,res,'compensate',10))return;
    try{const actor=(req as Request&{user:User}).user;await storage.commitTop15Offer(sql=>compensateReferralWindow(sql,actor.id,req.params.id,req.body));res.json({success:true});}
    catch(error){failure(res,error);}
  });
}
