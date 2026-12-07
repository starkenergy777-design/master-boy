-- Optional additive migration. Run after the standard runtime and restaurant
-- migrations. Bucket provisioning is deliberately separate from SQL data changes.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE SCHEMA masterboy_photos;
REVOKE ALL ON SCHEMA masterboy_photos FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA masterboy_photos TO masterboy_app;
CREATE TABLE masterboy_photos.uploads (
  id uuid PRIMARY KEY,
  object_key text NOT NULL UNIQUE CHECK (object_key = 'managed/' || id::text || '.webp'),
  kind text NOT NULL CHECK (kind IN ('craftsman','restaurant-dish','registration')),
  owner_id text NOT NULL CHECK (char_length(owner_id) BETWEEN 1 AND 128),
  target_id text NOT NULL CHECK (char_length(target_id) BETWEEN 1 AND 128),
  state text NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','STAGED','ACTIVE','RETIRED')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  purge_after timestamptz NOT NULL,
  width int CHECK(width BETWEEN 1 AND 800),
  height int CHECK(height BETWEEN 1 AND 800),
  bytes int CHECK(bytes BETWEEN 1 AND 100000),
  CHECK (state NOT IN ('STAGED','ACTIVE') OR (width IS NOT NULL AND height IS NOT NULL AND bytes IS NOT NULL)),
  CHECK (state <> 'ACTIVE' OR kind <> 'registration')
);
CREATE UNIQUE INDEX active_managed_photo_slot ON masterboy_photos.uploads(kind, owner_id, target_id) WHERE state='ACTIVE';
CREATE INDEX pending_managed_photo_owner ON masterboy_photos.uploads(kind, owner_id, expires_at) WHERE state='PENDING';
CREATE INDEX managed_photo_cleanup ON masterboy_photos.uploads(purge_after, id) WHERE state<>'ACTIVE';
ALTER TABLE masterboy_photos.uploads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_photos.uploads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON masterboy_photos.uploads TO masterboy_app;
-- Column-only grant; restaurant ownership helpers and RLS still gate writes.
GRANT UPDATE (photo_object_key) ON public.restaurant_dishes TO masterboy_app;
CREATE POLICY backend_managed_photos ON masterboy_photos.uploads TO masterboy_app USING (true) WITH CHECK (true);
DO $$
BEGIN
  IF to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
    EXECUTE 'CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_photos.uploads FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()';
  END IF;
END $$;
COMMIT;
