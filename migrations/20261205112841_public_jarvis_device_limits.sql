-- Public visitor quotas only. No conversations, IPs, user agents or accounts.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE SCHEMA masterboy_public_chat;
REVOKE ALL ON SCHEMA masterboy_public_chat FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA masterboy_public_chat TO masterboy_app;
CREATE TABLE masterboy_public_chat.device_limits (
  device_hash text PRIMARY KEY CHECK(device_hash ~ '^[a-f0-9]{64}$'),
  used smallint NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND 4),
  expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '24 hours')
);
CREATE INDEX public_chat_device_expiry ON masterboy_public_chat.device_limits(expires_at);
ALTER TABLE masterboy_public_chat.device_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_public_chat.device_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON masterboy_public_chat.device_limits TO masterboy_app;
CREATE POLICY backend_device_limits ON masterboy_public_chat.device_limits TO masterboy_app USING(true) WITH CHECK(true);
CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_public_chat.device_limits
  FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
COMMIT;
