import {createHmac, randomBytes, randomUUID} from 'node:crypto';
import type {Pool, PoolClient} from 'pg';
import {lockTop15Category} from './top15-offers.js';
import {REFERRAL_DAY as DAY, REFERRAL_TERMS, type ReferralCampaign, type ReferralCampaignInput, type ReferralRegistration, type ReferralScope, type ReferralSummary} from './referral-types.js';
import type {Craftsman, User} from './types.js';

type Sql=Pick<Pool|PoolClient,'query'>;
export class ReferralError extends Error {
  constructor(public code:string, public status=409){super(code);}
}
const fail=(code:string,status=409):never=>{throw new ReferralError(code,status);};
const stamp=(value:unknown)=>new Date(value as string).toISOString();
export async function referralSchema(sql:Sql){return !!(await sql.query("SELECT to_regclass('public.referral_campaigns') AS table_name")).rows[0]?.table_name;}
const key=()=>process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY||process.env.REGISTRATION_SMS_ENCRYPTION_KEY;
export const referralIdentityReady=()=>!!key();
function identity(phone:string){
  if(!key())return fail('REFERRAL_IDENTITY_UNAVAILABLE',503);
  return createHmac('sha256',key()!).update('master-boy-referral-v2\0'+phone.replace(/\D/g,'')).digest('hex');
}
export function referralCode(value:unknown){
  if(value===undefined||value===null||value==='')return '';
  if(typeof value!=='string'||!/^[A-Z2-9]{8}$/.test(value.trim().toUpperCase()))return fail('REFERRAL_CODE_INVALID',422);
  return value.trim().toUpperCase();
}
export function contribution(amount:number, config:{costBps:number;fixedCostMinor:number}, refunded=0){
  return amount-refunded-Math.ceil(amount*config.costBps/10000)-config.fixedCostMinor;
}
export function rewardReserve(price:number,config:{bonusCostMinor:number;riskBps:number}){
  return price+config.bonusCostMinor+Math.ceil(price*config.riskBps/10000);
}
export function validateReferralCampaign(value:any):ReferralCampaignInput{
  const ints=['budgetMinor','groupLimit','costBps','fixedCostMinor','bonusCostMinor','riskBps'];
  if(!value||!ints.every(k=>Number.isSafeInteger(value[k])&&value[k]>=0&&value[k]<=100_000_000)||value.budgetMinor<1||value.groupLimit<1||value.groupLimit>20||value.costBps>9000||value.riskBps>10000||typeof value.costsConfirmed!=='boolean'||typeof value.manualReview!=='boolean')return fail('REFERRAL_CONFIG_INVALID',422);
  const start=Date.parse(value.startsAt),end=Date.parse(value.endsAt);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>30*DAY||!Array.isArray(value.scopes)||!value.scopes.length||value.scopes.length>250)return fail('REFERRAL_CONFIG_INVALID',422);
  const scopes:ReferralScope[]=value.scopes.map((s:any)=>{
    if(!s||typeof s.cityId!=='string'||typeof s.professionId!=='string'||!s.cityId||!s.professionId||s.cityId.length>64||s.professionId.length>64)return fail('REFERRAL_CONFIG_INVALID',422);
    return {cityId:s.cityId,professionId:s.professionId};
  });
  if(new Set(scopes.map(s=>s.cityId+'\0'+s.professionId)).size!==scopes.length)return fail('REFERRAL_CONFIG_INVALID',422);
  return {startsAt:stamp(start),endsAt:stamp(end),budgetMinor:value.budgetMinor,groupLimit:value.groupLimit,costBps:value.costBps,fixedCostMinor:value.fixedCostMinor,bonusCostMinor:value.bonusCostMinor,riskBps:value.riskBps,costsConfirmed:value.costsConfirmed,manualReview:value.manualReview,scopes};
}
function campaign(r:any):ReferralCampaign{
  return {program:r.program,discountBps:r.discount_bps,id:r.id,status:r.status,version:r.version,startsAt:stamp(r.starts_at),endsAt:stamp(r.ends_at),budgetMinor:r.budget_minor,committedMinor:r.committed_minor,groupLimit:r.group_limit,costBps:r.cost_bps,fixedCostMinor:r.fixed_cost_minor,bonusCostMinor:r.bonus_cost_minor,riskBps:r.risk_bps,costsConfirmed:r.costs_confirmed,manualReview:r.manual_review,scopes:r.scopes,termsVersion:r.terms_version,groups:Number(r.groups||0),rewards:Number(r.rewards||0),used:Number(r.used||0),contributionMinor:Number(r.contribution||0),refundedMinor:Number(r.refunded||0)};
}
async function audit(sql:Sql,actor:string,action:string,id:string,metadata:unknown={}){
  await sql.query(`INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,metadata,created_at) VALUES($1,'USER',$2,$3,'REFERRAL',$4,$5::jsonb,now())`,[randomUUID(),actor,action,id,JSON.stringify(metadata)]);
}
export async function referralFundingGap(sql:Sql,campaignId:string){
  const rows=(await sql.query(`SELECT g.reserve_minor,g.base_minor,g.snapshot,p.amount_minor FROM public.referral_groups g LEFT JOIN public.top15_prices p ON p.city_id=g.city_id AND p.profession_id=g.profession_id
    WHERE g.campaign_id=$1 AND g.status IN ('RESERVED','AVAILABLE','FROZEN')`,[campaignId])).rows;
  return rows.reduce((sum:number,g:any)=>sum+Math.max(0,rewardReserve(g.amount_minor??g.base_minor,g.snapshot)-g.reserve_minor),0);
}
export async function listReferralCampaigns(sql:Sql):Promise<ReferralCampaign[]>{
  if(!await referralSchema(sql))return [];
  const rows=await sql.query(`SELECT c.*,(SELECT count(*) FROM public.referral_groups g WHERE g.campaign_id=c.id) AS groups,
    (SELECT count(*) FROM public.referral_groups g WHERE g.campaign_id=c.id AND g.earned_at IS NOT NULL) AS rewards,
    (SELECT count(*) FROM public.referral_groups g WHERE g.campaign_id=c.id AND g.status='USED') AS used,
    (SELECT COALESCE(sum(v.net_minor),0) FROM public.referral_conversions v JOIN public.referral_bindings b ON b.id=v.binding_id JOIN public.referral_groups g ON g.id=b.group_id WHERE g.campaign_id=c.id) AS contribution,
    (SELECT COALESCE(sum(v.refunded_minor),0) FROM public.referral_conversions v JOIN public.referral_bindings b ON b.id=v.binding_id JOIN public.referral_groups g ON g.id=b.group_id WHERE g.campaign_id=c.id) AS refunded FROM public.referral_campaigns c ORDER BY c.created_at DESC LIMIT 30`);
  return rows.rows.map(campaign);
}
export async function categoryPrices(sql:Sql,scopes:ReferralScope[]){
  const prices=await sql.query(`SELECT p.city_id,p.profession_id,p.amount_minor FROM public.top15_prices p
    JOIN public.cities c ON c.id=p.city_id AND c.is_active=true JOIN public.professions f ON f.id=p.profession_id AND f.is_active=true
    WHERE p.currency='GEL' AND p.amount_minor>0 AND EXISTS(SELECT 1 FROM jsonb_to_recordset($1::jsonb) s("cityId" text,"professionId" text) WHERE s."cityId"=p.city_id AND s."professionId"=p.profession_id)`,[JSON.stringify(scopes)]);
  return prices.rows;
}
// A zero ordinary tariff suspends new referral attribution without changing
// the campaign flag, existing groups, accepted bindings or earned rewards.
export async function isFreeReferralTariff(sql:Sql,cityId:string,professionId:string){
  return (await sql.query("SELECT 1 FROM public.top15_prices WHERE city_id=$1 AND profession_id=$2 AND currency='GEL' AND amount_minor=0",[cityId,professionId])).rows.length>0;
}
export async function publicReferralAvailability(sql:Sql,scope?:ReferralScope){
  const freeTariff=!!scope&&await isFreeReferralTariff(sql,scope.cityId,scope.professionId);
  if(freeTariff||!await referralSchema(sql))return {active:false,freeTariff};
  const c=(await sql.query("SELECT scopes FROM public.referral_campaigns WHERE status='ACTIVE' AND starts_at<=now() AND ends_at>now() LIMIT 1")).rows[0];
  const scopes:ReferralScope[]=c?.scopes??[];
  const applicable=scope?scopes.filter(s=>s.cityId===scope.cityId&&s.professionId===scope.professionId):scopes;
  return {active:applicable.length>0&&(await categoryPrices(sql,applicable)).length>0,freeTariff};
}
export async function createReferralCampaign(sql:Sql,actor:string,input:unknown){
  const c=validateReferralCampaign(input);
  if((await categoryPrices(sql,c.scopes)).length!==c.scopes.length)return fail('REFERRAL_CATEGORY_INVALID',422);
  const id=randomUUID();
  await sql.query(`INSERT INTO public.referral_campaigns(id,terms_version,starts_at,ends_at,budget_minor,group_limit,cost_bps,fixed_cost_minor,bonus_cost_minor,risk_bps,costs_confirmed,manual_review,scopes,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14)`,[id,REFERRAL_TERMS,c.startsAt,c.endsAt,c.budgetMinor,c.groupLimit,c.costBps,c.fixedCostMinor,c.bonusCostMinor,c.riskBps,c.costsConfirmed,c.manualReview,JSON.stringify(c.scopes),actor]);
  await audit(sql,actor,'REFERRAL_CAMPAIGN_CREATED',id,c);return id;
}
export async function referralCampaignStatus(sql:Sql,actor:string,id:string,version:unknown,status:unknown,smsEnabled:boolean){
  if(!Number.isSafeInteger(version)||!['ACTIVE','PAUSED'].includes(status as string))return fail('REFERRAL_CONFIG_INVALID',422);
  await sql.query("SELECT pg_advisory_xact_lock(hashtext('masterboy.referrals.control'))");
  const row=(await sql.query('SELECT * FROM public.referral_campaigns WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!row||row.version!==version)return fail('REFERRAL_CHANGED');
  if(status==='ACTIVE'){
    if(!row.costs_confirmed||!referralIdentityReady()||(!smsEnabled&&!row.manual_review))return fail('REFERRAL_SAFETY_REQUIRED',422);
    if(new Date(row.ends_at).getTime()<=Date.now())return fail('REFERRAL_ENDED');
    if((await sql.query("SELECT id FROM public.referral_campaigns WHERE status='ACTIVE' AND id<>$1",[id])).rows.length)return fail('REFERRAL_ALREADY_ACTIVE');
    if((await categoryPrices(sql,row.scopes)).length!==row.scopes.length)return fail('REFERRAL_CATEGORY_INVALID',422);
    if(row.committed_minor+await referralFundingGap(sql,id)>row.budget_minor)return fail('REFERRAL_BUDGET_FULL');
  }
  await sql.query('UPDATE public.referral_campaigns SET status=$2,version=version+1 WHERE id=$1',[id,status]);
  await audit(sql,actor,'REFERRAL_CAMPAIGN_STATUS',id,{status});
}
async function eligibleInviter(sql:Sql,craftsmanId:string,membershipId?:string){
  return (await sql.query(`SELECT c.*,u.status AS user_status,l.expires_at AS listing_expires_at,
    (SELECT max(m.expires_at) FROM public.top15_memberships m WHERE m.craftsman_id=c.id AND m.city_id=c.city_id AND m.profession_id=c.profession_id AND m.status='ACTIVE' AND ($2::text IS NULL OR m.id=$2)) AS top15_expires_at
    FROM public.craftsmen c JOIN public.users u ON u.id=c.user_id
    JOIN public.craftsman_listings l ON l.craftsman_id=c.id AND l.status='ACTIVE' AND l.expires_at>now()
    WHERE c.id=$1 AND c.status='ACTIVE' AND u.status='ACTIVE' AND EXISTS(SELECT 1 FROM public.top15_memberships m WHERE m.craftsman_id=c.id AND m.city_id=c.city_id AND m.profession_id=c.profession_id AND m.status='ACTIVE' AND m.expires_at>now() AND ($2::text IS NULL OR m.id=$2))`,[craftsmanId,membershipId||null])).rows[0];
}
const invitationOpen=(g:any)=>g.snapshot.program==='SIMPLE_V1'?g.invitation_active&&['RESERVED','AVAILABLE','USED'].includes(g.status):g.status==='RESERVED';
const codeAlphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomCode(){return Array.from(randomBytes(8),byte=>codeAlphabet[byte%codeAlphabet.length]).join('');}
export async function joinReferralCampaign(sql:Sql,userId:string,craftsmanId:string,acceptedTerms?:string,selectedMembershipId?:string){
  if(!referralIdentityReady())return fail('REFERRAL_IDENTITY_UNAVAILABLE',503);
  const row=(await sql.query("SELECT * FROM public.referral_campaigns WHERE status='ACTIVE' AND starts_at<=now() AND ends_at>now() FOR UPDATE")).rows[0];
  if(!row)return fail('REFERRAL_NOT_ACTIVE');
  if(acceptedTerms&&acceptedTerms!==row.terms_version)return fail('REFERRAL_TERMS_REQUIRED',422);
  const found=(await sql.query('SELECT * FROM public.referral_groups WHERE campaign_id=$1 AND user_id=$2',[row.id,userId])).rows[0];
  if(found){
    if(await isFreeReferralTariff(sql,found.city_id,found.profession_id))return fail('REFERRAL_FREE_TARIFF');
    if(row.program==='SIMPLE_V1'){
      if(selectedMembershipId)await sql.query('UPDATE public.referral_groups SET invitation_active=true,invitation_membership_id=$2 WHERE id=$1',[found.id,selectedMembershipId]);
      else if(!invitationOpen(found)||!await eligibleInviter(sql,craftsmanId,found.invitation_membership_id))return fail('REFERRAL_TOP15_REQUIRED');
    }
    return found.id;
  }
  if(row.program==='SIMPLE_V1'&&!selectedMembershipId)return fail('REFERRAL_TOP15_REQUIRED');
  const owner=await eligibleInviter(sql,craftsmanId);
  if(!owner||owner.user_id!==userId)return fail('REFERRAL_TOP15_REQUIRED');
  const c=campaign(row),prices=await categoryPrices(sql,c.scopes);
  const own=prices.find(p=>p.city_id===owner.city_id&&p.profession_id===owner.profession_id);
  if(!own)return fail('REFERRAL_CATEGORY_INVALID');
  const reserve=rewardReserve(own.amount_minor,c),minimum=c.program==='SIMPLE_V1'?1:Math.ceil(2*reserve/3);
  const simple=c.program==='SIMPLE_V1';
  const eligible=prices.filter(p=>simple||contribution(p.amount_minor,c)>=minimum).map(p=>({cityId:p.city_id,professionId:p.profession_id}));
  if(!eligible.length)return fail('REFERRAL_MARGIN_TOO_LOW');
  const count=Number((await sql.query('SELECT count(*) AS total FROM public.referral_groups WHERE campaign_id=$1'+(simple?' AND invitation_active':''),[c.id])).rows[0].total);
  if(count>=c.groupLimit||c.committedMinor+reserve+await referralFundingGap(sql,c.id)>c.budgetMinor)return fail('REFERRAL_BUDGET_FULL');
  await sql.query('UPDATE public.referral_campaigns SET committed_minor=committed_minor+$2 WHERE id=$1',[c.id,reserve]);
  const id=randomUUID();let code='';
  for(let n=0;n<12;n++){code=randomCode();if(!(await sql.query('SELECT 1 FROM public.referral_groups WHERE code=$1',[code])).rows.length)break;code='';}
  if(!code)return fail('REFERRAL_CODE_UNAVAILABLE',503);
  await sql.query(`INSERT INTO public.referral_groups(id,campaign_id,user_id,craftsman_id,code,city_id,profession_id,base_minor,reserve_minor,minimum_net_minor,eligible_categories,snapshot)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb)`,[id,c.id,userId,craftsmanId,code,owner.city_id,owner.profession_id,own.amount_minor,reserve,minimum,JSON.stringify(eligible),JSON.stringify(c)]);
  if(simple)await sql.query('UPDATE public.referral_groups SET invitation_active=true,invitation_membership_id=$2 WHERE id=$1',[id,selectedMembershipId]);
  await audit(sql,userId,'REFERRAL_JOINED',id,{reserveMinor:reserve});return id;
}
// Runs within the existing fenced transaction and minute reconciliation worker.
// Historical groups/bindings are retained; only the right to create NEW invitations rotates.
export async function maintainSimpleReferralInviters(sql:Sql){
  if(!(await sql.query("SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='referral_groups' AND column_name='invitation_active'")).rows.length)return;
  await sql.query("SELECT pg_advisory_xact_lock(hashtext('masterboy.referrals.control'))");
  const c=(await sql.query("SELECT * FROM public.referral_campaigns WHERE program='SIMPLE_V1' AND status='ACTIVE' AND starts_at<=now() AND ends_at>now() FOR UPDATE")).rows[0];
  if(!c)return;
  const released=(await sql.query(`UPDATE public.referral_groups g SET invitation_active=false WHERE g.campaign_id=$1 AND g.invitation_active AND (
    g.status NOT IN ('RESERVED','AVAILABLE','USED') OR NOT EXISTS(
      SELECT 1 FROM public.craftsmen p JOIN public.users u ON u.id=p.user_id AND u.status='ACTIVE'
      JOIN public.craftsman_listings l ON l.craftsman_id=p.id AND l.status='ACTIVE' AND l.expires_at>now()
      JOIN public.top15_memberships m ON m.id=g.invitation_membership_id AND m.craftsman_id=p.id AND m.city_id=g.city_id AND m.profession_id=g.profession_id AND m.status='ACTIVE' AND m.expires_at>now()
      WHERE p.id=g.craftsman_id AND p.status='ACTIVE' AND p.city_id=g.city_id AND p.profession_id=g.profession_id)) RETURNING g.id`,[c.id])).rows;
  for(const g of released)await audit(sql,c.created_by,'REFERRAL_INVITATION_RELEASED',g.id,{reason:'MEMBERSHIP_EXPIRED_OR_INELIGIBLE'});
  const total=Number((await sql.query('SELECT count(*) AS n FROM public.referral_groups WHERE campaign_id=$1 AND invitation_active',[c.id])).rows[0].n);
  if(total>=c.group_limit)return;
  const candidates=(await sql.query(`SELECT p.id,p.user_id,g.id AS group_id,
    (SELECT m.id FROM public.top15_memberships m WHERE m.craftsman_id=p.id AND m.city_id=p.city_id AND m.profession_id=p.profession_id AND m.status='ACTIVE' AND m.expires_at>now() ORDER BY m.expires_at DESC,m.id LIMIT 1) AS membership_id
    FROM public.craftsmen p JOIN public.users u ON u.id=p.user_id AND u.status='ACTIVE'
    JOIN public.craftsman_listings l ON l.craftsman_id=p.id AND l.status='ACTIVE' AND l.expires_at>now()
    JOIN public.top15_prices price ON price.city_id=p.city_id AND price.profession_id=p.profession_id AND price.currency='GEL' AND price.amount_minor>0
    LEFT JOIN public.referral_groups g ON g.campaign_id=$1 AND g.craftsman_id=p.id
    WHERE p.status='ACTIVE' AND (g.id IS NULL OR NOT g.invitation_active AND g.status IN ('RESERVED','AVAILABLE','USED') AND g.city_id=p.city_id AND g.profession_id=p.profession_id)
    AND $2::jsonb @> jsonb_build_array(jsonb_build_object('cityId',p.city_id,'professionId',p.profession_id))
    AND EXISTS(SELECT 1 FROM public.top15_memberships m WHERE m.craftsman_id=p.id AND m.city_id=p.city_id AND m.profession_id=p.profession_id AND m.status='ACTIVE' AND m.expires_at>now())
    ORDER BY (g.id IS NOT NULL),random() LIMIT $3`,[c.id,JSON.stringify(c.scopes),c.group_limit-total])).rows;
  for(const p of candidates){
    const id=await joinReferralCampaign(sql,p.user_id,p.id,undefined,p.membership_id);
    await audit(sql,c.created_by,'REFERRAL_INVITATION_ASSIGNED',id,{automatic:true,membershipId:p.membership_id});
  }
}
export async function previewReferral(sql:Sql,rawCode:unknown){
  const code=referralCode(rawCode);if(!code)return fail('REFERRAL_CODE_INVALID',422);
  if(!await referralSchema(sql))return fail('REFERRAL_NOT_ACTIVE');
  const g=(await sql.query(`SELECT g.*,c.ends_at FROM public.referral_groups g JOIN public.referral_campaigns c ON c.id=g.campaign_id
    WHERE g.code=$1 AND c.status='ACTIVE' AND c.starts_at<=now() AND c.ends_at>now()`,[code])).rows[0];
  if(!g||!invitationOpen(g))return fail('REFERRAL_CODE_UNAVAILABLE');
  const owner=await eligibleInviter(sql,g.craftsman_id,g.snapshot.program==='SIMPLE_V1'?g.invitation_membership_id:undefined);
  if(!owner)return fail('REFERRAL_CODE_UNAVAILABLE');
  if(await isFreeReferralTariff(sql,owner.city_id,owner.profession_id))return fail('REFERRAL_FREE_TARIFF');
  const prices=await categoryPrices(sql,g.eligible_categories);
  const eligible=prices.filter(p=>g.snapshot.program==='SIMPLE_V1'||contribution(p.amount_minor,g.snapshot)>=g.minimum_net_minor).map(p=>({cityId:p.city_id,professionId:p.profession_id,amountMinor:g.snapshot.program==='SIMPLE_V1'?Math.max(1,Math.ceil(p.amount_minor*70/100)):p.amount_minor}));
  if(!eligible.length)return fail('REFERRAL_MARGIN_TOO_LOW');
  const deadline=g.snapshot.program==='SIMPLE_V1'?Math.min(new Date(g.ends_at).getTime(),new Date(owner.top15_expires_at).getTime(),new Date(owner.listing_expires_at).getTime()):g.ends_at;
  return {termsVersion:g.snapshot.termsVersion||REFERRAL_TERMS,deadline:stamp(deadline),eligibleCategories:eligible,minimumNetMinor:g.minimum_net_minor,discountPercent:g.snapshot.program==='SIMPLE_V1'?30:0};
}
// Called inside both existing registration transactions, never from client claims.
export async function bindRegistrationReferral(sql:Sql,user:User,c:Craftsman,referral:ReferralRegistration|undefined,pending=false,paymentId?:string){
  if(!referral?.code)return;
  const code=referralCode(referral.code);
  if(!await referralSchema(sql))return fail('REFERRAL_NOT_ACTIVE');
  const previous=(await sql.query('SELECT id,group_id FROM public.referral_bindings WHERE craftsman_id=$1',[c.id])).rows[0];
  if(previous){if(!pending)await sql.query("UPDATE public.referral_bindings SET status='REGISTERED' WHERE id=$1 AND status='PENDING'",[previous.id]);return;}
  // A copied invitation must never obstruct ordinary free registration or
  // create a new conversion promise while the chosen TOP15 tariff is zero.
  if(await isFreeReferralTariff(sql,c.cityId,c.professionId))return;
  const g=(await sql.query(`SELECT g.*,p.status AS campaign_status,p.starts_at,p.ends_at FROM public.referral_groups g JOIN public.referral_campaigns p ON p.id=g.campaign_id WHERE g.code=$1 FOR UPDATE OF g`,[code])).rows[0];
  const accepted=Date.parse(c.createdAt);
  if(!g||!invitationOpen(g)||g.campaign_status!=='ACTIVE'||accepted<new Date(g.starts_at).getTime()||accepted>=new Date(g.ends_at).getTime()||!await eligibleInviter(sql,g.craftsman_id,g.snapshot.program==='SIMPLE_V1'?g.invitation_membership_id:undefined))return fail('REFERRAL_CODE_UNAVAILABLE');
  if(await isFreeReferralTariff(sql,g.city_id,g.profession_id))return fail('REFERRAL_FREE_TARIFF');
  if(g.user_id===user.id||identity(user.phone)===identity((await sql.query('SELECT phone FROM public.users WHERE id=$1',[g.user_id])).rows[0]?.phone||''))return fail('REFERRAL_SELF_INVITE',422);
  if(!g.eligible_categories.some((s:ReferralScope)=>s.cityId===c.cityId&&s.professionId===c.professionId))return fail('REFERRAL_CATEGORY_INVALID',422);
  const price=(await categoryPrices(sql,[{cityId:c.cityId,professionId:c.professionId}]))[0];
  if(!price||g.snapshot.program!=='SIMPLE_V1'&&contribution(price.amount_minor,g.snapshot)<g.minimum_net_minor)return fail('REFERRAL_CATEGORY_INVALID',422);
  const tag=identity(user.phone);
  const duplicate=(await sql.query('SELECT * FROM public.referral_bindings WHERE identity_tag=$1 OR user_id=$2 FOR UPDATE',[tag,user.id])).rows[0];
  if(duplicate){
    const failed=duplicate.status==='CANCELLED'&&duplicate.registration_payment_id&&(await sql.query("SELECT 1 FROM public.payment_intents WHERE id=$1 AND status='FAILED'",[duplicate.registration_payment_id])).rows.length>0;
    if(!failed||(await sql.query('SELECT 1 FROM public.craftsmen WHERE id=$1',[duplicate.craftsman_id])).rows.length)return fail('REFERRAL_ALREADY_USED',422);
  }
  const offer=(await sql.query(`SELECT duration_months FROM public.top15_offers WHERE status='ACTIVE' AND amount_minor=0 AND (city_id IS NULL OR city_id=$1) AND (profession_id IS NULL OR profession_id=$2) LIMIT 1`,[c.cityId,c.professionId])).rows[0];
  // Do not solicit a conversion that an existing long free promotion makes impractical.
  if(offer&&Number(offer.duration_months)>4)return fail('REFERRAL_FREE_TERM_TOO_LONG',422);
  if(duplicate){
    await sql.query(`UPDATE public.referral_bindings SET group_id=$2,user_id=$3,craftsman_id=$4,status=$5,phone_verified=$6,accepted_at=$7,deadline=$8,city_id=$9,profession_id=$10,registration_payment_id=$11,identity_reviewed_by=NULL,identity_reviewed_at=NULL WHERE id=$1`,[duplicate.id,g.id,user.id,c.id,pending?'PENDING':'REGISTERED',referral.phoneVerified===true,c.createdAt,new Date(accepted+180*DAY).toISOString(),c.cityId,c.professionId,paymentId||null]);
  }else await sql.query(`INSERT INTO public.referral_bindings(id,group_id,user_id,craftsman_id,identity_tag,status,phone_verified,accepted_at,deadline,city_id,profession_id,registration_payment_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[randomUUID(),g.id,user.id,c.id,tag,pending?'PENDING':'REGISTERED',referral.phoneVerified===true,c.createdAt,new Date(accepted+180*DAY).toISOString(),c.cityId,c.professionId,paymentId||null]);
}

export async function ownReferralSummary(sql:Sql,userId:string,craftsmanId:string):Promise<ReferralSummary>{
  if(!await referralSchema(sql))return {available:false,canJoin:false};
  const groups=(await sql.query("SELECT g.*,c.ends_at,c.status AS campaign_status FROM public.referral_groups g JOIN public.referral_campaigns c ON c.id=g.campaign_id WHERE g.user_id=$1 AND g.status<>'EXPIRED' ORDER BY g.created_at DESC,g.id",[userId])).rows;
  const active=(await sql.query("SELECT * FROM public.referral_campaigns WHERE status='ACTIVE' AND starts_at<=now() AND ends_at>now() LIMIT 1")).rows[0];
  const owner=await eligibleInviter(sql,craftsmanId);
  const ownFree=!!owner&&await isFreeReferralTariff(sql,owner.city_id,owner.profession_id);
  const canJoin=!ownFree&&active?.program!=='SIMPLE_V1'&&!!active&&!!owner&&active.scopes.some((s:ReferralScope)=>s.cityId===owner.city_id&&s.professionId===owner.profession_id)&&!groups.some(g=>g.campaign_id===active.id);
  if(!groups.length)return {available:canJoin,canJoin,campaignId:active?.id,termsVersion:active?.terms_version,program:active?.program};
  const g=groups.find(g=>g.campaign_id===active?.id)||groups.find(g=>g.status==='AVAILABLE')||groups[0];
  const counts=(await sql.query(`SELECT b.group_id,count(*) FILTER(WHERE v.status IN ('ELIGIBLE','SPENT')) AS progress,count(*) FILTER(WHERE v.status IN ('PENDING','REVIEW')) AS pending
    FROM public.referral_conversions v JOIN public.referral_bindings b ON b.id=v.binding_id JOIN public.referral_groups g ON g.id=b.group_id WHERE g.user_id=$1 GROUP BY b.group_id`,[userId])).rows;
  const summary=(r:any)=>{const n=counts.find(n=>n.group_id===r.id);return {rewardId:r.id,code:r.code,status:r.status,progress:Math.min(3,Number(n?.progress||0)),pending:Number(n?.pending||0),rewardExpiresAt:r.reward_expires_at?stamp(r.reward_expires_at):null};};
  const currentPrices=await categoryPrices(sql,g.eligible_categories);
  const paidScopes=currentPrices.filter(p=>g.snapshot.program==='SIMPLE_V1'||contribution(p.amount_minor,g.snapshot)>=g.minimum_net_minor).map(p=>({cityId:p.city_id,professionId:p.profession_id}));
  const freeSuspended=ownFree||await isFreeReferralTariff(sql,g.city_id,g.profession_id)||!currentPrices.length;
  const canShare=!freeSuspended&&paidScopes.length>0&&!!owner&&g.campaign_id===active?.id&&invitationOpen(g)&&!!await eligibleInviter(sql,craftsmanId,g.snapshot.program==='SIMPLE_V1'?g.invitation_membership_id:undefined);
  if(freeSuspended){
    const prior=(await sql.query("SELECT DISTINCT b.group_id FROM public.referral_bindings b JOIN public.referral_groups g ON g.id=b.group_id WHERE g.user_id=$1 AND b.status<>'CANCELLED'",[userId])).rows;
    const history=groups.filter(r=>r.status==='AVAILABLE'||r.status==='USED'||!!r.earned_at||prior.some(p=>p.group_id===r.id));
    if(!history.length)return {available:false,canJoin:false,canShare:false,pausedByFreeTariff:true};
    const primary=history.find(r=>r.status==='AVAILABLE')||history[0];
    return {available:true,canJoin:false,canShare:false,pausedByFreeTariff:true,program:primary.snapshot.program,...summary(primary),history:history.filter(r=>r.id!==primary.id).map(summary)};
  }
  return {available:true,canJoin,program:g.snapshot.program,...summary(g),canShare,history:groups.filter(r=>r.id!==g.id).map(summary),minimumNetMinor:g.minimum_net_minor,eligibleCategories:paidScopes,deadline:stamp(g.ends_at),termsVersion:canJoin?active?.terms_version:g.snapshot.termsVersion||REFERRAL_TERMS};
}

export async function incomingReferral(sql:Sql,craftsmanId:string,quote:{amountMinor:number;currency:string;specialOffer?:unknown}|null,cityId:string,professionId:string){
  if(!await referralSchema(sql))return null;
  const b=(await sql.query(`SELECT b.*,g.snapshot,g.minimum_net_minor,g.status AS group_status FROM public.referral_bindings b JOIN public.referral_groups g ON g.id=b.group_id WHERE b.craftsman_id=$1 AND b.status='REGISTERED'`,[craftsmanId])).rows[0];
  if(!b||b.city_id!==cityId||b.profession_id!==professionId)return null;
  const previous=(await sql.query("SELECT 1 FROM public.payment_intents p JOIN public.top15_memberships m ON m.payment_id=p.id WHERE p.craftsman_id=$1 AND p.status='SUCCEEDED' AND p.product_type='TOP15' AND p.amount_minor>0 AND m.city_id=$2 AND m.profession_id=$3 LIMIT 1",[craftsmanId,cityId,professionId])).rows.length>0;
  return {deadline:stamp(b.deadline),qualifies:!previous&&b.group_status==='RESERVED'&&Date.now()<new Date(b.deadline).getTime()&&!!quote&&quote.currency==='GEL'&&!quote.specialOffer&&quote.amountMinor>0&&contribution(quote.amountMinor,b.snapshot)>=b.minimum_net_minor};
}

export async function processReferralEvents(sql:Sql){
  if(!await referralSchema(sql))return;
  await sql.query("UPDATE public.referral_campaigns SET status='PAUSED',version=version+1 WHERE status='ACTIVE' AND ends_at<=now()");
  const funding=(await sql.query("SELECT * FROM public.referral_campaigns WHERE status='ACTIVE' FOR UPDATE")).rows;
  for(const c of funding)if(c.program!=='SIMPLE_V1'&&c.committed_minor+await referralFundingGap(sql,c.id)>c.budget_minor){
    // Preserve promised terms; pause new enrollment when tariff changes exceed provision.
    await sql.query("UPDATE public.referral_campaigns SET status='PAUSED',version=version+1 WHERE id=$1",[c.id]);
  }
  await sql.query(`UPDATE public.referral_groups g SET frozen_status=g.status,status='FROZEN' WHERE g.status IN ('RESERVED','AVAILABLE') AND EXISTS(
    SELECT 1 FROM public.craftsmen c JOIN public.users u ON u.id=c.user_id WHERE c.id=g.craftsman_id AND (c.status='BLOCKED' OR u.status<>'ACTIVE'))`);
  const events=(await sql.query('SELECT payment_id FROM public.referral_events WHERE processed_at IS NULL ORDER BY created_at,payment_id LIMIT 60 FOR UPDATE SKIP LOCKED')).rows;
  for(const event of events){
    const p=(await sql.query(`SELECT p.*,m.id AS membership_id,m.starts_at AS activated_at,m.special_offer,m.city_id,m.profession_id,
      b.id AS binding_id,b.deadline,b.accepted_at,b.city_id AS registered_city,b.profession_id AS registered_profession,b.group_id,g.snapshot,g.minimum_net_minor,g.eligible_categories
      FROM public.payment_intents p JOIN public.top15_memberships m ON m.payment_id=p.id
      JOIN public.referral_bindings b ON b.craftsman_id=m.craftsman_id AND b.status='REGISTERED' JOIN public.referral_groups g ON g.id=b.group_id WHERE p.id=$1`,[event.payment_id])).rows[0];
    let reason='NOT_ELIGIBLE';
    if(p){
      const first=(await sql.query(`SELECT x.id FROM public.payment_intents x JOIN public.top15_memberships m ON m.payment_id=x.id
        WHERE x.craftsman_id=$1 AND x.status='SUCCEEDED' AND x.product_type='TOP15' AND x.amount_minor>0
          AND m.city_id=$2 AND m.profession_id=$3 ORDER BY m.starts_at,x.created_at,x.id LIMIT 1`,[p.craftsman_id,p.registered_city,p.registered_profession])).rows[0];
      const checkout=p.provider_checkout;
      const age=new Date(p.service_ends_at).getTime()-new Date(p.service_starts_at).getTime();
      const discount=checkout?.referralDiscount;
      const discountValid=p.snapshot.program!=='SIMPLE_V1'||discount?.bindingId===p.binding_id&&discount.campaignId===p.snapshot.id&&discount.percent===30&&discount.amountMinor===p.amount_minor&&discount.amountMinor===Math.max(1,Math.ceil(discount.baseAmountMinor*70/100));
      const qualifies=discountValid&&first?.id===p.id&&p.status==='SUCCEEDED'&&p.product_type==='TOP15'&&p.currency==='GEL'&&p.amount_minor>0&&p.provider==='prov-bog'&&!!p.provider_transaction_id&&checkout?.environment==='live'&&checkout.kind==='TOP15'&&!checkout.needsReview&&!checkout.specialOffer&&!p.special_offer&&age===30*DAY&&new Date(p.activated_at).getTime()>=new Date(p.accepted_at).getTime()&&new Date(p.activated_at).getTime()<new Date(p.deadline).getTime()&&p.city_id===p.registered_city&&p.profession_id===p.registered_profession;
      if(qualifies){
        await sql.query(`INSERT INTO public.referral_conversions(id,binding_id,payment_id,membership_id,activated_at,mature_at,status) VALUES($1,$2,$3,$4,$5,$6,'PENDING') ON CONFLICT DO NOTHING`,[randomUUID(),p.binding_id,p.id,p.membership_id,p.activated_at,new Date(new Date(p.activated_at).getTime()+7*DAY).toISOString()]);reason='CAPTURED';
      }
    }
    await sql.query('UPDATE public.referral_events SET processed_at=now(),reason=$2 WHERE payment_id=$1',[event.payment_id,reason]);
  }
  const conversions=(await sql.query(`SELECT v.*,b.phone_verified,b.identity_reviewed_by,b.user_id,b.craftsman_id,g.snapshot,g.minimum_net_minor,g.status AS group_status
    FROM public.referral_conversions v JOIN public.referral_bindings b ON b.id=v.binding_id JOIN public.referral_groups g ON g.id=b.group_id
    WHERE g.status IN ('RESERVED','AVAILABLE','USED') ORDER BY v.updated_at,v.id LIMIT 100 FOR UPDATE OF v`)).rows;
  for(const v of conversions){
    const p=(await sql.query('SELECT * FROM public.payment_intents WHERE id=$1',[v.payment_id])).rows[0];
    const cases=(await sql.query(`SELECT COALESCE(sum(approved_refund_minor) FILTER(WHERE status IN ('APPROVED','CLOSED')),0) AS refunds,
      count(*) FILTER(WHERE status IN ('OPEN','REVIEWING','AWAITING_PROVIDER')) AS pending FROM public.financial_cases WHERE payment_intent_id=$1`,[v.payment_id])).rows[0];
    const account=(await sql.query(`SELECT c.status,u.status AS user_status FROM public.craftsmen c JOIN public.users u ON u.id=c.user_id WHERE c.id=$1`,[v.craftsman_id])).rows[0];
    // Manual financial cases may describe the same refund as the bank's
    // cumulative receipt. Use the larger amount, never add both.
    const bankRefund=Number(p?.provider_checkout?.verifiedRefundMinor ?? 0);
    const verifiedRefund=Number.isSafeInteger(bankRefund)&&bankRefund>0?bankRefund:0;
    const refunded=p?Math.min(p.amount_minor,Math.max(Number(cases.refunds),verifiedRefund)):Number(cases.refunds);
    const net=p?contribution(p.amount_minor,v.snapshot,refunded):0;
    if(v.status==='SPENT'){
      // Later refunds change financial reporting, not the innocent inviter's earned entitlement.
      await sql.query('UPDATE public.referral_conversions SET net_minor=$2,refunded_minor=$3,updated_at=now() WHERE id=$1',[v.id,net,refunded]);continue;
    }
    let status='ELIGIBLE',reason:string|null=null;
    if(!p||p.status!=='SUCCEEDED'||p.provider_checkout?.needsReview||!account||['BLOCKED','DELETED','PURGED'].includes(account.status)||account.user_status!=='ACTIVE'||(v.snapshot.program==='SIMPLE_V1'?refunded>0:net<v.minimum_net_minor)){status='INVALID';reason='PAYMENT_OR_MARGIN';}
    else if(Number(cases.pending)>0){status='REVIEW';reason='DISPUTE';}
    else if(!v.phone_verified&&!v.identity_reviewed_by){status='REVIEW';reason='IDENTITY';}
    else if(new Date(v.mature_at).getTime()>Date.now()){status='PENDING';reason='HOLD';}
    await sql.query('UPDATE public.referral_conversions SET status=$2,reason=$3,net_minor=$4,refunded_minor=$5,updated_at=now() WHERE id=$1',[v.id,status,reason,net,refunded]);
  }
  const groups=(await sql.query(`SELECT g.* FROM public.referral_groups g WHERE g.status='RESERVED' AND (SELECT count(*) FROM public.referral_conversions v JOIN public.referral_bindings b ON b.id=v.binding_id WHERE b.group_id=g.id AND v.status='ELIGIBLE')>=3 FOR UPDATE OF g`)).rows;
  for(const g of groups){
    const owner=(await sql.query('SELECT c.status,u.status AS user_status FROM public.craftsmen c JOIN public.users u ON u.id=c.user_id WHERE c.id=$1',[g.craftsman_id])).rows[0];
    if(!owner||owner.user_status!=='ACTIVE'||['BLOCKED','PURGED','DELETED'].includes(owner.status))continue;
    const three=(await sql.query(`SELECT v.id,v.net_minor FROM public.referral_conversions v JOIN public.referral_bindings b ON b.id=v.binding_id WHERE b.group_id=$1 AND v.status='ELIGIBLE' ORDER BY v.activated_at,v.id LIMIT 3 FOR UPDATE OF v`,[g.id])).rows;
    if(three.length!==3||g.snapshot.program!=='SIMPLE_V1'&&three.reduce((sum:number,v:any)=>sum+v.net_minor,0)<2*g.reserve_minor)continue;
    for(const v of three)await sql.query("UPDATE public.referral_conversions SET status='SPENT',updated_at=now() WHERE id=$1",[v.id]);
    const current=(await sql.query("SELECT id FROM public.top15_memberships WHERE craftsman_id=$1 AND city_id=$2 AND profession_id=$3 AND status='ACTIVE' AND expires_at>now() ORDER BY expires_at DESC LIMIT 1",[g.craftsman_id,g.city_id,g.profession_id])).rows[0];
    await sql.query("UPDATE public.referral_groups SET status='AVAILABLE',earned_at=now(),earned_membership_id=$2,reward_expires_at=now()+interval '180 days' WHERE id=$1",[g.id,current?.id||null]);
    await audit(sql,g.user_id,'REFERRAL_REWARD_EARNED',g.id,{days:30});
  }
  // Pending bank registrations retain their attribution while reconciliation is outstanding.
  const expired=(await sql.query(`SELECT g.id,g.campaign_id,g.reserve_minor FROM public.referral_groups g JOIN public.referral_campaigns c ON c.id=g.campaign_id
    WHERE ((g.status='AVAILABLE' OR g.status='FROZEN' AND g.frozen_status='AVAILABLE') AND g.reward_expires_at<=now()) OR (g.status='RESERVED' AND c.ends_at<=now()
    AND NOT EXISTS(SELECT 1 FROM public.referral_bindings b WHERE b.group_id=g.id AND b.status='REGISTERED' AND b.deadline+interval '7 days'>now())
    AND NOT EXISTS(SELECT 1 FROM public.referral_bindings b JOIN public.payment_intents p ON p.provider_checkout->'registration'->'craftsman'->>'id'=b.craftsman_id WHERE b.group_id=g.id AND b.status='PENDING' AND p.status='PENDING')
    AND NOT EXISTS(SELECT 1 FROM public.referral_bindings b JOIN public.referral_conversions v ON v.binding_id=b.id WHERE b.group_id=g.id AND v.status IN ('PENDING','REVIEW'))
    AND NOT EXISTS(SELECT 1 FROM public.referral_bindings b JOIN public.payment_intents p ON p.craftsman_id=b.craftsman_id JOIN public.referral_events e ON e.payment_id=p.id WHERE b.group_id=g.id AND e.processed_at IS NULL)) FOR UPDATE OF g`)).rows;
  for(const g of expired){await sql.query("UPDATE public.referral_groups SET status='EXPIRED' WHERE id=$1",[g.id]);await sql.query('UPDATE public.referral_campaigns SET committed_minor=committed_minor-$2 WHERE id=$1',[g.campaign_id,g.reserve_minor]);}
}

export async function useReferralReward(sql:Sql,userId:string,craftsmanId:string,id:string){
  const observed=(await sql.query('SELECT city_id,profession_id FROM public.referral_groups WHERE id=$1 AND user_id=$2 AND craftsman_id=$3',[id,userId,craftsmanId])).rows[0];
  if(!observed)return fail('REFERRAL_REWARD_NOT_FOUND',404);
  await lockTop15Category(sql,observed.city_id,observed.profession_id);
  const g=(await sql.query('SELECT * FROM public.referral_groups WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(g.status==='USED')return {membershipId:g.membership_id,expiresAt:stamp(g.bonus_ends_at)};
  if(g.status!=='AVAILABLE'||new Date(g.reward_expires_at).getTime()<=Date.now())return fail('REFERRAL_REWARD_UNAVAILABLE');
  const owner=(await sql.query(`SELECT c.city_id,c.profession_id,c.status,u.status AS user_status,l.status AS listing_status,l.expires_at FROM public.craftsmen c
    JOIN public.users u ON u.id=c.user_id JOIN public.craftsman_listings l ON l.craftsman_id=c.id WHERE c.id=$1 AND c.user_id=$2 FOR UPDATE OF c,u,l`,[craftsmanId,userId])).rows[0];
  if(!owner||owner.status!=='ACTIVE'||owner.user_status!=='ACTIVE'||owner.city_id!==g.city_id||owner.profession_id!==g.profession_id)return fail('REFERRAL_ACCOUNT_UNAVAILABLE');
  const m=(await sql.query(`SELECT * FROM public.top15_memberships WHERE craftsman_id=$1 AND city_id=$2 AND profession_id=$3 AND status='ACTIVE' AND expires_at>now() ORDER BY expires_at DESC LIMIT 1 FOR UPDATE`,[craftsmanId,g.city_id,g.profession_id])).rows[0];
  if(!m)return fail('REFERRAL_PAID_ACTIVATION_REQUIRED');
  if((await sql.query("SELECT 1 FROM public.financial_cases WHERE payment_intent_id=$1 AND status IN ('OPEN','REVIEWING','AWAITING_PROVIDER','APPROVED') LIMIT 1",[m.payment_id])).rows.length)return fail('REFERRAL_REWARD_UNAVAILABLE');
  // Once expired, the next membership must be an ordinary paid activation (not another free offer).
  if(m.id!==g.earned_membership_id){
    const p=(await sql.query("SELECT 1 FROM public.payment_intents WHERE id=$1 AND status='SUCCEEDED' AND product_type='TOP15' AND amount_minor>0 AND provider='prov-bog' AND provider_checkout->>'kind'='TOP15' AND provider_checkout->>'environment'='live' AND (provider_checkout->'specialOffer' IS NULL OR provider_checkout->'specialOffer'='null'::jsonb) AND COALESCE((provider_checkout->>'needsReview')::boolean,false)=false",[m.payment_id])).rows[0];
    if(!p)return fail('REFERRAL_PAID_ACTIVATION_REQUIRED');
  }
  const end=new Date(new Date(m.expires_at).getTime()+30*DAY).toISOString();
  if(owner.listing_status!=='ACTIVE'||new Date(owner.expires_at).getTime()<Date.parse(end))return fail('REFERRAL_LISTING_TOO_SHORT');
  await sql.query('UPDATE public.top15_memberships SET expires_at=$2 WHERE id=$1',[m.id,end]);
  await sql.query("UPDATE public.referral_groups SET status='USED',used_at=now(),membership_id=$2,bonus_starts_at=$3,bonus_ends_at=$4 WHERE id=$1",[g.id,m.id,m.expires_at,end]);
  // payment_intents.service_* and amount remain the original paid period: refunds cannot divide by bonus days.
  await audit(sql,userId,'REFERRAL_REWARD_USED',g.id,{membershipId:m.id,startsAt:stamp(m.expires_at),endsAt:end});
  return {membershipId:m.id,expiresAt:end};
}
export async function referralIdentityReviews(sql:Sql){
  if(!await referralSchema(sql))return [];
  return (await sql.query(`SELECT b.id,c.name,u.phone,v.payment_id,v.activated_at,v.net_minor,v.reason FROM public.referral_bindings b
    JOIN public.referral_conversions v ON v.binding_id=b.id JOIN public.craftsmen c ON c.id=b.craftsman_id JOIN public.users u ON u.id=b.user_id
    WHERE v.status='REVIEW' AND v.reason='IDENTITY' ORDER BY v.activated_at,b.id LIMIT 100`)).rows;
}
export async function autoUseSimpleReferralRewards(sql:Sql){
  if(!await referralSchema(sql))return [];
  const ready=(await sql.query("SELECT id,user_id,craftsman_id FROM public.referral_groups WHERE status='AVAILABLE' AND snapshot->>'program'='SIMPLE_V1' AND reward_expires_at>now() ORDER BY id LIMIT 10")).rows;
  const updates:Array<{membershipId:string;expiresAt:string}>=[];
  for(const g of ready){
    // A listing renewal or dispute review can be required; preserve the earned reward.
    await sql.query('SAVEPOINT referral_auto_reward');
    try{updates.push(await useReferralReward(sql,g.user_id,g.craftsman_id,g.id));await sql.query('RELEASE SAVEPOINT referral_auto_reward');}
    catch(e){await sql.query('ROLLBACK TO SAVEPOINT referral_auto_reward');if(!(e instanceof ReferralError))throw e;}
  }
  return updates;
}
export async function approveReferralIdentity(sql:Sql,actor:string,id:string,note:unknown){
  if(typeof note!=='string'||note.trim().length<10||note.length>300)return fail('REFERRAL_REVIEW_NOTE_REQUIRED',422);
  const r=await sql.query(`UPDATE public.referral_bindings SET identity_reviewed_by=$2,identity_reviewed_at=now() WHERE id=$1 AND status='REGISTERED' AND identity_reviewed_by IS NULL RETURNING id`,[id,actor]);
  if(!r.rows.length)return fail('REFERRAL_REVIEW_UNAVAILABLE');
  await audit(sql,actor,'REFERRAL_IDENTITY_REVIEWED',id,{note:note.trim()});
}
export async function referralGroups(sql:Sql){
  if(!await referralSchema(sql))return [];
  return (await sql.query(`SELECT g.id,g.campaign_id,g.code,g.status,g.reserve_minor,g.reward_expires_at,g.earned_at,g.base_minor,g.snapshot,c.name,u.phone,p.amount_minor FROM public.referral_groups g
    LEFT JOIN public.craftsmen c ON c.id=g.craftsman_id LEFT JOIN public.users u ON u.id=g.user_id LEFT JOIN public.top15_prices p ON p.city_id=g.city_id AND p.profession_id=g.profession_id ORDER BY g.created_at DESC,g.id LIMIT 100`)).rows.map(({snapshot,base_minor,amount_minor,...g})=>({...g,current_reserve_minor:rewardReserve(amount_minor??base_minor,snapshot)}));
}
export async function controlReferralGroup(sql:Sql,actor:string,id:string,freeze:boolean,note:unknown){
  if(typeof note!=='string'||note.trim().length<10||note.length>300)return fail('REFERRAL_REVIEW_NOTE_REQUIRED',422);
  const g=(await sql.query('SELECT * FROM public.referral_groups WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!g)return fail('REFERRAL_REWARD_NOT_FOUND',404);
  if(freeze){
    if(!['RESERVED','AVAILABLE'].includes(g.status))return fail('REFERRAL_CHANGED');
    await sql.query("UPDATE public.referral_groups SET frozen_status=status,status='FROZEN' WHERE id=$1",[id]);
  }else{
    if(g.status!=='FROZEN'||!g.frozen_status)return fail('REFERRAL_CHANGED');
    const c=(await sql.query('SELECT c.status,u.status AS user_status FROM public.craftsmen c JOIN public.users u ON u.id=c.user_id WHERE c.id=$1',[g.craftsman_id])).rows[0];
    if(!c||c.user_status!=='ACTIVE'||['BLOCKED','DELETED','PURGED'].includes(c.status))return fail('REFERRAL_ACCOUNT_UNAVAILABLE');
    await sql.query('UPDATE public.referral_groups SET status=frozen_status,frozen_status=NULL WHERE id=$1',[id]);
  }
  await audit(sql,actor,freeze?'REFERRAL_GROUP_FROZEN':'REFERRAL_GROUP_RESTORED',id,{note:note.trim()});
}
export async function topUpReferralBudget(sql:Sql,actor:string,id:string,version:unknown,budget:unknown){
  if(!Number.isSafeInteger(budget)||(budget as number)<1||(budget as number)>100_000_000)return fail('REFERRAL_CONFIG_INVALID',422);
  const c=(await sql.query('SELECT * FROM public.referral_campaigns WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!c||c.version!==version)return fail('REFERRAL_CHANGED');
  if((budget as number)<=c.budget_minor)return fail('REFERRAL_CONFIG_INVALID',422);
  await sql.query('UPDATE public.referral_campaigns SET budget_minor=$2,version=version+1 WHERE id=$1',[id,budget]);
  await audit(sql,actor,'REFERRAL_BUDGET_INCREASED',id,{previousMinor:c.budget_minor,budgetMinor:budget});
}
export async function compensateReferralWindow(sql:Sql,actor:string,id:string,input:any){
  if(!input||!Number.isInteger(input.days)||input.days<1||input.days>30||typeof input.reason!=='string'||input.reason.trim().length<10||input.reason.length>300||typeof input.requestKey!=='string'||!/^[a-f0-9-]{36}$/i.test(input.requestKey))return fail('REFERRAL_CONFIG_INVALID',422);
  const auditId='referral-time-'+input.requestKey;
  const observed=(await sql.query('SELECT campaign_id FROM public.referral_groups WHERE id=$1',[id])).rows[0];
  if(!observed)return fail('REFERRAL_REWARD_NOT_FOUND',404);
  const c=(await sql.query('SELECT * FROM public.referral_campaigns WHERE id=$1 FOR UPDATE',[observed.campaign_id])).rows[0];
  const g=(await sql.query('SELECT * FROM public.referral_groups WHERE id=$1 FOR UPDATE',[id])).rows[0];
  const previous=(await sql.query('SELECT target_id,metadata FROM public.audit_logs WHERE id=$1',[auditId])).rows[0];
  if(previous){if(previous.target_id!==id||previous.metadata?.days!==input.days||previous.metadata?.reason!==input.reason.trim())return fail('REFERRAL_CHANGED');return;}
  if(!g.earned_at||!['AVAILABLE','FROZEN','EXPIRED'].includes(g.status)||g.status==='FROZEN'&&g.frozen_status!=='AVAILABLE')return fail('REFERRAL_REWARD_UNAVAILABLE');
  const given=Number((await sql.query("SELECT COALESCE(sum((metadata->>'days')::integer),0) AS days FROM public.audit_logs WHERE target_type='REFERRAL' AND target_id=$1 AND action='REFERRAL_TECHNICAL_COMPENSATION'",[id])).rows[0].days);
  if(given+input.days>180)return fail('REFERRAL_CONFIG_INVALID',422);
  if(g.status==='EXPIRED'){
    const p=(await sql.query('SELECT amount_minor FROM public.top15_prices WHERE city_id=$1 AND profession_id=$2',[g.city_id,g.profession_id])).rows[0];
    const needed=Math.max(g.reserve_minor,rewardReserve(p?.amount_minor??g.base_minor,g.snapshot));
    if(c.committed_minor+needed+await referralFundingGap(sql,c.id)>c.budget_minor)return fail('REFERRAL_BUDGET_FULL');
    await sql.query('UPDATE public.referral_campaigns SET committed_minor=committed_minor+$2 WHERE id=$1',[c.id,g.reserve_minor]);
  }
  const owner=(await sql.query('SELECT c.status,u.status AS user_status FROM public.craftsmen c JOIN public.users u ON u.id=c.user_id WHERE c.id=$1',[g.craftsman_id])).rows[0];
  if(!owner)return fail('REFERRAL_ACCOUNT_UNAVAILABLE');
  const frozen=owner.status==='BLOCKED'||owner.user_status!=='ACTIVE'||g.status==='FROZEN';
  const end=new Date(Math.max(Date.now(),new Date(g.reward_expires_at).getTime())+input.days*DAY).toISOString();
  await sql.query('UPDATE public.referral_groups SET reward_expires_at=$2,status=$3,frozen_status=$4 WHERE id=$1',[id,end,frozen?'FROZEN':'AVAILABLE',frozen?'AVAILABLE':null]);
  await sql.query(`INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,metadata,created_at) VALUES($1,'USER',$2,'REFERRAL_TECHNICAL_COMPENSATION','REFERRAL',$3,$4::jsonb,now())`,[auditId,actor,id,JSON.stringify({days:input.days,reason:input.reason.trim(),previousExpiry:stamp(g.reward_expires_at),expiresAt:end})]);
}
