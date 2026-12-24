import type { Pool, PoolClient } from 'pg';
import {coordinatesFromMapsLink} from './mapsLocation.js';
import {isRestaurantBusinessKind,restaurantBusinessKind,type RestaurantBusinessKind} from './business-kind.js';

export interface RestaurantInput {
  businessKind?: RestaurantBusinessKind | null;
  cityId: string;
  name: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  description: string;
}
export interface DishInput {
  name: string;
  description: string;
  priceTetri: number;
  isAvailable: boolean;
  displayOrder: number;
}

export class RestaurantOwnerError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
    this.name = 'RestaurantOwnerError';
  }
}
const badInput = (code: string): never => { throw new RestaurantOwnerError(400, code); };
const validId = /^[A-Za-z0-9_-]{1,64}$/;
const controls = /[\u0000-\u001F\u007F]/u;
const text = (raw: unknown, min: number, max: number, multiline = false) => {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  return value.length >= min && value.length <= max && !(multiline ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u : controls).test(value) ? value : null;
};

export {coordinatesFromMapsLink} from './mapsLocation.js';
export function parseRestaurantInput(raw: unknown): RestaurantInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return badInput('INVALID_RESTAURANT');
  const data = raw as Record<string, unknown>;
  const { cityId, businessKind } = data;
  if (businessKind !== undefined && businessKind !== null && !isRestaurantBusinessKind(businessKind)) return badInput('INVALID_RESTAURANT_BUSINESS_KIND');
  const name = text(data.name, 1, 160);
  const address = text(data.address, 1, 300);
  const phone = typeof data.phone === 'string' && data.phone.length <= 32 ? data.phone.trim().replace(/[ ().-]/gu, '') : '';
  const description = text(data.description ?? '', 0, 2_000, true);
  if (typeof cityId !== 'string' || !validId.test(cityId) || !name || !address ||
      !/^\+?[0-9]{7,15}$/u.test(phone) || description === null) return badInput('INVALID_RESTAURANT');
  const coords = data.latitude === undefined && data.longitude === undefined
    ? coordinatesFromMapsLink(data.mapsUrl)
    : [data.latitude, data.longitude];
  if (!coords) return badInput('INVALID_RESTAURANT_LOCATION');
  const [latitude, longitude] = coords;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return badInput('INVALID_RESTAURANT_LOCATION');
  return { cityId, name, address, phone, latitude, longitude, description, ...(businessKind!==undefined?{businessKind}: {}) };
}

export function parseDishInput(raw: unknown): DishInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return badInput('INVALID_RESTAURANT_DISH');
  const data = raw as Record<string, unknown>;
  const name = text(data.name, 1, 160);
  const description = text(data.description ?? '', 0, 1000, true);
  const { priceTetri } = data;
  const isAvailable = data.isAvailable ?? true;
  const displayOrder = data.displayOrder ?? 0;
  if (!name || description === null || typeof priceTetri !== 'number' || !Number.isInteger(priceTetri) ||
      priceTetri < 0 || priceTetri > 2147483647 || typeof isAvailable !== 'boolean' ||
      typeof displayOrder !== 'number' || !Number.isInteger(displayOrder) || displayOrder < 0 || displayOrder > 2147483647) {
    return badInput('INVALID_RESTAURANT_DISH');
  }
  return { name, description, priceTetri, isAvailable, displayOrder };
}

const toRestaurant = (row: Record<string, any>) => ({
  id: row.id as string, cityId: row.city_id as string, name: row.name as string, address: row.address as string,
  phone: row.phone as string, latitude: Number(row.latitude), longitude: Number(row.longitude),
  description: row.description as string, businessKind:restaurantBusinessKind(row.business_kind), status: row.status as 'DRAFT' | 'ACTIVE' | 'BLOCKED',
});
const toDish = (row: Record<string, any>) => ({
  id: row.id as string, name: row.name as string, description: row.description as string,
  priceTetri: row.price_tetri as number, isAvailable: row.is_available as boolean,
  displayOrder: row.display_order as number, photoObjectKey: row.photo_object_key as string | null,
});
const venueFields = 'id,city_id,name,address,phone,latitude,longitude,description,status,business_kind';
const dishFields = 'id,name,description,price_tetri,is_available,display_order,photo_object_key';

