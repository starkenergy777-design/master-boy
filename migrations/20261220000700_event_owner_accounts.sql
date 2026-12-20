ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'EVENT_OWNER';
BEGIN;
ALTER TABLE masterboy_events.businesses ADD COLUMN owner_user_id varchar(64) REFERENCES public.users(id);
CREATE UNIQUE INDEX event_business_owner ON masterboy_events.businesses (owner_user_id) WHERE owner_user_id IS NOT NULL;
COMMIT;
