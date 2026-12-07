-- Additive migration; deliberately not enabled in the production runner yet.
BEGIN;
CREATE TABLE IF NOT EXISTS restaurants (
    id VARCHAR(64) PRIMARY KEY,
    owner_user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    city_id VARCHAR(64) NOT NULL REFERENCES cities(id) ON DELETE RESTRICT,
    name VARCHAR(160) NOT NULL CHECK (length(trim(name)) > 0),
    address VARCHAR(300) NOT NULL,
    phone VARCHAR(32) NOT NULL,
    latitude NUMERIC(9,6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude NUMERIC(9,6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    description VARCHAR(2000) NOT NULL DEFAULT '',
    status VARCHAR(16) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ACTIVE','BLOCKED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_restaurants_city_status ON restaurants(city_id,status);
CREATE INDEX IF NOT EXISTS idx_restaurants_owner ON restaurants(owner_user_id);
CREATE TABLE IF NOT EXISTS restaurant_dishes (
    id VARCHAR(64) PRIMARY KEY,
    restaurant_id VARCHAR(64) NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL CHECK (length(trim(name)) > 0),
    description VARCHAR(1000) NOT NULL DEFAULT '',
    price_tetri INTEGER NOT NULL CHECK (price_tetri >= 0),
    photo_object_key VARCHAR(512),
    is_available BOOLEAN NOT NULL DEFAULT true,
    display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_restaurant_dishes_order ON restaurant_dishes(restaurant_id,display_order);
ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_dishes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON restaurants, restaurant_dishes FROM PUBLIC, anon, authenticated;
-- Runtime role is already used by the existing storage pool.
GRANT SELECT ON public.restaurants, public.restaurant_dishes TO masterboy_app;
DROP POLICY IF EXISTS restaurant_public_read ON public.restaurants;
CREATE POLICY restaurant_public_read ON public.restaurants FOR SELECT TO masterboy_app USING (status = 'ACTIVE');
DROP POLICY IF EXISTS restaurant_dish_public_read ON public.restaurant_dishes;
CREATE POLICY restaurant_dish_public_read ON public.restaurant_dishes FOR SELECT TO masterboy_app USING (
    is_available AND EXISTS (SELECT 1 FROM public.restaurants r WHERE r.id = restaurant_id AND r.status = 'ACTIVE')
);
COMMIT;
