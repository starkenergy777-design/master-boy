import {createHash} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import * as webpush from 'web-push';
import type {PushSubscription} from 'web-push';
import {parseStaffPushSubscription,staffPushKey} from './staff-push.js';
import type {Language,Role} from './types.js';
import {simpleReferralInviters} from './simple-referrals.js';

export const MEMBER_PUSH_VERSION='member-marketing-push-v1';
export const memberPushRole=(roles:Role[])=>roles.some(r=>r==='CRAFTSMAN'||r==='RESTAURANT_OWNER'||r==='EVENT_OWNER') &&
  !roles.some(r=>r==='ADMIN'||r==='SUPER_ADMIN'||r==='ACCOUNTANT'||r==='AD_PARTNER');
const eligible="u.status='ACTIVE' AND u.roles && ARRAY['CRAFTSMAN','RESTAURANT_OWNER','EVENT_OWNER']::public.user_role[] AND NOT (u.roles && ARRAY['ADMIN','SUPER_ADMIN','ACCOUNTANT','AD_PARTNER']::public.user_role[])";
const ns='masterboy_staff.';
type Sql=Pick<Pool|PoolClient,'query'>;
const hash=(token:string)=>createHash('sha256').update(token).digest('hex');
async function transaction<T>(pool:Pool,fn:(c:PoolClient)=>Promise<T>):Promise<T>{
  const c=await pool.connect();
  try{await c.query('BEGIN');const r=await fn(c);await c.query('COMMIT');return r;}
  catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
async function lockAccount(c:Sql,id:string){
  return !!(await c.query(`SELECT id FROM public.users u WHERE id=$1 AND ${eligible} FOR UPDATE`,[id])).rows.length;
}
export async function memberPushStatus(pool:Sql,id:string,endpoint:unknown){
  const {rows}=await pool.query(`SELECT COALESCE(c.enabled,false) AS enabled, EXISTS(SELECT 1 FROM ${ns}member_push_subscriptions s WHERE s.user_id=u.id AND s.endpoint=$2) as device
    FROM public.users u LEFT JOIN ${ns}member_push_consent c ON c.user_id=u.id WHERE u.id=$1 AND ${eligible}`,[id,typeof endpoint==='string'&&endpoint.length<=2048?endpoint:null]);
  return rows[0]??null;
}
export async function enableMemberPush(pool:Pool,id:string,token:string,subscription:PushSubscription,lang:Language,version:unknown){
  if(version!==MEMBER_PUSH_VERSION)return false;
  return transaction(pool,async c=>{
    if(!await lockAccount(c,id))return false;
    // Never hijack a device enrolled for the private staff channel.
    if((await c.query(`SELECT 1 FROM ${ns}push_subscriptions WHERE endpoint=$1`,[subscription.endpoint])).rows.length)return false;
    // Do not transfer an existing subscription by supplying someone else's endpoint.
    if((await c.query(`SELECT 1 FROM ${ns}member_push_subscriptions WHERE endpoint=$1 AND user_id<>$2`,[subscription.endpoint,id])).rows.length)return false;
    const enrolled=await c.query(`INSERT INTO ${ns}member_push_subscriptions(endpoint,user_id,session_hash,subscription,lang) VALUES($1,$2,$3,$4::jsonb,$5)
      ON CONFLICT(endpoint) DO UPDATE SET session_hash=EXCLUDED.session_hash,subscription=EXCLUDED.subscription,lang=EXCLUDED.lang,refreshed_at=now()
      WHERE member_push_subscriptions.user_id=EXCLUDED.user_id RETURNING endpoint`,[subscription.endpoint,id,hash(token),JSON.stringify(subscription),lang]);
    if(!enrolled.rows.length)return false;
    await c.query(`INSERT INTO ${ns}member_push_consent(user_id,enabled) VALUES($1,true)
      ON CONFLICT(user_id) DO UPDATE SET enabled=true,changed_at=now() WHERE NOT member_push_consent.enabled`,[id]);
    await c.query(`INSERT INTO ${ns}member_push_consent_log(user_id,enabled,version,lang) VALUES($1,true,$2,$3)`,[id,MEMBER_PUSH_VERSION,lang]);
    await c.query(`DELETE FROM ${ns}member_push_subscriptions WHERE user_id=$1 AND endpoint IN
      (SELECT endpoint FROM ${ns}member_push_subscriptions WHERE user_id=$1 ORDER BY refreshed_at DESC,endpoint OFFSET 6)`,[id]);
    return true;
  });
}
export async function disableMemberPush(pool:Pool,id:string,lang:Language){
  return transaction(pool,async c=>{
    if(!await lockAccount(c,id))return false;
    await c.query(`INSERT INTO ${ns}member_push_consent(user_id,enabled) VALUES($1,false)
      ON CONFLICT(user_id) DO UPDATE SET enabled=false,changed_at=now() WHERE member_push_consent.enabled`,[id]);
    await c.query(`INSERT INTO ${ns}member_push_consent_log(user_id,enabled,version,lang) VALUES($1,false,$2,$3)`,[id,MEMBER_PUSH_VERSION,lang]);
    await c.query(`DELETE FROM ${ns}member_push_subscriptions WHERE user_id=$1`,[id]);return true;
  });
}
export async function removeMemberPushSession(pool:Sql,id:string,token:string){
  await pool.query(`DELETE FROM ${ns}member_push_subscriptions WHERE user_id=$1 AND session_hash=$2`,[id,hash(token)]);
}
export async function pruneMemberPushConsent(pool:Sql){
  // Keep all records while consent is active and for one year after withdrawal.
  await pool.query(`DELETE FROM ${ns}member_push_consent_log l WHERE l.user_id IN (
    SELECT latest.user_id FROM (SELECT DISTINCT ON(user_id) user_id,enabled,at
      FROM ${ns}member_push_consent_log ORDER BY user_id,at DESC,enabled ASC,id DESC) latest
    WHERE NOT latest.enabled AND latest.at<now()-interval '1 year'
      AND NOT EXISTS(SELECT 1 FROM ${ns}member_push_consent c WHERE c.user_id=latest.user_id AND c.enabled))`);
}
export async function memberPushSchedule(pool:Sql){
  return (await pool.query(`SELECT enabled,weekday,hour,last_run_at AS "lastRunAt",last_accepted AS "lastAccepted",last_candidates AS "lastCandidates" FROM ${ns}member_push_schedule WHERE singleton`)).rows[0];
}
export async function saveMemberPushSchedule(pool:Sql,actor:string,body:any){
  if(typeof body?.enabled!=='boolean'||!Number.isInteger(body.weekday)||body.weekday<1||body.weekday>7||!Number.isInteger(body.hour)||body.hour<0||body.hour>23)return null;
  return (await pool.query(`UPDATE ${ns}member_push_schedule SET enabled=$1,weekday=$2,hour=$3 WHERE singleton AND EXISTS
    (SELECT 1 FROM public.users WHERE id=$4 AND status='ACTIVE' AND 'SUPER_ADMIN'=ANY(roles))
    RETURNING enabled,weekday,hour,last_run_at AS "lastRunAt",last_accepted AS "lastAccepted",last_candidates AS "lastCandidates"`,[body.enabled,body.weekday,body.hour,actor])).rows[0]??null;
}
// The AI selects among reviewed, localized templates only. Never sends personal
// data to the AI, makes unverified promises, or inserts arbitrary model text.
const general={
  ka:['შედი Master Boy-ის კაბინეტში და ნახე სიახლეები.','განაახლე შენი პროფილი და გაეცანი Master Boy-ის სიახლეებს.'],
  ru:['Зайдите в кабинет Master Boy и проверьте новости.','Обновите свой профиль и ознакомьтесь с новостями Master Boy.'],
  en:['Open your Master Boy cabinet and check for updates.','Refresh your profile and see what is new on Master Boy.']
};
const referral={
  ka:['მოიწვიე ხელოსნები შენი პირადი ბმულით. დეტალები იხილე კაბინეტში.','შედი კაბინეტში და გაუზიარე ხელოსნებს შენი მოწვევის ბმული.'],
  ru:['Пригласите мастеров по своей ссылке. Подробности в кабинете.','Откройте кабинет и поделитесь ссылкой-приглашением с мастерами.'],
  en:['Invite craftsmen with your referral link. See details in your cabinet.','Open your cabinet and share your invitation link with craftsmen.']
};
export const memberPushText=(lang:Language,invite:boolean,choice:number)=>(invite?referral:general)[lang][choice===1?1:0];
type Sender=typeof webpush.sendNotification;
type Choose=()=>Promise<string>;
export async function runMemberWeeklyPush(pool:Pool,choose:Choose,stillAllowed:(id:string)=>boolean,send:Sender=webpush.sendNotification.bind(webpush),now=new Date()){
  // Atomic global claim: no duplicate weekly campaign across restarts or instances.
  // No catch-up outside the designated hour; a failed push cannot be retried as a duplicate.
  const schedule=await memberPushSchedule(pool);
  if(!schedule?.enabled)return 0;
  // Only an atomic claim can start a campaign; the cheap read above avoids
  // unnecessary writer-fence operations on disabled deployments.
  const claim=await pool.query(`UPDATE ${ns}member_push_schedule SET last_run_at=$1,last_accepted=NULL,last_candidates=NULL WHERE singleton AND enabled
    AND weekday=extract(isodow FROM $1::timestamptz AT TIME ZONE 'Asia/Tbilisi')
    AND hour=extract(hour FROM $1::timestamptz AT TIME ZONE 'Asia/Tbilisi')
    AND (last_run_at IS NULL OR last_run_at <= $1::timestamptz-interval '7 days') RETURNING singleton`,[now.toISOString()]);
  if(!claim.rows.length)return 0;
  const {rows}=await pool.query(`SELECT s.endpoint,s.user_id FROM ${ns}member_push_subscriptions s
    JOIN ${ns}member_push_consent c ON c.user_id=s.user_id AND c.enabled
    JOIN public.users u ON u.id=s.user_id WHERE ${eligible} ORDER BY s.endpoint`);
  const finish=async(sent:number)=>{
    await pool.query(`UPDATE ${ns}member_push_schedule SET last_accepted=$2,last_candidates=$3 WHERE singleton AND last_run_at=$1`,[now.toISOString(),sent,rows.length]);
  };
  if(!rows.length){await finish(0);return 0;}
  const choice=await choose().then(t=>t.trim()==='1'?1:0).catch(()=>0);
  let invitable=new Set<string>();
  try{const inviters=await simpleReferralInviters(pool);invitable=new Set(inviters.map(x=>x.craftsmanId));}catch{/* generic messages only */}
  const keys=await staffPushKey(pool);
  let sent=0;
  for(const candidate of rows){
    if(!stillAllowed(candidate.user_id))continue;
    try{await transaction(pool,async c=>{
      // Lock the owner while verifying consent; disabling waits only for the in-flight
      // send and no subsequent send can occur after the change is committed.
      if(!await lockAccount(c,candidate.user_id))return;
      const row=(await c.query(`SELECT s.*,u.roles, (SELECT p.id FROM public.craftsmen p WHERE p.user_id=u.id AND p.id=ANY($3::text[]) LIMIT 1) AS craftsman_id
        FROM ${ns}member_push_subscriptions s JOIN public.users u ON u.id=s.user_id
        JOIN ${ns}member_push_consent p ON p.user_id=u.id AND p.enabled
        WHERE s.endpoint=$1 AND s.user_id=$2 AND EXISTS(SELECT 1 FROM ${ns}member_push_schedule WHERE singleton AND enabled)
        AND NOT EXISTS(SELECT 1 FROM ${ns}push_subscriptions staff WHERE staff.endpoint=s.endpoint) FOR UPDATE OF s`,
        [candidate.endpoint,candidate.user_id,[...invitable]])).rows[0];
      if(!row||!stillAllowed(row.user_id))return;
      const sub=parseStaffPushSubscription(row.subscription);if(!sub||sub.endpoint!==row.endpoint)return;
      let invite=false;
      if(row.craftsman_id&&row.roles.includes('CRAFTSMAN')){
        // The original snapshot narrows work; repeat the live eligibility check
        // immediately before sending invitation copy.
        invite=(await simpleReferralInviters(c)).some(x=>x.craftsmanId===row.craftsman_id);
      }
      const lang:Language=row.lang==='ru'||row.lang==='en'?row.lang:'ka';
      try{
        await send(sub,JSON.stringify({type:'masterboy-member-updates',body:memberPushText(lang,invite,choice)}),{
          TTL:900,timeout:8000,urgency:'normal',topic:'masterboy-member-updates',
          vapidDetails:{subject:'https://master-boy.onrender.com',publicKey:keys.public_key,privateKey:keys.private_key}});
        sent++;
      }catch(e:any){if(e?.statusCode===404||e?.statusCode===410)
        await c.query(`DELETE FROM ${ns}member_push_subscriptions WHERE endpoint=$1 AND user_id=$2`,[row.endpoint,row.user_id]);}
    });}catch{/* One failed recipient must not stop the other recipients. No retry. */}
  }
  await finish(sent);
  return sent;
}
