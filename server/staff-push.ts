import * as webpush from 'web-push';
import type {PushSubscription} from 'web-push';
import type {Pool} from 'pg';
import type {Language} from './types.js';

const allowedPushHosts = new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','push.services.mozilla.com','web.push.apple.com']);
export function parseStaffPushEndpoint(value: unknown): string | null {
  if(typeof value!=='string'||value.length>2048||value!==value.trim())return null;
  try {
    const u=new URL(value);
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash
      && u.pathname.length>1 && (allowedPushHosts.has(u.hostname)||u.hostname.endsWith('.push.apple.com')) ? u.href : null;
  } catch { return null; }
}

export function parseStaffPushSubscription(value: any): PushSubscription|null {
  const endpoint=parseStaffPushEndpoint(value?.endpoint);
  const dh=value?.keys?.p256dh,auth=value?.keys?.auth;
  if(!endpoint||typeof dh!=='string'||typeof auth!=='string'||!/^B[A-Za-z0-9_-]{86}$/.test(dh)||!/^[A-Za-z0-9_-]{22}$/.test(auth))return null;
  return {endpoint,keys:{p256dh:dh,auth}};
}

const staff = "u.status='ACTIVE' AND u.roles && ARRAY['ADMIN','SUPER_ADMIN']::public.user_role[]";
const opposite = "(CASE WHEN 'SUPER_ADMIN'=ANY(u.roles) THEN m.sender_name ~ '^[0-9]{6}$' ELSE m.sender_name='Master boy' END)";
export async function staffPushKey(pool:Pool) {
  const existing=await pool.query('SELECT public_key,private_key FROM masterboy_staff.push_key WHERE singleton');
  if(existing.rows[0])return existing.rows[0] as {public_key:string;private_key:string};
  const key=webpush.generateVAPIDKeys();
  await pool.query('INSERT INTO masterboy_staff.push_key(singleton,public_key,private_key) VALUES(true,$1,$2) ON CONFLICT DO NOTHING',[key.publicKey,key.privateKey]);
  return (await pool.query('SELECT public_key,private_key FROM masterboy_staff.push_key WHERE singleton')).rows[0] as {public_key:string;private_key:string};
}

export async function registerStaffPush(pool:Pool,userId:string,subscription:PushSubscription,lang:Language) {
  const c=await pool.connect();
  try{
    await c.query('BEGIN');
    const user=await c.query(`SELECT id FROM public.users u WHERE u.id=$1 AND ${staff}`,[userId]);
    if(!user.rows[0]){await c.query('ROLLBACK');return false;}
    // A shared browser's subscription must belong to its newest verified staff account.
    await c.query(`INSERT INTO masterboy_staff.push_subscriptions(endpoint,user_id,subscription,lang) VALUES($1,$2,$3::jsonb,$4)
      ON CONFLICT(endpoint) DO UPDATE SET user_id=EXCLUDED.user_id, subscription=EXCLUDED.subscription, lang=EXCLUDED.lang, refreshed_at=now()`,[subscription.endpoint,userId,JSON.stringify(subscription),lang]);
    await c.query(`DELETE FROM masterboy_staff.push_subscriptions WHERE user_id=$1 AND endpoint IN (
      SELECT endpoint FROM masterboy_staff.push_subscriptions WHERE user_id=$1 ORDER BY refreshed_at DESC,endpoint OFFSET 6)`,[userId]);
    await c.query('COMMIT');return true;
  }catch(error){await c.query('ROLLBACK');throw error;}finally{c.release();}
}

export async function staffUnread(pool:Pool,userId:string):Promise<boolean|null> {
  const {rows}=await pool.query(`SELECT EXISTS (
    SELECT 1 FROM masterboy_staff.messages m WHERE m.id>COALESCE(r.last_read_id,0)
      AND m.created_at>now()-interval '72 hours' AND ${opposite}
    ) AS unread FROM public.users u LEFT JOIN masterboy_staff.push_read r ON r.user_id=u.id
    WHERE u.id=$1 AND ${staff}`,[userId]);
  return rows[0]?.unread ?? null;
}
export async function markStaffRead(pool:Pool,userId:string,id:string) {
  // Only a real currently retained message can move the cursor. Never skip a concurrent message.
  await pool.query(`INSERT INTO masterboy_staff.push_read AS r(user_id,last_read_id)
    SELECT u.id,m.id FROM public.users u JOIN masterboy_staff.messages m ON m.id=$2 WHERE u.id=$1 AND ${staff}
    ON CONFLICT(user_id) DO UPDATE SET last_read_id=greatest(r.last_read_id,EXCLUDED.last_read_id)`,[userId,id]);
}

const notificationBody = {
  ka:'ახალი შეტყობინებაა ადმინისტრატორების საერთო ჩატში.',
  ru:'Новое сообщение в общем чате администраторов.',
  en:'There is a new message in the administrator group chat.',
};
type Sender = typeof webpush.sendNotification;
export async function notifyStaffChat(pool:Pool,actorId:string,messageId:string,send:Sender=webpush.sendNotification.bind(webpush)) {
  const {rows}=await pool.query(`SELECT s.endpoint,s.user_id,s.subscription,s.lang FROM masterboy_staff.push_subscriptions s
    JOIN public.users u ON u.id=s.user_id
    JOIN public.users author ON author.id=$1 AND author.status='ACTIVE'
    JOIN masterboy_staff.messages m ON m.id=$2 AND m.created_at>now()-interval '5 minutes'
    LEFT JOIN masterboy_staff.push_read seen ON seen.user_id=u.id
    WHERE s.user_id<>author.id AND ${staff} AND m.id>COALESCE(seen.last_read_id,0)
      AND (CASE WHEN 'SUPER_ADMIN'=ANY(author.roles) AND m.sender_name='Master boy'
        THEN 'ADMIN'=ANY(u.roles) AND NOT ('SUPER_ADMIN'=ANY(u.roles))
        ELSE 'ADMIN'=ANY(author.roles) AND NOT ('SUPER_ADMIN'=ANY(author.roles))
          AND m.sender_name ~ '^[0-9]{6}$' AND 'SUPER_ADMIN'=ANY(u.roles) END)
    ORDER BY s.endpoint`,[actorId,messageId]);
  if(!rows.length)return;
  const keys=await staffPushKey(pool);
  for(let i=0;i<rows.length;i+=8) {
    await Promise.all(rows.slice(i,i+8).map(async row=>{
      const subscription=parseStaffPushSubscription(row.subscription);
      if(!subscription||subscription.endpoint!==row.endpoint)return;
      const lang:Language=row.lang==='en'||row.lang==='ru'?row.lang:'ka';
      try {
        // No message contents, account names, tokens or private links leave Master Boy.
        await send(subscription,JSON.stringify({type:'masterboy-staff-chat',body:notificationBody[lang]}),{
          TTL:900,timeout:8000,urgency:'normal',topic:'masterboy-staff-chat',
          vapidDetails:{subject:'https://master-boy.onrender.com',publicKey:keys.public_key,privateKey:keys.private_key},
        });
      } catch(error:any) {
        if(error?.statusCode===404||error?.statusCode===410)
          await pool.query('DELETE FROM masterboy_staff.push_subscriptions WHERE endpoint=$1 AND user_id=$2 AND subscription=$3::jsonb',[row.endpoint,row.user_id,JSON.stringify(row.subscription)]);
      }
    }));
  }
}
