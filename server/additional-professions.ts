import type { CraftsmanListing } from './types.js';

export const ADDITIONAL_PROFESSION_PRICE_MINOR = 1000;
export const ADDITIONAL_PROFESSION_DAYS = 180;
export const DAY_MS = 86_400_000;

export function additionalProfessionListing(row: any): CraftsmanListing {
  const iso = (value: any) => new Date(value).toISOString();
  return { id: row.id, craftsmanId: row.craftsman_id, cityId: row.city_id, professionId: row.profession_id,
    status: row.status, startsAt: iso(row.starts_at), expiresAt: iso(row.expires_at),
    lastPaymentId: row.last_payment_id, createdAt: iso(row.created_at), updatedAt: iso(row.updated_at) };
}

// The existing deployment fence and payment transaction own these writes.
// No public Data API access, extra account, or second payment integration.
export async function hasAdditionalProfessionTable(sql: { query: (...args: any[]) => Promise<any> }): Promise<boolean> {
  return !!(await sql.query("SELECT to_regclass('public.craftsman_additional_professions') AS relation")).rows[0]?.relation;
}
