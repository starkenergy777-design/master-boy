import type { Pool } from 'pg';

export async function listRestaurants(pool: Pool, cityId: string, offset = 0) {
  const result = await pool.query(
    `SELECT r.id, r.city_id, r.name, r.address, r.phone, r.latitude, r.longitude, r.description, r.business_kind
       FROM public.restaurants r JOIN public.cities c ON c.id = r.city_id JOIN public.users u ON u.id=r.owner_user_id
      WHERE r.city_id = $1 AND r.status = 'ACTIVE' AND c.is_active = true AND u.status='ACTIVE' AND 'RESTAURANT_OWNER'=ANY(u.roles::text[])
      ORDER BY r.name, r.id LIMIT 51 OFFSET $2`, [cityId, offset]);
  return { restaurants: result.rows.slice(0, 50).map(r => ({
    id: r.id, cityId: r.city_id, name: r.name, address: r.address, phone: r.phone,
    latitude: Number(r.latitude), longitude: Number(r.longitude), description: r.description, businessKind:r.business_kind??null,
  })), hasMore: result.rows.length > 50 };
}

export async function listRestaurantDishes(pool: Pool, restaurantId: string) {
  const result = await pool.query(
    `SELECT d.id, d.name, d.description, d.price_tetri, d.photo_object_key
       FROM public.restaurant_dishes d JOIN public.restaurants r ON r.id = d.restaurant_id
       JOIN public.cities c ON c.id = r.city_id
      WHERE d.restaurant_id = $1 AND d.is_available = true AND r.status = 'ACTIVE' AND c.is_active = true
      ORDER BY d.display_order, d.id LIMIT 50`, [restaurantId]);
  return result.rows.map(d => ({ id: d.id, name: d.name, description: d.description,
    priceTetri: d.price_tetri, photoObjectKey: d.photo_object_key }));
}
