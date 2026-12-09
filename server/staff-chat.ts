import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

export class StaffChatAccessError extends Error {}
export class StaffChatConflictError extends Error {}
export interface StaffChatMessage { id: string; senderName: string; body: string; createdAt: string }
export interface StaffChatWindow { cycle: string; resetAt: string; serverNow: string }
export interface StaffChatAdministrator { code: string; phone: string; online: boolean; lastCabinetAt: string | null }
export interface StaffChatPage extends StaffChatWindow { selfName: string; messages: StaffChatMessage[]; hasMore: boolean; administrators?: StaffChatAdministrator[] }
type JarvisRole = 'ADMIN' | 'SUPER_ADMIN';
export interface JarvisInvocation { actorId:string; actorRole:JarvisRole; triggerId:string; requestId:string; cycle:string }
export interface JarvisConversation { question:string; messages:StaffChatMessage[] }
const iso = (value: any) => value instanceof Date ? value.toISOString() : String(value);

async function rotateStaffChat(client: PoolClient): Promise<StaffChatWindow> {
  // The existing guard takes the deployment lock before the retention row lock.
  // All readers, senders and background cleanup use the same transaction order.
  const locked = await client.query('SELECT cycle,reset_at,clock_timestamp() AS now, reset_at<=clock_timestamp() AS due FROM masterboy_staff.retention WHERE singleton=true FOR UPDATE');
  const row = locked.rows[0];
  if (!row) throw new Error('Staff chat retention is not configured');
  if (row.due) {
    // Hard delete the whole room; do not archive bodies or create deletion/audit copies.
    await client.query('DELETE FROM masterboy_staff.messages');
    const result = await client.query(`WITH moment AS (SELECT clock_timestamp() AS now)
      UPDATE masterboy_staff.retention SET
      cycle=cycle+floor(extract(epoch FROM (moment.now-reset_at))/259200)::bigint+1,
      reset_at=reset_at+(floor(extract(epoch FROM (moment.now-reset_at))/259200)+1)*interval '72 hours'
      FROM moment WHERE singleton=true RETURNING cycle,reset_at,moment.now`);
    return { cycle: String(result.rows[0].cycle), resetAt: iso(result.rows[0].reset_at), serverNow: iso(result.rows[0].now) };
  }
  return { cycle: String(row.cycle), resetAt: iso(row.reset_at), serverNow: iso(row.now) };
}

