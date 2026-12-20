import {randomUUID} from 'node:crypto';
import type { PoolClient } from 'pg';

export class RegistrationTariffError extends Error {
  constructor(public code: string, public status: number) { super(code); }
}

export const MAX_TARIFF_MINOR = 2147483647;
type Scope = { cityId: string | null; professionId: string | null };
export type RegistrationTariff = Scope & { amountMinor: number };
type Sql = Pick<PoolClient, 'query'>;
const key = (cityId: string | null, professionId: string | null) => JSON.stringify([cityId, professionId]);
const validAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_TARIFF_MINOR;

export function registrationTariffAmount(defaultAmount: number, tariffs: Record<string, number>, cityId: string | null, professionId: string | null) {
  const keys = [
    ...(cityId && professionId ? [key(cityId, professionId)] : []),
    ...(cityId ? [key(cityId, null)] : []),
    ...(professionId ? [key(null, professionId)] : []),
  ];
  const amount = keys.map(k => tariffs[k]).find(v => v !== undefined) ?? defaultAmount;
  if (!validAmount(amount)) throw new RegistrationTariffError('REGISTRATION_PRICE_UNAVAILABLE', 503);
  return amount;
}

export async function readRegistrationTariffs(sql: Sql, lock: 'read' | 'share' | 'update' = 'read') {
  // Read only columns granted to masterboy_app. A whole-row projection would
  // also require access to legacy secret columns, which must stay inaccessible.
  const column = await sql.query(`SELECT 1 FROM pg_catalog.pg_attribute
    WHERE attrelid='public.system_config'::regclass AND attname='registration_tariffs' AND NOT attisdropped`);
  const tariffs = column.rows.length ? 'registration_tariffs' : "'{}'::jsonb";
  const row = (await sql.query(`SELECT standard_listing_price_minor, config_locked, lock_expires_at,
    ${tariffs} AS tariffs FROM public.system_config WHERE id='global_config'`
    + (lock === 'share' ? ' FOR SHARE' : lock === 'update' ? ' FOR UPDATE' : ''))).rows[0];
  if (!row || row.standard_listing_price_minor == null) return null;
  return { amountMinor: Number(row.standard_listing_price_minor), tariffs: (row.tariffs ?? {}) as Record<string, number>,
    locked: row.config_locked && row.lock_expires_at && new Date(row.lock_expires_at).getTime() > Date.now() };
}

export function listRegistrationTariffs(tariffs: Record<string, number>): RegistrationTariff[] {
  return Object.entries(tariffs).map(([scope, amountMinor]) => {
    const [cityId, professionId] = JSON.parse(scope) as [string | null, string | null];
    return { cityId, professionId, amountMinor };
  });
}

export async function assertRegistrationTariff(sql: Sql, cityId: string, professionId: string, expected: number, guided = false) {
  const config = await readRegistrationTariffs(sql, 'share');
  if (!config && process.env.NODE_ENV === 'production') throw new RegistrationTariffError('REGISTRATION_PRICE_UNAVAILABLE', 503);
  if (config && registrationTariffAmount(config.amountMinor, config.tariffs, cityId, professionId) !== expected) {
    throw new RegistrationTariffError(guided ? 'GUIDED_REGISTRATION_PRICE_CHANGED' : 'REGISTRATION_PRICE_CHANGED', 409);
  }
}

export async function writeRegistrationTariff(sql: Sql, scope: Scope, amountMinor: number | null, actorId: string, replaceAll = false) {
  const config = await readRegistrationTariffs(sql, 'update');
  if (!config) throw new RegistrationTariffError('REGISTRATION_PRICE_UNAVAILABLE', 503);
  if (config.locked) throw new RegistrationTariffError('CONFIG_LOCKED', 423);
  const scopeKey = key(scope.cityId, scope.professionId);
  const universal = !scope.cityId && !scope.professionId;
  if (universal) {
    if (!validAmount(amountMinor)) throw new RegistrationTariffError('VALIDATION_FAILED',422);
    if (Object.keys(config.tariffs).length && !replaceAll) {
      throw new RegistrationTariffError('REGISTRATION_TARIFF_REPLACEMENT_CONFIRMATION',409);
    }
    await sql.query(`UPDATE public.system_config SET standard_listing_price_minor=$1,
      registration_tariffs='{}'::jsonb,updated_at=now() WHERE id='global_config'`,[amountMinor]);
  } else {
    await sql.query(`UPDATE public.system_config SET registration_tariffs=
      CASE WHEN $2::integer IS NULL THEN registration_tariffs - ($1::text)
        ELSE jsonb_set(registration_tariffs, ARRAY[$1::text], to_jsonb($2::integer)) END
      WHERE id='global_config'`, [scopeKey, amountMinor]);
  }
  await sql.query(`INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,metadata,created_at)
    VALUES($1,'USER',$2,'UPDATE_REGISTRATION_TARIFF','SYSTEM','global_config',$3::jsonb,now())`,
    [`registration-tariff-${randomUUID()}`, actorId, JSON.stringify({...scope, previousAmountMinor: universal ? config.amountMinor : config.tariffs[scopeKey] ?? null, ...(universal?{replacedOverrides:listRegistrationTariffs(config.tariffs)}:{}), amountMinor})]);
  return {...scope, amountMinor};
}
