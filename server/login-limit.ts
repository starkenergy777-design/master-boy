import { createHmac, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';

export const LOGIN_WINDOW_MS = 15 * 60_000;
const MAX_BUCKETS = 4_096;
type Bucket = [string, number, number];
type State = { key: string; buckets: Bucket[] };

export function countLoginAttempt(previous: unknown, phone: string, ip: string, now: number): { state: State; retryAfter: number } {
  const input = previous as Partial<State> | undefined;
  const key = typeof input?.key === 'string' && /^[a-f0-9]{64}$/.test(input.key) ? input.key : randomBytes(32).toString('hex');
  const buckets = new Map<string, Bucket>();
  for (const entry of (Array.isArray(input?.buckets) ? input.buckets.slice(0, MAX_BUCKETS) : [])) {
    const [id, count, reset] = Array.isArray(entry) ? entry : [];
    if (typeof id === 'string' && /^[a-f0-9]{32}$/.test(id) && typeof count === 'number' && Number.isSafeInteger(count) && count > 0 &&
        typeof reset === 'number' && Number.isSafeInteger(reset) && reset > now && reset <= now + LOGIN_WINDOW_MS) buckets.set(id, [id, count, reset]);
  }
  const digest = (scope: string, text: string) => createHmac('sha256', Buffer.from(key, 'hex')).update(scope + '\0' + text).digest('hex').slice(0, 32);
  const limits: Array<[string, number]> = [[digest('ip', ip), 60], [digest('phone', phone), 20], [digest('pair', JSON.stringify([ip, phone])), 10]];
  const blocked = Math.max(0, ...limits.map(([id, limit]) => (buckets.get(id)?.[1] ?? 0) >= limit ? buckets.get(id)![2] - now : 0));
  if (blocked || buckets.size + limits.filter(([id]) => !buckets.has(id)).length > MAX_BUCKETS) {
    return {state: {key, buckets: [...buckets.values()]}, retryAfter: blocked ? Math.ceil(blocked / 1000) : 60};
  }
  for (const [id] of limits) {
    const bucket = buckets.get(id);
    buckets.set(id, [id, (bucket?.[1] ?? 0) + 1, bucket?.[2] ?? now + LOGIN_WINDOW_MS]);
  }
  return {state: {key, buckets: [...buckets.values()]}, retryAfter: 0};
}

export async function reserveDurableLoginAttempt(pool: Pool, phone: string, ip: string): Promise<number> {
  // One private row, atomically reserved across process restarts and the Render
  // handoff. Merge just this field so OTP budgets and admin settings survive.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '3000ms'");
    await client.query("INSERT INTO public.server_secrets(secret_name,secret_value) VALUES('provider_config','{}'::jsonb) ON CONFLICT DO NOTHING");
    const result = await client.query("SELECT secret_value->'loginRateBudget' AS budget FROM public.server_secrets WHERE secret_name='provider_config' FOR UPDATE");
    const state = countLoginAttempt(result.rows[0]?.budget, phone, ip, Date.now());
    if (!state.retryAfter) await client.query(`
      UPDATE public.server_secrets SET secret_value=jsonb_set(COALESCE(secret_value,'{}'::jsonb),'{loginRateBudget}',$1::jsonb)
      WHERE secret_name='provider_config'`, [JSON.stringify(state.state)]);
    await client.query('COMMIT');
    return state.retryAfter;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
