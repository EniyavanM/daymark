-- Run once as the migration/administrative identity, in Supabase SQL Editor.
-- Review the role name and replace the password placeholder locally.
-- Do not commit a file containing the actual password.
-- This file is a template; it is never executed automatically.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'daymark_runtime') THEN
    RAISE EXCEPTION 'daymark_runtime already exists; review its privileges instead of recreating it';
  END IF;
END $$;

CREATE ROLE daymark_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT CONNECT ON DATABASE postgres TO daymark_runtime;
GRANT USAGE ON SCHEMA tracker TO daymark_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA tracker TO daymark_runtime;
-- Run as the same role that will create future application tables via migrations.
ALTER DEFAULT PRIVILEGES IN SCHEMA tracker
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO daymark_runtime;

-- Set a fresh password with the provider's SQL editor or psql's \password command,
-- then enable LOGIN. Do not grant administrative role memberships or table ownership.
-- In psql: \password daymark_runtime
-- After setting the password: ALTER ROLE daymark_runtime LOGIN;
