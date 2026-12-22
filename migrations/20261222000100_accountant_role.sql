-- Add a role, but do not convert any production user automatically.
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'ACCOUNTANT';