async function transaction<T>(pool: Pool, userId: string, work: (client: PoolClient) => Promise<T>, scope: 'owner' | 'staff' = 'owner') {
  if (!validId.test(userId)) return badInput('INVALID_RESTAURANT_OWNER_ID');
  const client = await pool.connect();
  try {
    // The existing production pool initializes its deployment fence on exact BEGIN.
    await client.query('BEGIN');
    await client.query('SELECT set_config($1, $2, true)', [`masterboy.restaurant_${scope}_id`, userId]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function checkOwner(client: PoolClient, userId: string) {
  // Hold the account row through the transaction so a concurrently revoked or
  // disabled account cannot continue a separate catalog write.
  const result = await client.query(`SELECT id FROM public.users WHERE id = $1 AND status = 'ACTIVE'
    AND 'RESTAURANT_OWNER' = ANY(roles) FOR NO KEY UPDATE`, [userId]);
  if (!result.rows.length) throw new RestaurantOwnerError(403, 'RESTAURANT_OWNER_REQUIRED');
}
const venueArgs = (venue: RestaurantInput) =>
  [venue.cityId, venue.name, venue.address, venue.phone, venue.latitude, venue.longitude, venue.description];

export async function registerRestaurantOwner(
  pool: Pool,
  identity: { userId: string; restaurantId: string; accountPhone: string; passwordHash: string },
  input: RestaurantInput,
) {
  if (!validId.test(identity.restaurantId)) return badInput('INVALID_RESTAURANT_ID');
  const venue = parseRestaurantInput(input);
  if (!/^\+?[0-9]{7,15}$/u.test(identity.accountPhone) || typeof identity.passwordHash !== 'string' ||
      !identity.passwordHash || identity.passwordHash.length > 255) return badInput('INVALID_RESTAURANT_ACCOUNT');
  return transaction(pool, identity.userId, client => insertRestaurantOwner(client,identity,venue));
}

export async function insertRestaurantOwner(
 client:PoolClient, identity:{userId:string;restaurantId:string;accountPhone:string;passwordHash:string}, venue:RestaurantInput,
){
  await client.query("SELECT set_config('masterboy.restaurant_owner_id',$1,true)",[identity.userId]);
    const result = await client.query(`INSERT INTO public.users (id,phone,password_hash,roles)
        VALUES ($1,$2,$3,ARRAY['RESTAURANT_OWNER']::public.user_role[])
        ON CONFLICT (phone) DO NOTHING RETURNING created_at`, [identity.userId, identity.accountPhone, identity.passwordHash]);
    if (!result.rows.length) throw new RestaurantOwnerError(409, 'PHONE_ALREADY_ASSIGNED');
    const restaurant = await client.query(`INSERT INTO public.restaurants
      (id,owner_user_id,city_id,name,address,phone,latitude,longitude,description,business_kind)
      SELECT $1,$2,c.id,$4,$5,$6,$7,$8,$9,$10 FROM public.cities c WHERE c.id = $3 AND c.is_active
      RETURNING ${venueFields}`, [identity.restaurantId, identity.userId, ...venueArgs(venue), restaurantBusinessKind(venue.businessKind)]);
    if (!restaurant.rows.length) return badInput('INVALID_RESTAURANT_CITY');
    return { restaurant: toRestaurant(restaurant.rows[0]), createdAt: new Date(result.rows[0].created_at).toISOString() };
}


async function ownerVenue(client: PoolClient, userId: string, lock = false) {
  await checkOwner(client, userId);
  const result = await client.query(`SELECT ${venueFields} FROM public.restaurants
    WHERE owner_user_id = $1${lock ? " AND status IN ('DRAFT','ACTIVE') FOR NO KEY UPDATE" : ''}`, [userId]);
  if (!result.rows.length) throw new RestaurantOwnerError(lock ? 403 : 404, lock ? 'RESTAURANT_NOT_EDITABLE' : 'RESTAURANT_NOT_FOUND');
  return toRestaurant(result.rows[0]);
}

export function getOwnedRestaurant(pool: Pool, userId: string) {
  return transaction(pool, userId, client => ownerVenue(client, userId));
}
export function updateOwnedRestaurant(pool: Pool, userId: string, input: RestaurantInput) {
  const venue = parseRestaurantInput(input);
  return transaction(pool, userId, async client => {
    const old = await ownerVenue(client, userId, true);
    // Activation is reviewed for one city. Reclassification must not move a
    // booked TOP 15 place, pending order, or active listing invisibly.
    if (old.status === 'ACTIVE' && old.cityId !== venue.cityId) {
      throw new RestaurantOwnerError(409, 'REVIEW_REQUIRED_TO_CHANGE_RESTAURANT_CITY');
    }
    const result = await client.query(`UPDATE public.restaurants r SET
      city_id = c.id, name = $3, address = $4, phone = $5, latitude = $6, longitude = $7, description = $8, business_kind = COALESCE($9,r.business_kind),
      updated_at = NOW() FROM public.cities c
      WHERE r.id = $1 AND c.id = $2 AND c.is_active RETURNING r.id,r.city_id,r.name,r.address,r.phone,
      r.latitude,r.longitude,r.description,r.status,r.business_kind`, [old.id, ...venueArgs(venue), restaurantBusinessKind(venue.businessKind)]);
    if (!result.rows.length) return badInput('INVALID_RESTAURANT_CITY');
    return toRestaurant(result.rows[0]);
  });
}
export function listOwnedDishes(pool: Pool, userId: string) {
  return transaction(pool, userId, async client => {
    const venue = await ownerVenue(client, userId);
    const result = await client.query(`SELECT ${dishFields} FROM public.restaurant_dishes
      WHERE restaurant_id = $1 ORDER BY display_order,id LIMIT 50`, [venue.id]);
    return result.rows.map(toDish);
  });
}
const dishArgs = (dish: DishInput) => [dish.name, dish.description, dish.priceTetri, dish.isAvailable, dish.displayOrder];
function validDishId(dishId: string) { if (!validId.test(dishId)) return badInput('INVALID_RESTAURANT_DISH_ID'); }
export function createOwnedDish(pool: Pool, userId: string, dishId: string, input: DishInput) {
  validDishId(dishId);
  const dish = parseDishInput(input);
  return transaction(pool, userId, async client => {
    // Acquire the lock before the count. The following INSERT must see the
    // prior transaction's newly committed rows, not an older snapshot.
    const isolation = await client.query('SHOW transaction_isolation');
    if (isolation.rows[0]?.transaction_isolation !== 'read committed') {
      throw new RestaurantOwnerError(503, 'RESTAURANT_CATALOG_REQUIRES_READ_COMMITTED');
    }
    const venue = await ownerVenue(client, userId, true);
    const result = await client.query(`INSERT INTO public.restaurant_dishes
      (id,restaurant_id,name,description,price_tetri,is_available,display_order)
      SELECT $1,$2,$3,$4,$5,$6,$7
      WHERE (SELECT count(*) FROM public.restaurant_dishes WHERE restaurant_id = $2::varchar) < 50
      RETURNING ${dishFields}`, [dishId, venue.id, ...dishArgs(dish)]);
    if (!result.rows.length) throw new RestaurantOwnerError(409, 'RESTAURANT_DISH_LIMIT');
    return toDish(result.rows[0]);
  });
}
export function updateOwnedDish(pool: Pool, userId: string, dishId: string, input: DishInput) {
  validDishId(dishId);
  const dish = parseDishInput(input);
  return transaction(pool, userId, async client => {
    const venue = await ownerVenue(client, userId, true);
    const result = await client.query(`UPDATE public.restaurant_dishes SET
      name = $3, description = $4, price_tetri = $5, is_available = $6, display_order = $7, updated_at = NOW()
      WHERE id = $1 AND restaurant_id = $2 RETURNING ${dishFields}`, [dishId, venue.id, ...dishArgs(dish)]);
    if (!result.rows.length) throw new RestaurantOwnerError(404, 'RESTAURANT_DISH_NOT_FOUND');
    return toDish(result.rows[0]);
  });
}
type OwnedDish = ReturnType<typeof toDish>;
type OwnedDishWork<T> = (client: PoolClient, dish: OwnedDish) => Promise<T>;

export function withOwnedDish<T>(pool: Pool, userId: string, dishId: string, work: OwnedDishWork<T>) {
  validDishId(dishId);
  return transaction(pool, userId, async client => {
    const venue = await ownerVenue(client, userId, true);
    const result = await client.query(`SELECT ${dishFields} FROM public.restaurant_dishes
      WHERE id = $1 AND restaurant_id = $2 FOR NO KEY UPDATE`, [dishId, venue.id]);
    if (!result.rows.length) throw new RestaurantOwnerError(404, 'RESTAURANT_DISH_NOT_FOUND');
    return work(client, toDish(result.rows[0]));
  });
}
export function removeOwnedDish(pool: Pool, userId: string, dishId: string, beforeDelete?: OwnedDishWork<void>) {
  return withOwnedDish(pool, userId, dishId, async (client, dish) => {
    // The callback may retire the photo receipt in this transaction, but must
    // not issue remote Storage deletes before the transaction commits.
    await beforeDelete?.(client, dish);
    await client.query('DELETE FROM public.restaurant_dishes WHERE id = $1', [dish.id]);
    return { deleted: true, photoObjectKey: dish.photoObjectKey };
  });
}


async function checkStaff(client: PoolClient, userId: string) {
  const result = await client.query(`SELECT id FROM public.users WHERE id = $1 AND status = 'ACTIVE'
    AND roles && ARRAY['ADMIN','SUPER_ADMIN']::public.user_role[] FOR NO KEY UPDATE`, [userId]);
  if (!result.rows.length) throw new RestaurantOwnerError(403, 'RESTAURANT_REVIEW_FORBIDDEN');
}

type ManagedRestaurantFilters = { q?: unknown; cityId?: unknown; status?: unknown; top15?: unknown };

export function listManagedRestaurants(pool: Pool, staffId: string, offset = 0, filters: ManagedRestaurantFilters = {}) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 99999) return badInput('INVALID_RESTAURANT_OFFSET');
  const { q = '', cityId = '', status = '', top15 = '' } = filters;
  if (typeof q !== 'string' || q.length > 160 || controls.test(q) ||
      typeof cityId !== 'string' || (cityId !== '' && !validId.test(cityId)) ||
      typeof status !== 'string' || !['', 'ACTIVE', 'DRAFT', 'BLOCKED'].includes(status) ||
      typeof top15 !== 'string' || !['', 'IN', 'OUT'].includes(top15)) return badInput('INVALID_RESTAURANT_FILTER');
  return transaction(pool, staffId, async client => {
    await checkStaff(client, staffId);
    // Match the public catalog's eligibility. A blocked restaurant can still
    // have an unexpired reservation in the billing ledger, but is not shown in TOP 15.
    const result = await client.query(`WITH filtered AS (
      SELECT r.*, o.id::text AS top15_id, o.starts_at AS top15_starts_at, o.ends_at AS top15_ends_at
      FROM public.restaurants r
      JOIN public.cities c ON c.id=r.city_id
      LEFT JOIN public.users u ON u.id=r.owner_user_id
      LEFT JOIN masterboy_restaurant_top15.orders o
        ON o.restaurant_id=r.id AND o.city_id=r.city_id AND o.state='ACTIVE' AND o.ends_at>now()
          AND r.status='ACTIVE' AND c.is_active AND u.status='ACTIVE' AND 'RESTAURANT_OWNER'=ANY(u.roles)
      WHERE to_jsonb(r)->>'registration_removed_at' IS NULL AND ($1='' OR strpos(lower(r.name),lower($1))>0 OR strpos(lower(r.address),lower($1))>0 OR strpos(r.phone,$1)>0)
        AND ($2='' OR r.city_id=$2) AND ($3='' OR r.status::text=$3)
        AND ($4='' OR ($4='IN' AND o.id IS NOT NULL) OR ($4='OUT' AND o.id IS NULL))
    ), paged AS (
      SELECT * FROM filtered ORDER BY created_at DESC, id DESC LIMIT 51 OFFSET $5
    )
    SELECT p.*, counts.total FROM (SELECT count(*)::integer AS total FROM filtered) counts
      LEFT JOIN paged p ON true ORDER BY p.created_at DESC, p.id DESC`,
      [q.trim(), cityId, status, top15, offset]);
    const rows = result.rows.filter(row => row.id !== null);
    const counts = (await client.query(`SELECT count(*) FILTER (WHERE status='ACTIVE')::int AS active, count(*) FILTER (WHERE status='DRAFT')::int AS draft, count(*) FILTER (WHERE status='BLOCKED')::int AS blocked FROM public.restaurants r WHERE to_jsonb(r)->>'registration_removed_at' IS NULL`)).rows[0];
    return { statusCounts: counts, restaurants: rows.slice(0,50).map(row => ({
      ...toRestaurant(row),
      createdAt: row.created_at,
      top15: row.top15_ends_at ? { id:row.top15_id, startsAt: row.top15_starts_at, endsAt: row.top15_ends_at } : null,
    })), hasMore: rows.length > 50, total: result.rows[0].total as number };
  }, 'staff');
}
export function setManagedRestaurantStatus(pool: Pool, staffId: string, restaurantId: string, status: 'ACTIVE' | 'BLOCKED') {
  if (!validId.test(restaurantId) || !['ACTIVE','BLOCKED'].includes(status)) return badInput('INVALID_RESTAURANT_STATUS');
  return transaction(pool, staffId, async client => {
    await checkStaff(client, staffId);
    const result = await client.query(`SELECT ${venueFields} FROM public.review_masterboy_restaurant($1,$2,$3)`,
      [staffId, restaurantId, status]);
    if (!result.rows.length) throw new RestaurantOwnerError(404, 'RESTAURANT_NOT_FOUND_OR_OWNER_DISABLED');
    return toRestaurant(result.rows[0]);
  }, 'staff');
}
