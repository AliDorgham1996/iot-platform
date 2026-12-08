-- 0001: tenants, device registry and telemetry hypertable with row-level security.
-- [impl REQ-DB-001] [impl REQ-DB-002] [impl REQ-DB-003] [impl REQ-DB-004]
-- Applied once by infra/db/migrate.sh inside a transaction. Never edit after release; add a new file.

-- Roles without passwords here (no secrets in git). migrate.sh sets passwords from .env.
-- NOBYPASSRLS: these roles can never see rows of an org they did not select (ADR-0005).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'iotp_ingest') THEN
    CREATE ROLE iotp_ingest LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'iotp_reader') THEN
    CREATE ROLE iotp_reader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

CREATE SCHEMA iotp;
-- Nobody but the owner creates objects in public; USAGE stays so TimescaleDB functions (time_bucket) resolve.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA iotp TO iotp_ingest, iotp_reader;

-- The org a session works for. Unset means "no org": every RLS policy then matches nothing.
CREATE FUNCTION iotp.current_org() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.current_org', true), '') $$;

CREATE TABLE iotp.orgs (
  org_id     text PRIMARY KEY CHECK (org_id ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE iotp.devices (
  org_id     text NOT NULL REFERENCES iotp.orgs (org_id),
  device_id  text NOT NULL CHECK (device_id ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name       text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, device_id)
);

-- One row per metric reading ("narrow" table): new metrics need no schema change.
CREATE TABLE iotp.telemetry (
  time        timestamptz NOT NULL,
  org_id      text NOT NULL,
  device_id   text NOT NULL,
  metric      text NOT NULL CHECK (metric ~ '^[a-z][a-z0-9_]{0,31}$'),
  value_num   double precision,
  value_bool  boolean,
  value_text  text CHECK (char_length(value_text) <= 64),
  seq         bigint NOT NULL,
  boot        bigint NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(value_num, value_bool, value_text) = 1),
  FOREIGN KEY (org_id, device_id) REFERENCES iotp.devices (org_id, device_id)
);
SELECT create_hypertable('iotp.telemetry', by_range('time', INTERVAL '1 day'));
-- QoS 1 can deliver twice: the unique key + ON CONFLICT DO NOTHING drops repeats (ADR-0004).
-- org_id leads, so every tenant query uses the index (ADR-0005).
CREATE UNIQUE INDEX telemetry_dedup ON iotp.telemetry (org_id, device_id, metric, time);
-- Keep 30 days of raw data in the demo. Per-plan retention comes later (ADR-0007).
SELECT add_retention_policy('iotp.telemetry', INTERVAL '30 days');

-- Row-level security: FORCE applies it to the table owner too.
ALTER TABLE iotp.orgs ENABLE ROW LEVEL SECURITY;
ALTER TABLE iotp.orgs FORCE ROW LEVEL SECURITY;
ALTER TABLE iotp.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE iotp.devices FORCE ROW LEVEL SECURITY;
ALTER TABLE iotp.telemetry ENABLE ROW LEVEL SECURITY;
ALTER TABLE iotp.telemetry FORCE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON iotp.orgs USING (org_id = iotp.current_org()) WITH CHECK (org_id = iotp.current_org());
CREATE POLICY org_isolation ON iotp.devices USING (org_id = iotp.current_org()) WITH CHECK (org_id = iotp.current_org());
CREATE POLICY org_isolation ON iotp.telemetry USING (org_id = iotp.current_org()) WITH CHECK (org_id = iotp.current_org());

-- Least privilege: ingest reads the registry and appends telemetry; reader only reads.
-- Ingest also needs SELECT on telemetry: ON CONFLICT (...) DO NOTHING reads the unique index.
-- No UPDATE or DELETE for any service role; RLS still limits SELECT to the current org.
GRANT SELECT ON iotp.orgs, iotp.devices TO iotp_ingest, iotp_reader;
GRANT SELECT, INSERT ON iotp.telemetry TO iotp_ingest;
GRANT SELECT ON iotp.telemetry TO iotp_reader;
GRANT EXECUTE ON FUNCTION iotp.current_org() TO iotp_ingest, iotp_reader;
