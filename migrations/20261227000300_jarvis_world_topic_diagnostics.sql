-- Additive forum-only migration: no existing posts or settings are removed.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE masterboy_staff.jarvis_world_state
 ADD COLUMN topic_revision bigint NOT NULL DEFAULT 1 CHECK(topic_revision>=1),
 ADD COLUMN last_outcome text NOT NULL DEFAULT 'not_recorded' CHECK(last_outcome IN ('not_recorded','topic_changed','published','agent_pass','invalid_candidate','duplicate','moderation_block','moderation_invalid','provider_timeout','provider_rate_limit','provider_safety','provider_output_limit','provider_no_text','provider_finish_reason','provider_error','media_invalid','lease_cancelled','internal_error')),
 ADD COLUMN last_stage text NOT NULL DEFAULT 'none' CHECK(last_stage IN ('none','generation','moderation','media','media_review','publish')),
 ADD COLUMN last_outcome_at timestamptz;
ALTER TABLE masterboy_staff.jarvis_world_posts
 ADD COLUMN topic_revision bigint NOT NULL DEFAULT 0 CHECK(topic_revision>=0);
COMMIT;
