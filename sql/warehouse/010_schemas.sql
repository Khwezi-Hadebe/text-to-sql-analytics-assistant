-- 010_schemas.sql
-- Two schemas: stg holds the raw CSV as text for the length of a load, mart holds the
-- star schema the assistant is allowed to read. Safe to re-run.

CREATE SCHEMA IF NOT EXISTS stg;
CREATE SCHEMA IF NOT EXISTS mart;

COMMENT ON SCHEMA mart IS
    'Lending Club personal loans 2007 to 2018, modelled as a star schema for reporting.';
