-- Add only the optional forum's private editorial-topic setting.
-- Apply separately before deploying the new forum code; old code is unaffected.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE masterboy_staff.jarvis_world_state
 ADD COLUMN editorial_topic text NOT NULL DEFAULT '' CHECK(char_length(editorial_topic)<=500);
COMMIT;
