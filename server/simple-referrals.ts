import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {ReferralError,referralIdentityReady,maintainSimpleReferralInviters,categoryPrices} from './referrals.js';
import {SIMPLE_REFERRAL_INVITER_LIMIT} from './referral-types.js';
import type {ReferralDiscount} from './types.js';
type Sql=Pick<Pool|PoolClient,'query'>;
export const SIMPLE_REFERRAL='SIMPLE_V1';
export async function simpleReferralReady(sql:Sql){return !!(await sql.query("SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='referral_campaigns' AND column_name='program'")).rows.length;}
export async function simpleReferralState(sql:Sql){
 if(!await simpleReferralReady(sql))return {ready:false,enabled:false,version:0,participants:0,limit:SIMPLE_REFERRAL_INVITER_LIMIT,discountPercent:30,rewardDays:30};
 const c=(await sql.query("SELECT status,version,group_limit,scopes FROM public.referral_campaigns WHERE program='SIMPLE_V1'")).rows[0];
 return {ready:true,enabled:c?.status==='ACTIVE',pausedByFreeTariff:c?.status==='ACTIVE'&&(await categoryPrices(sql,c.scopes)).length===0,version:c?.version??0,participants:(await simpleReferralInviters(sql)).length,limit:c?.group_limit??SIMPLE_REFERRAL_INVITER_LIMIT,discountPercent:30,rewardDays:30};
}
// Private superadmin metadata. Never added to public craftsman profiles.
export async function simpleReferralInviters(sql:Sql){
 if(!await simpleReferralReady(sql))return [];
 return (await sql.query(`SELECT g.craftsman_id AS "craftsmanId",m.id AS "membershipId",g.code,m.expires_at AS "expiresAt"
  FROM public.referral_groups g JOIN public.referral_campaigns c ON c.id=g.campaign_id AND c.program='SIMPLE_V1' AND c.status='ACTIVE' AND c.starts_at<=now() AND c.ends_at>now()
  JOIN public.craftsmen p ON p.id=g.craftsman_id AND p.status='ACTIVE' AND p.city_id=g.city_id AND p.profession_id=g.profession_id
  JOIN public.users u ON u.id=p.user_id AND u.status='ACTIVE'
  JOIN public.top15_prices price ON price.city_id=g.city_id AND price.profession_id=g.profession_id AND price.currency='GEL' AND price.amount_minor>0
  JOIN public.craftsman_listings l ON l.craftsman_id=p.id AND l.status='ACTIVE' AND l.expires_at>now()
  JOIN public.top15_memberships m ON m.id=g.invitation_membership_id AND m.craftsman_id=p.id AND m.city_id=g.city_id AND m.profession_id=g.profession_id AND m.status='ACTIVE' AND m.expires_at>now()
  WHERE g.invitation_active AND g.status IN ('RESERVED','AVAILABLE','USED') ORDER BY g.id`)).rows;
}
export async function toggleSimpleReferral(sql:Sql,actorId:string,enabled:unknown,verifiedMajority=false){
 if(typeof enabled!=='boolean')throw new ReferralError('REFERRAL_CONFIG_INVALID',422);
 if(!await simpleReferralReady(sql))throw new ReferralError('REFERRAL_UNAVAILABLE',503);
 await sql.query("SELECT pg_advisory_xact_lock(hashtext('masterboy.top15.offer-control'))");
 await sql.query("SELECT pg_advisory_xact_lock(hashtext('masterboy.referrals.control'))");
 const actor=(await sql.query("SELECT 1 FROM public.users WHERE id=$1 AND status='ACTIVE' AND ('SUPER_ADMIN'=ANY(roles) OR $2::boolean AND 'ADMIN'=ANY(roles))",[actorId,verifiedMajority])).rows[0];
 if(!actor)throw new ReferralError('FORBIDDEN',403);
 let c=(await sql.query("SELECT id,status FROM public.referral_campaigns WHERE program='SIMPLE_V1' FOR UPDATE")).rows[0];
 if(enabled){
  await sql.query("UPDATE public.top15_offers SET status='PAUSED',version=version+1,updated_by=$1,updated_at=now() WHERE status='ACTIVE' AND amount_minor=0",[actorId]);
  if(!referralIdentityReady())throw new ReferralError('REFERRAL_SAFETY_REQUIRED',422);
  if((await sql.query("SELECT 1 FROM public.referral_campaigns WHERE status='ACTIVE' AND program<>'SIMPLE_V1'")).rows.length)throw new ReferralError('REFERRAL_ALREADY_ACTIVE');
  if(!c){
   const scopes=(await sql.query("SELECT p.city_id AS \"cityId\",p.profession_id AS \"professionId\" FROM public.top15_prices p JOIN public.cities c ON c.id=p.city_id AND c.is_active JOIN public.professions f ON f.id=p.profession_id AND f.is_active WHERE p.currency='GEL' AND p.amount_minor>0")).rows;
   if(!scopes.length)throw new ReferralError('REFERRAL_CATEGORY_INVALID',422);
   const id=randomUUID();
   await sql.query(`INSERT INTO public.referral_campaigns(id,status,terms_version,starts_at,ends_at,budget_minor,group_limit,cost_bps,fixed_cost_minor,bonus_cost_minor,risk_bps,costs_confirmed,manual_review,scopes,created_by,program,discount_bps)
    VALUES($1,'ACTIVE','master-boy-referrals-simple-v1',now(),now()+interval '100 years',2147483647,$4,0,0,0,0,false,true,$2::jsonb,$3,'SIMPLE_V1',3000)`,[id,JSON.stringify(scopes),actorId,SIMPLE_REFERRAL_INVITER_LIMIT]);
   c={id,status:'ACTIVE'};
  }else await sql.query("UPDATE public.referral_campaigns SET status='ACTIVE',version=version+1 WHERE id=$1 AND status<>'ACTIVE'",[c.id]);
 }else if(c)await sql.query("UPDATE public.referral_campaigns SET status='PAUSED',version=version+1 WHERE id=$1 AND status<>'PAUSED'",[c.id]);
 if(c)await sql.query("INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,metadata,created_at) VALUES($1,'USER',$2,'REFERRAL_SIMPLE_TOGGLE','REFERRAL',$3,$4::jsonb,now())",[randomUUID(),actorId,c.id,JSON.stringify({enabled})]);
 if(enabled)await maintainSimpleReferralInviters(sql);
 return simpleReferralState(sql);
}
// Derived exclusively from the immutable registration binding and CURRENT tariff.
// Pause closes new attribution; previously accepted bindings keep their promise.
export async function simpleReferralDiscount(sql:Sql,craftsmanId:string,cityId:string,professionId:string,baseAmountMinor:number):Promise<ReferralDiscount|null>{
 if(!await simpleReferralReady(sql))return null;
 const b=(await sql.query(`SELECT b.id,b.group_id,g.campaign_id FROM public.referral_bindings b JOIN public.referral_groups g ON g.id=b.group_id JOIN public.referral_campaigns c ON c.id=g.campaign_id
  WHERE b.craftsman_id=$1 AND b.city_id=$2 AND b.profession_id=$3 AND b.status='REGISTERED' AND b.deadline>now() AND c.program='SIMPLE_V1'
  AND NOT EXISTS(SELECT 1 FROM public.payment_intents p JOIN public.top15_memberships m ON m.payment_id=p.id WHERE p.craftsman_id=b.craftsman_id AND p.status='SUCCEEDED' AND p.product_type='TOP15' AND p.amount_minor>0 AND m.city_id=b.city_id AND m.profession_id=b.profession_id)`,[craftsmanId,cityId,professionId])).rows[0];
 if(!b||baseAmountMinor<=0)return null;
 return {bindingId:b.id,campaignId:b.campaign_id,baseAmountMinor,amountMinor:Math.max(1,Math.ceil(baseAmountMinor*70/100)),percent:30};
}
export const sameReferralDiscount=(a:ReferralDiscount|null|undefined,b:ReferralDiscount|null|undefined)=>!a&&!b||!!a&&!!b&&a.bindingId===b.bindingId&&a.campaignId===b.campaignId&&a.baseAmountMinor===b.baseAmountMinor&&a.amountMinor===b.amountMinor&&a.percent===b.percent;