export async function cleanupStaffChat(database: Pool): Promise<StaffChatWindow> {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const window = await rotateStaffChat(client);
    await client.query('COMMIT');
    return window;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

async function identity(database: Pool | PoolClient, userId: string, lock = false): Promise<string> {
  // The existing deployment guard acquires its writer lock before this row lock.
  // Account deletion/status changes cannot race a message commit.
  const result = await database.query(
    `SELECT CASE WHEN 'SUPER_ADMIN'=ANY(u.roles) THEN 'Master boy' ELSE a.code END AS name
       FROM public.users u LEFT JOIN masterboy_staff.aliases a ON a.user_id=u.id
       WHERE u.id=$1 AND u.status='ACTIVE' AND (u.roles && ARRAY['ADMIN','SUPER_ADMIN']::public.user_role[])
       ${lock ? 'FOR NO KEY UPDATE OF u' : ''}`, [userId]);
  if (!result.rows[0]?.name) throw new StaffChatAccessError();
  return result.rows[0].name;
}
const message = (row: any): StaffChatMessage => ({
  id: String(row.id), senderName: row.sender_name, body: row.body,
  createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
});

export async function readStaffChat(database: Pool, userId: string, after?: string, before?: string, onlineUsers: ReadonlySet<string> = new Set()): Promise<StaffChatPage> {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const window = await rotateStaffChat(client);
    const selfName = await identity(client, userId);
    const forward = !!after;
    const result = await client.query(
      `SELECT id,sender_name,body,created_at FROM masterboy_staff.messages
         ${after ? 'WHERE id > $1' : before ? 'WHERE id < $1' : ''}
         ORDER BY id ${forward ? 'ASC' : 'DESC'} LIMIT 51`, after || before ? [after || before] : []);
    const rows = result.rows.slice(0, 50);
    // The persisted identity determines access, never a client role flag/header.
    // Deleted accounts lose their alias link and cannot expose an old phone.
    const administrators = selfName === 'Master boy' ? (await client.query(
      `SELECT a.code,u.id,u.phone,u.status,activity.last_seen_at FROM masterboy_staff.aliases a
         JOIN public.users u ON u.id=a.user_id
         LEFT JOIN masterboy_staff.cabinet_last_seen activity ON activity.user_id=u.id
         WHERE 'ADMIN'=ANY(u.roles) AND NOT ('SUPER_ADMIN'=ANY(u.roles)) AND u.status<>'DELETED'
         ORDER BY a.code`)).rows.map(row => ({ code: row.code, phone: row.phone, online: row.status === 'ACTIVE' && onlineUsers.has(row.id), lastCabinetAt: row.last_seen_at == null ? null : iso(row.last_seen_at) })) : undefined;
    await client.query('COMMIT');
    return { ...window, selfName, messages: (forward ? rows : rows.reverse()).map(message), hasMore: result.rows.length > 50,
      ...(administrators ? { administrators } : {}) };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function recordStaffCabinetVisit(database: Pool, userId: string): Promise<void> {
  await database.query(
    `INSERT INTO masterboy_staff.cabinet_last_seen AS activity(user_id,last_seen_at)
       SELECT id,clock_timestamp() FROM public.users
       WHERE id=$1 AND status='ACTIVE' AND 'ADMIN'=ANY(roles) AND NOT ('SUPER_ADMIN'=ANY(roles))
       ON CONFLICT(user_id) DO UPDATE SET last_seen_at=EXCLUDED.last_seen_at
       WHERE activity.last_seen_at < EXCLUDED.last_seen_at - interval '10 seconds'`, [userId]);
}

export async function writeStaffChat(database: Pool, userId: string, body: string, requestId: string): Promise<StaffChatMessage & StaffChatWindow & {createdNew:boolean}> {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const window = await rotateStaffChat(client);
    const senderName = await identity(client, userId, true);
    const inserted = await client.query(
      `INSERT INTO masterboy_staff.messages(sender_name,request_id,body) VALUES($1,$2,$3)
         ON CONFLICT(sender_name,request_id) DO NOTHING RETURNING id,sender_name,body,created_at`,
      [senderName, requestId, body]);
    const row = inserted.rows[0] || (await client.query(
      'SELECT id,sender_name,body,created_at FROM masterboy_staff.messages WHERE sender_name=$1 AND request_id=$2',
      [senderName, requestId])).rows[0];
    if (!row || row.body !== body) throw new StaffChatConflictError();
    await client.query('COMMIT');
    return { ...message(row), ...window, createdNew: !!inserted.rows[0] };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

async function jarvisTrigger(client: PoolClient, invocation: JarvisInvocation): Promise<any | null> {
  const sender = await identity(client, invocation.actorId, true);
  const role = sender === 'Master boy' ? 'SUPER_ADMIN' : 'ADMIN';
  if (role !== invocation.actorRole) throw new StaffChatAccessError();
  const source = await client.query(
    'SELECT id,sender_name,body,created_at FROM masterboy_staff.messages WHERE id=$1 AND request_id=$2 AND sender_name=$3',
    [invocation.triggerId, invocation.requestId, sender]);
  return source.rows[0] || null;
}

export function jarvisReplyKey(invocation: JarvisInvocation): string {
  if (invocation.actorRole === 'SUPER_ADMIN') return invocation.requestId;
  // Ordinary callers choose their message request ID, not the bot reply key.
  // Distinct invocation messages cannot suppress or impersonate each other's replies.
  const hex = createHash('sha256').update(`staff-jarvis-admin:${invocation.cycle}:${invocation.triggerId}`).digest('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-8${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
}

export async function readJarvisConversation(database: Pool, invocation: JarvisInvocation): Promise<JarvisConversation|null> {
  const client=await database.connect();
  try {
    await client.query('BEGIN');
    const window=await rotateStaffChat(client);
    if(window.cycle!==invocation.cycle){await client.query('COMMIT');return null;}
    const source=await jarvisTrigger(client,invocation);
    const existing=await client.query("SELECT id FROM masterboy_staff.messages WHERE sender_name='jarvis' AND request_id=$1",[jarvisReplyKey(invocation)]);
    if(!source||existing.rows.length){await client.query('COMMIT');return null;}
    // Read the whole retained conversation through the invoking message, not
    // merely the 50-message page currently visible in a browser.
    const messages=invocation.actorRole==='SUPER_ADMIN'
      ? (await client.query('SELECT id,sender_name,body,created_at FROM masterboy_staff.messages WHERE id<=$1 ORDER BY id',[invocation.triggerId])).rows.map(message)
      : [];
    await client.query('COMMIT');
    return {question:source.body,messages};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

export async function writeJarvisReply(database: Pool, invocation: JarvisInvocation, body:string): Promise<StaffChatMessage|null> {
  const client=await database.connect();
  try {
    await client.query('BEGIN');
    const window=await rotateStaffChat(client);
    if(window.cycle!==invocation.cycle||!await jarvisTrigger(client,invocation)){await client.query('COMMIT');return null;}
    const inserted=await client.query(`INSERT INTO masterboy_staff.messages(sender_name,request_id,body) VALUES('jarvis',$1,$2)
      ON CONFLICT(sender_name,request_id) DO NOTHING RETURNING id,sender_name,body,created_at`,[jarvisReplyKey(invocation),body]);
    await client.query('COMMIT');
    return inserted.rows[0]?message(inserted.rows[0]):null;
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
