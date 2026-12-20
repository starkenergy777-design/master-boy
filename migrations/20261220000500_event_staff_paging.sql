-- Keep staff traversal stable while another administrator edits or moderates a card.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE masterboy_events.listings ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX event_listing_staff_creation ON masterboy_events.listings (created_at DESC, id DESC);
COMMIT;
