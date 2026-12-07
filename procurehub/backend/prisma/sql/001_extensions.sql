-- Runs before migrations (as the admin/superuser connection).
-- 1. pgvector for document embeddings.
-- 2. The app role. It owns nothing and is not a superuser, so row-level security
--    always applies to it. db:reset then sets LOGIN and the password from DATABASE_URL.

CREATE EXTENSION IF NOT EXISTS vector;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'procurehub_app') THEN
    CREATE ROLE procurehub_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

-- Make sure an existing role was not given extra powers by hand.
ALTER ROLE procurehub_app NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

GRANT USAGE ON SCHEMA public TO procurehub_app;
