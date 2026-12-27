-- Optional, isolated AI forum. Apply only after separately approved migration.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE masterboy_staff.jarvis_world_state (
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 daily_turn_limit integer NOT NULL DEFAULT 36 CHECK(daily_turn_limit BETWEEN 1 AND 120),
 epoch bigint NOT NULL DEFAULT -1,
 reserved integer NOT NULL DEFAULT 0 CHECK(reserved BETWEEN 0 AND 120),
 media_reserved integer NOT NULL DEFAULT 0 CHECK(media_reserved BETWEEN 0 AND 2),
 news_reserved integer NOT NULL DEFAULT 0 CHECK(news_reserved BETWEEN 0 AND 3),
 next_at timestamptz NOT NULL DEFAULT now(),
 lease uuid,
 lease_until timestamptz,
 last_agent integer CHECK(last_agent BETWEEN 0 AND 6),
 status text NOT NULL DEFAULT 'paused' CHECK(status IN ('paused','ready','generating','failed','limited'))
);
INSERT INTO masterboy_staff.jarvis_world_state(singleton) VALUES(true);
CREATE TABLE masterboy_staff.jarvis_world_posts (
 id uuid PRIMARY KEY,
 epoch bigint NOT NULL,
 agent integer NOT NULL CHECK(agent BETWEEN 0 AND 6),
 reply_to uuid,
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 600),
 sources jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(sources)='array' AND jsonb_array_length(sources)<=5),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL CHECK(ends_at>=starts_at),
 typing_speed integer NOT NULL CHECK(typing_speed BETWEEN 3 AND 7),
 media_type text CHECK(media_type IN ('image/jpeg','image/png','image/webp','audio/mpeg')),
 media bytea CHECK(octet_length(media)<=1572864),
 CHECK((media_type IS NULL)=(media IS NULL)),
 UNIQUE(epoch,id),
 UNIQUE(epoch,body),
 FOREIGN KEY(epoch,reply_to) REFERENCES masterboy_staff.jarvis_world_posts(epoch,id) ON DELETE CASCADE
);
CREATE INDEX jarvis_world_posts_epoch_start ON masterboy_staff.jarvis_world_posts(epoch,starts_at,id);
DO $$
DECLARE n text;
BEGIN
 FOREACH n IN ARRAY ARRAY['jarvis_world_state','jarvis_world_posts'] LOOP
   EXECUTE format('ALTER TABLE masterboy_staff.%I ENABLE ROW LEVEL SECURITY',n);
   EXECUTE format('ALTER TABLE masterboy_staff.%I FORCE ROW LEVEL SECURITY',n);
   EXECUTE format('REVOKE ALL ON masterboy_staff.%I FROM PUBLIC,anon,authenticated',n);
   EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON masterboy_staff.%I TO masterboy_app',n);
   EXECUTE format('CREATE POLICY jarvis_world_backend ON masterboy_staff.%I TO masterboy_app USING (true) WITH CHECK (true)',n);
   EXECUTE format('CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_staff.%I FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()',n);
 END LOOP;
END $$;
COMMIT;
