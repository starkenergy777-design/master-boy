import type { Pool } from 'pg';

export async function recordCraftsmanVisit(database: Pool, craftsmanId: string, userId: string): Promise<void> {
  await database.query(
    `INSERT INTO masterboy_staff.craftsman_last_seen AS activity(craftsman_id,last_seen_at)
     SELECT c.id, clock_timestamp() FROM public.craftsmen c JOIN public.users u ON u.id=c.user_id
     WHERE c.id=$1 AND u.id=$2 AND u.status='ACTIVE'
       AND c.status NOT IN ('BLOCKED','DELETED','PURGED')
       AND 'CRAFTSMAN'=ANY(u.roles) AND NOT ('ADMIN'=ANY(u.roles) OR 'SUPER_ADMIN'=ANY(u.roles))
     ON CONFLICT(craftsman_id) DO UPDATE SET last_seen_at=EXCLUDED.last_seen_at
     WHERE activity.last_seen_at < EXCLUDED.last_seen_at - interval '10 seconds'`, [craftsmanId,userId]);
}

export async function readCraftsmanVisits(database: Pool, ids: string[]) {
  const result = await database.query<{id:string;last_seen_at:Date|null}>(
    `SELECT c.id,activity.last_seen_at FROM public.craftsmen c
       LEFT JOIN masterboy_staff.craftsman_last_seen activity ON activity.craftsman_id=c.id
       WHERE c.id=ANY($1::varchar[]) AND c.status NOT IN ('DELETED','PURGED')`, [ids]);
  return result.rows.map(row=>({id:row.id,lastSeenAt:row.last_seen_at==null?null:new Date(row.last_seen_at).toISOString()}));
}
