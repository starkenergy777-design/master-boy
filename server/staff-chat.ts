import type { Pool, PoolClient } from 'pg';

export class StaffChatAccessError extends Error {}
export class StaffChatConflictError extends Error {}
export interface StaffChatMessage { id: string; senderName: string; body: string; createdAt: string }
export interface StaffChatWindow { cycle: string; resetAt: string; serverNow: string }
export interface StaffChatPage extends StaffChatWindow { selfName: string; messages: StaffChatMessage[]; hasMore: boolean }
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

export async function readStaffChat(database: Pool, userId: string, after?: string, before?: string): Promise<StaffChatPage> {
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
    await client.query('COMMIT');
    return { ...window, selfName, messages: (forward ? rows : rows.reverse()).map(message), hasMore: result.rows.length > 50 };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function writeStaffChat(database: Pool, userId: string, body: string, requestId: string): Promise<StaffChatMessage & StaffChatWindow> {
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
    return { ...message(row), ...window };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
