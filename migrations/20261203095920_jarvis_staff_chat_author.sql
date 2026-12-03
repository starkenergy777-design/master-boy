-- Permit the server-generated assistant identity in the existing staff room.
-- No accounts, messages, aliases, access grants or retention rules are changed.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE masterboy_staff.messages DROP CONSTRAINT IF EXISTS messages_sender_name_check;
ALTER TABLE masterboy_staff.messages ADD CONSTRAINT messages_sender_name_check
  CHECK (sender_name IN ('Master boy','jarvis') OR sender_name ~ '^[0-9]{6}$');
COMMIT;
