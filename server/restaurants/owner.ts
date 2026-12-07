import type { Pool, PoolClient } from 'pg';

export interface RestaurantInput {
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
const geoNumber = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/;
const controls = /[\u0000-\u001F\u007F]/u;
const text = (raw: unknown, min: number, max: number) => {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  return value.length >= min && value.length <= max && !controls.test(value) ? value : null;
};

export function coordinatesFromMapsLink(raw: unknown): [number, number] | null {
  if (typeof raw !== 'string' || raw.length > 1024) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        !['google.com', 'www.google.com', 'maps.google.com'].includes(url.hostname) ||
        (url.hostname !== 'maps.google.com' && !/^\/maps(?:\/|$)/u.test(url.pathname))) return null;
    const marked = url.pathname.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/u);
    const query = url.searchParams.get('query') || url.searchParams.get('q') || url.searchParams.get('destination');
    const path = url.pathname.match(/^\/maps\/place\/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:\/|$)/u);
    const pair = marked ? marked.slice(1) : query ? query.trim().split(/\s*,\s*/u) : path?.slice(1);
    if (!pair || pair.length !== 2 || pair.some(n => !geoNumber.test(n))) return null;
    const [lat, lng] = pair.map(Number);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
  } catch { return null; }
}

export function parseRestaurantInput(raw: unknown): RestaurantInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return badInput('INVALID_RESTAURANT');
  const data = raw as Record<string, unknown>;
  const { cityId } = data;
  const name = text(data.name, 1, 160);
  const address = text(data.address, 1, 300);
  const phone = typeof data.phone === 'string' && data.phone.length <= 32 ? data.phone.trim().replace(/[ ().-]/gu, '') : '';
  const description = text(data.description ?? '', 0, 2_000);
  if (typeof cityId !== 'string' || !validId.test(cityId) || !name || !address ||
      !/^\+?[0-9]{7,15}$/u.test(phone) || description === null) return badInput('INVALID_RESTAURANT');
  const coords = data.latitude === undefined && data.longitude === undefined
    ? coordinatesFromMapsLink(data.mapsUrl)
    : [data.latitude, data.longitude];
  if (!coords) return badInput('INVALID_RESTAURANT_LOCATION');
  const [latitude, longitude] = coords;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return badInput('INVALID_RESTAURANT_LOCATION');
  return { cityId, name, address, phone, latitude, longitude, description };
}

export function parseDishInput(raw: unknown): DishInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return badInput('INVALID_RESTAURANT_DISH');
  const data = raw as Record<string, unknown>;
  const name = text(data.name, 1, 160);
  const description = text(data.description ?? '', 0, 1000);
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
  description: row.description as string, status: row.status as 'DRAFT' | 'ACTIVE' | 'BLOCKED',
});
const toDish = (row: Record<string, any>) => ({
  id: row.id as string, name: row.name as string, description: row.description as string,
  priceTetri: row.price_tetri as number, isAvailable: row.is_available as boolean,
  displayOrder: row.display_order as number, photoObjectKey: row.photo_object_key as string | null,
});
const venueFields = 'id,city_id,name,address,phone,latitude,longitude,description,status';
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
  return transaction(pool, identity.userId, async client => {
    const result = await client.query(`INSERT INTO public.users (id,phone,password_hash,roles)
        VALUES ($1,$2,$3,ARRAY['RESTAURANT_OWNER']::public.user_role[])
        ON CONFLICT (phone) DO NOTHING RETURNING created_at`, [identity.userId, identity.accountPhone, identity.passwordHash]);
    if (!result.rows.length) throw new RestaurantOwnerError(409, 'PHONE_ALREADY_ASSIGNED');
    const restaurant = await client.query(`INSERT INTO public.restaurants
      (id,owner_user_id,city_id,name,address,phone,latitude,longitude,description)
      SELECT $1,$2,c.id,$4,$5,$6,$7,$8,$9 FROM public.cities c WHERE c.id = $3 AND c.is_active
      RETURNING ${venueFields}`, [identity.restaurantId, identity.userId, ...venueArgs(venue)]);
    if (!restaurant.rows.length) return badInput('INVALID_RESTAURANT_CITY');
    return { restaurant: toRestaurant(restaurant.rows[0]), createdAt: new Date(result.rows[0].created_at).toISOString() };
  });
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
      city_id = c.id, name = $3, address = $4, phone = $5, latitude = $6, longitude = $7, description = $8,
      updated_at = NOW() FROM public.cities c
      WHERE r.id = $1 AND c.id = $2 AND c.is_active RETURNING r.id,r.city_id,r.name,r.address,r.phone,
      r.latitude,r.longitude,r.description,r.status`, [old.id, ...venueArgs(venue)]);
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
    AND 'SUPER_ADMIN' = ANY(roles) FOR NO KEY UPDATE`, [userId]);
  if (!result.rows.length) throw new RestaurantOwnerError(403, 'RESTAURANT_REVIEW_FORBIDDEN');
}

export function listManagedRestaurants(pool: Pool, staffId: string, offset = 0) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) return badInput('INVALID_RESTAURANT_OFFSET');
  return transaction(pool, staffId, async client => {
    await checkStaff(client, staffId);
    const count = await client.query('SELECT count(*)::integer AS total FROM public.restaurants');
    const result = await client.query(`SELECT ${venueFields} FROM public.restaurants
      ORDER BY created_at DESC, id DESC LIMIT 51 OFFSET $1`, [offset]);
    return { restaurants: result.rows.slice(0,50).map(toRestaurant), hasMore: result.rows.length > 50, total: count.rows[0].total as number };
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
