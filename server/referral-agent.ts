import {createHash,randomBytes,randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {createReferralCampaign,referralCampaignStatus,topUpReferralBudget,validateReferralCampaign,listReferralCampaigns,referralFundingGap,referralIdentityReady,ReferralError} from './referrals.js';
import {simpleReferralState,toggleSimpleReferral} from './simple-referrals.js';
import {referralAgentKnowledge} from './referral-agent-knowledge.js';
import type {ReferralCampaignInput} from './referral-types.js';
type Sql=Pick<Pool|PoolClient,'query'>;
type Action={kind:'SIMPLE_STATUS';enabled:boolean;version:number}|{kind:'CREATE';config:ReferralCampaignInput}|{kind:'UPDATE_DRAFT';id:string;version:number;config:ReferralCampaignInput}|{kind:'STATUS';id:string;version:number;status:'ACTIVE'|'PAUSED'}|{kind:'BUDGET';id:string;version:number;budgetMinor:number};
const error=(code:string,status=409):never=>{throw new ReferralError(code,status);};
const digest=(payload:unknown)=>createHash('sha256').update(JSON.stringify(payload)).digest('hex');
async function actor(sql:Sql,id:string){
 const u=(await sql.query("SELECT id,roles::text[] AS roles,status FROM public.users WHERE id=$1",[id])).rows[0];
 if(!u||u.status!=='ACTIVE'||!u.roles.some((r:string)=>r==='SUPER_ADMIN'||r==='ADMIN'))return error('REFERRAL_AGENT_FORBIDDEN',403);
 return u;
}
const superadmin=(u:any)=>u.roles.includes('SUPER_ADMIN');
async function roster(sql:Sql):Promise<string[]>{return (await sql.query("SELECT id FROM public.users WHERE status='ACTIVE' AND 'ADMIN'=ANY(roles) AND NOT ('SUPER_ADMIN'=ANY(roles)) ORDER BY id")).rows.map(r=>r.id);}
export async function referralAgentSchema(sql:Sql){return !!(await sql.query("SELECT to_regclass('public.referral_agent_proposals') AS name")).rows[0]?.name;}
export function normalizeReferralAction(input:any):Action{
 if(!input||typeof input!=='object'||Array.isArray(input))return error('REFERRAL_AGENT_INVALID',422);
 if(input.kind==='SIMPLE_STATUS'&&typeof input.enabled==='boolean'&&Number.isSafeInteger(input.version)&&input.version>=0)return {kind:'SIMPLE_STATUS',enabled:input.enabled,version:input.version};
 if(input.kind==='CREATE')return {kind:'CREATE',config:{...validateReferralCampaign(input.config),costsConfirmed:false}};
 if(typeof input.id!=='string'||!input.id||input.id.length>64||!Number.isSafeInteger(input.version)||input.version<1)return error('REFERRAL_AGENT_INVALID',422);
 if(input.kind==='UPDATE_DRAFT')return {kind:'UPDATE_DRAFT',id:input.id,version:input.version,config:{...validateReferralCampaign(input.config),costsConfirmed:false}};
 if(input.kind==='STATUS'&&['ACTIVE','PAUSED'].includes(input.status))return {kind:'STATUS',id:input.id,version:input.version,status:input.status};
 if(input.kind==='BUDGET'&&Number.isSafeInteger(input.budgetMinor)&&input.budgetMinor>0&&input.budgetMinor<=100000000)return {kind:'BUDGET',id:input.id,version:input.version,budgetMinor:input.budgetMinor};
 return error('REFERRAL_AGENT_INVALID',422);
}
export async function createReferralProposal(sql:Sql,actorId:string,input:unknown,shared:boolean){
 if(!await referralAgentSchema(sql))return error('REFERRAL_AGENT_MIGRATION_REQUIRED',503);
 await sql.query('LOCK TABLE public.users IN SHARE MODE');const u=await actor(sql,actorId),payload=normalizeReferralAction(input);
 const audience=superadmin(u)&&!shared?'PRIVATE':'SHARED';
 if(Number((await sql.query("SELECT count(*) AS n FROM public.referral_agent_proposals WHERE actor_id=$1 AND status='PENDING' AND expires_at>now()",[actorId])).rows[0].n)>=5)return error('REFERRAL_AGENT_PENDING_LIMIT',429);
 let expiry=Date.now()+24*3600000,cycle:string|null=null;
 if(audience==='SHARED'){
  const room=(await sql.query('SELECT cycle,reset_at FROM masterboy_staff.retention WHERE singleton=true FOR SHARE')).rows[0];
  if(!room||new Date(room.reset_at).getTime()<=Date.now())return error('REFERRAL_AGENT_CHAT_EXPIRED');
  cycle=String(room.cycle);expiry=Math.min(expiry,new Date(room.reset_at).getTime());
 }
 const existing=(await sql.query("SELECT code FROM public.referral_agent_proposals WHERE actor_id=$1 AND digest=$2 AND audience=$3 AND chat_cycle IS NOT DISTINCT FROM $4 AND status='PENDING' AND expires_at>now()",[actorId,digest(payload),audience,cycle])).rows[0];
 if(existing)return existing.code;
 const id=randomUUID(),code='JP-'+randomBytes(5).toString('hex').toUpperCase();
 await sql.query(`INSERT INTO public.referral_agent_proposals(id,code,actor_id,audience,payload,digest,electorate,expires_at,chat_cycle)
  VALUES($1,$2,$3,$4,$5::jsonb,$6,$7::jsonb,$8,$9)`,[id,code,actorId,audience,JSON.stringify(payload),digest(payload),JSON.stringify(await roster(sql)),new Date(expiry).toISOString(),cycle]);
 return code;
}
async function execute(sql:Sql,u:any,payload:Action,smsEnabled:boolean){
 if(payload.kind==='SIMPLE_STATUS')return toggleSimpleReferral(sql,u.id,payload.enabled,!superadmin(u));
 if(payload.kind==='CREATE')return {campaignId:await createReferralCampaign(sql,u.id,{...payload.config,costsConfirmed:true})};
 const current=(await sql.query('SELECT status,version FROM public.referral_campaigns WHERE id=$1 FOR UPDATE',[payload.id])).rows[0];
 if(!current||current.version!==payload.version)return error('REFERRAL_AGENT_STALE');
 if(payload.kind==='STATUS'){await referralCampaignStatus(sql,u.id,payload.id,payload.version,payload.status,smsEnabled);return {campaignId:payload.id};}
 if(payload.kind==='BUDGET'){await topUpReferralBudget(sql,u.id,payload.id,payload.version,payload.budgetMinor);return {campaignId:payload.id};}
 if(current.status!=='DRAFT'||(await sql.query('SELECT 1 FROM public.referral_groups WHERE campaign_id=$1 LIMIT 1',[payload.id])).rows.length)return error('REFERRAL_AGENT_STALE');
 // Validate the same catalog/pricing contract as normal draft creation, without changing any tariff.
 for(const s of payload.config.scopes)if(!(await sql.query("SELECT 1 FROM public.top15_prices p JOIN public.cities c ON c.id=p.city_id AND c.is_active=true JOIN public.professions f ON f.id=p.profession_id AND f.is_active=true WHERE p.city_id=$1 AND p.profession_id=$2 AND p.currency='GEL' AND p.amount_minor>0",[s.cityId,s.professionId])).rows.length)return error('REFERRAL_CATEGORY_INVALID',422);
 const c=payload.config;
 await sql.query(`UPDATE public.referral_campaigns SET starts_at=$2,ends_at=$3,budget_minor=$4,group_limit=$5,cost_bps=$6,fixed_cost_minor=$7,bonus_cost_minor=$8,risk_bps=$9,costs_confirmed=true,manual_review=$10,scopes=$11::jsonb,version=version+1 WHERE id=$1`,[payload.id,c.startsAt,c.endsAt,c.budgetMinor,c.groupLimit,c.costBps,c.fixedCostMinor,c.bonusCostMinor,c.riskBps,c.manualReview,JSON.stringify(c.scopes)]);
 return {campaignId:payload.id};
}
export async function voteReferralProposal(sql:Sql,actorId:string,id:string,decision:unknown,acknowledged:unknown,unlocked:()=>boolean,smsEnabled:boolean,sharedOnly=false){
 if(!['APPROVE','REJECT'].includes(decision as string)||decision==='APPROVE'&&acknowledged!==true)return error('REFERRAL_AGENT_ACK_REQUIRED',422);
 await sql.query("SELECT pg_advisory_xact_lock(hashtext('masterboy.top15.offer-control'))");
 // Keep the same lock order as the existing campaign status controls.
 await sql.query("SELECT pg_advisory_xact_lock(hashtext('masterboy.referrals.control'))");
 await sql.query("SELECT pg_advisory_xact_lock(hashtext('masterboy.referral-agent.votes'))");
 await sql.query('LOCK TABLE public.users IN SHARE MODE');const u=await actor(sql,actorId);
 const p=(await sql.query('SELECT * FROM public.referral_agent_proposals WHERE id=$1 FOR UPDATE',[id])).rows[0];
 if(!p||p.audience==='PRIVATE'&&(!superadmin(u)||p.actor_id!==actorId))return error('REFERRAL_AGENT_FORBIDDEN',403);
 if(sharedOnly&&p.audience!=='SHARED')return error('REFERRAL_AGENT_FORBIDDEN',403);
 if(p.status==='EXECUTED')return {status:p.status,result:p.result};
 if(p.status!=='PENDING')return error('REFERRAL_AGENT_STALE');
 if(new Date(p.expires_at).getTime()<=Date.now()){await sql.query("UPDATE public.referral_agent_proposals SET status='EXPIRED' WHERE id=$1",[id]);return {status:'EXPIRED'};}
 if(p.audience==='SHARED'){
  const room=(await sql.query('SELECT cycle,reset_at FROM masterboy_staff.retention WHERE singleton=true FOR SHARE')).rows[0];
  if(!room||String(room.cycle)!==p.chat_cycle||new Date(room.reset_at).getTime()<=Date.now())return error('REFERRAL_AGENT_CHAT_EXPIRED');
 }
 const members=await roster(sql);
 if(!superadmin(u)&&JSON.stringify(members)!==JSON.stringify(p.electorate)){await sql.query("UPDATE public.referral_agent_proposals SET status='STALE' WHERE id=$1",[id]);return {status:'STALE'};}
 if(!superadmin(u)&&(!members.length||!members.includes(actorId)||p.audience!=='SHARED'))return error('REFERRAL_AGENT_FORBIDDEN',403);
 if(digest(normalizeReferralAction(p.payload))!==p.digest)return error('REFERRAL_AGENT_INVALID',422);
 if(p.payload.kind==='SIMPLE_STATUS'){
  const current=await simpleReferralState(sql);if(current.version!==p.payload.version){await sql.query("UPDATE public.referral_agent_proposals SET status='STALE' WHERE id=$1",[id]);return {status:'STALE'};}
 }else if(p.payload.kind!=='CREATE'){
  const current=(await sql.query('SELECT version,status FROM public.referral_campaigns WHERE id=$1 FOR UPDATE',[p.payload.id])).rows[0];
  if(!current||current.version!==p.payload.version||p.payload.kind==='UPDATE_DRAFT'&&current.status!=='DRAFT'){
   await sql.query("UPDATE public.referral_agent_proposals SET status='STALE' WHERE id=$1",[id]);return {status:'STALE'};
  }
 }
 await sql.query(`INSERT INTO public.referral_agent_votes(proposal_id,user_id,decision,acknowledged) VALUES($1,$2,$3,$4)
  ON CONFLICT(proposal_id,user_id) DO UPDATE SET decision=EXCLUDED.decision,acknowledged=EXCLUDED.acknowledged,updated_at=now()`,[id,actorId,decision,acknowledged===true]);
 const count=Number((await sql.query("SELECT count(*) AS n FROM public.referral_agent_votes WHERE proposal_id=$1 AND decision=$2 AND acknowledged=true AND user_id=ANY($3::text[])",[id,'APPROVE',members])).rows[0].n);
 const rejected=Number((await sql.query("SELECT count(*) AS n FROM public.referral_agent_votes WHERE proposal_id=$1 AND decision='REJECT' AND user_id=ANY($2::text[])",[id,members])).rows[0].n);
 const threshold=Math.floor(members.length/2)+1;
 if(decision==='REJECT'&&(superadmin(u)||rejected>=threshold)){await sql.query("UPDATE public.referral_agent_proposals SET status='REJECTED' WHERE id=$1",[id]);return {status:'REJECTED'};}
 if(decision!=='APPROVE'||!superadmin(u)&&count<threshold)return {status:'PENDING',approved:count,required:threshold};
 if(!unlocked())return error('REFERRAL_CONFIG_LOCKED',423);
 const result=await execute(sql,u,p.payload,smsEnabled);
 await sql.query("UPDATE public.referral_agent_proposals SET status='EXECUTED',executed_at=now(),result=$2::jsonb WHERE id=$1",[id,JSON.stringify(result)]);
 await sql.query(`INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,metadata,created_at)
 VALUES($1,'USER',$2,'REFERRAL_AGENT_EXECUTED','REFERRAL',$3,$4::jsonb,now())`,[randomUUID(),actorId,id,JSON.stringify({digest:p.digest,action:p.payload,authority:superadmin(u)?'SUPER_ADMIN':'ADMIN_MAJORITY',approvals:count,required:threshold,result})]);
 return {status:'EXECUTED',result};
}
export async function listReferralProposals(sql:Sql,actorId:string,shared:boolean){
 if(!await referralAgentSchema(sql))return [];
 const u=await actor(sql,actorId),members=await roster(sql);
 const campaigns=await listReferralCampaigns(sql);
 const simple=await simpleReferralState(sql);
 const rows=(await sql.query(`SELECT p.id,p.code,p.actor_id,p.audience,p.payload,p.status,p.expires_at,p.electorate,
  (SELECT count(*) FROM public.referral_agent_votes v WHERE v.proposal_id=p.id AND v.decision='APPROVE' AND v.acknowledged=true AND v.user_id=ANY($2::text[])) AS approved,
  (SELECT decision FROM public.referral_agent_votes v WHERE v.proposal_id=p.id AND v.user_id=$1) AS my_vote
  FROM public.referral_agent_proposals p WHERE p.expires_at>now() AND ${shared?"p.audience='SHARED'":"(p.audience='SHARED' OR p.actor_id=$1)"} ORDER BY p.created_at DESC LIMIT 30`,[actorId,members])).rows;
 return rows.filter(p=>p.audience!=='PRIVATE'||superadmin(u)&&p.actor_id===actorId).map(({actor_id,electorate,...p})=>{
  const campaign=['CREATE','SIMPLE_STATUS'].includes(p.payload.kind)?null:campaigns.find(c=>c.id===p.payload.id);
  return {...p,campaign,approved:Number(p.approved),required:Math.floor(members.length/2)+1,totalAdministrators:members.length,rosterChanged:JSON.stringify(electorate)!==JSON.stringify(members),versionChanged:p.payload.kind==='SIMPLE_STATUS'?simple.version!==p.payload.version:p.payload.kind!=='CREATE'&&campaign?.version!==p.payload.version,canDirect:superadmin(u)};
 });
}
export async function referralConsultationContext(sql:Sql,actorId:string){
 const u=await actor(sql,actorId);
 const campaigns=await listReferralCampaigns(sql);
 const records=await Promise.all(campaigns.map(async(c,i)=>{
  const fundingGapMinor=await referralFundingGap(sql,c.id);
  return {...c,ref:'C'+(i+1),fundingGapMinor,availableForNewRewardsMinor:Math.max(0,c.budgetMinor-c.committedMinor-fundingGapMinor)};
 }));
 return {knowledge:referralAgentKnowledge,verifiedCaller:{role:superadmin(u)?'SUPER_ADMIN':'ADMIN'},identityProofConfigured:referralIdentityReady(),campaigns:records};
}
