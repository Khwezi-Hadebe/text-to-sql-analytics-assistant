-- 040_readonly_role.sql
-- The role every generated query runs as. This is the guardrail that does not depend on
-- the application code being right: even if a harmful statement got past the app's SQL
-- checks, this role cannot write, cannot see staging, and is cut off after a timeout.
-- The loader sets its password separately from READONLY_DB_PASSWORD. Safe to re-run.

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'analytics_reader') THEN
        CREATE ROLE analytics_reader LOGIN;
    END IF;
END $$;

ALTER ROLE analytics_reader
    LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT
    CONNECTION LIMIT 20;

-- Every transaction this role opens is read-only, and long queries are cancelled.
ALTER ROLE analytics_reader SET default_transaction_read_only = on;
ALTER ROLE analytics_reader SET statement_timeout = '15s';
ALTER ROLE analytics_reader SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE analytics_reader SET search_path = mart;

DO $$
BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO analytics_reader', current_database());
    EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC', current_database());
END $$;

-- Nothing in public or staging; read-only on the mart.
REVOKE ALL ON SCHEMA public FROM analytics_reader;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON SCHEMA stg FROM analytics_reader;
REVOKE ALL ON ALL TABLES IN SCHEMA stg FROM analytics_reader;

GRANT USAGE ON SCHEMA mart TO analytics_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA mart TO analytics_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA mart GRANT SELECT ON TABLES TO analytics_reader;
