-- 0002: desired device state and command history for on/off commands (stage 4).
-- [impl REQ-DB-006] [impl REQ-DB-007] [impl REQ-CMD-004]
-- Applied once by infra/db/migrate.sh inside a transaction. Never edit after release; add a new file.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'iotp_command') THEN
    CREATE ROLE iotp_command LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;
GRANT USAGE ON SCHEMA iotp TO iotp_command;

-- What the cloud wants each device to be (ADR-0004 "desired"). The device's own report
-- ("reported") is the relay_on metric in telemetry, so it needs no table of its own.
CREATE TABLE iotp.device_state (
  org_id      text NOT NULL,
  device_id   text NOT NULL,
  desired_on  boolean NOT NULL,
  version     bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, device_id),
  FOREIGN KEY (org_id, device_id) REFERENCES iotp.devices (org_id, device_id)
);

-- Every command sent, with its life cycle (ADR-0004 states). A plain table, not a hypertable:
-- it is small, looked up by id, and its rows are updated as acks arrive.
CREATE TABLE iotp.commands (
  id          uuid PRIMARY KEY,
  org_id      text NOT NULL,
  device_id   text NOT NULL,
  name        text NOT NULL CHECK (name ~ '^[a-z][a-z0-9_]{0,31}\.[a-z][a-z0-9_]{0,31}$'),
  params      jsonb NOT NULL,
  source      text NOT NULL CHECK (source IN ('user', 'reconcile')),
  state       text NOT NULL DEFAULT 'QUEUED'
              CHECK (state IN ('QUEUED', 'IN_PROGRESS', 'SUCCEEDED', 'FAILED', 'TIMED_OUT', 'REJECTED')),
  reason      text CHECK (char_length(reason) <= 128),
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at),
  FOREIGN KEY (org_id, device_id) REFERENCES iotp.devices (org_id, device_id)
);
CREATE INDEX commands_by_device ON iotp.commands (org_id, device_id, created_at DESC);
CREATE INDEX commands_open ON iotp.commands (expires_at) WHERE state IN ('QUEUED', 'IN_PROGRESS');

ALTER TABLE iotp.device_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE iotp.device_state FORCE ROW LEVEL SECURITY;
ALTER TABLE iotp.commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE iotp.commands FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON iotp.device_state USING (org_id = iotp.current_org()) WITH CHECK (org_id = iotp.current_org());
CREATE POLICY org_isolation ON iotp.commands USING (org_id = iotp.current_org()) WITH CHECK (org_id = iotp.current_org());

-- The command service reads the registry and the reported state, and writes desired state and
-- command history. No DELETE anywhere; the reader (dashboard) only reads.
GRANT SELECT ON iotp.orgs, iotp.devices, iotp.telemetry TO iotp_command;
GRANT SELECT, INSERT, UPDATE ON iotp.device_state, iotp.commands TO iotp_command;
GRANT SELECT ON iotp.device_state, iotp.commands TO iotp_reader;
GRANT EXECUTE ON FUNCTION iotp.current_org() TO iotp_command;

-- Expiry runs across all orgs, but a NOBYPASSRLS role cannot see other orgs. This one narrow
-- function (owner: the migration superuser) marks overdue open commands TIMED_OUT and nothing
-- else; it takes no input, so it cannot be steered to read or change other rows (ADR-0011).
CREATE FUNCTION iotp.expire_commands()
  RETURNS TABLE (org_id text, device_id text, id uuid)
  LANGUAGE sql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    UPDATE iotp.commands c
       SET state = 'TIMED_OUT', reason = 'expired', updated_at = now()
     WHERE c.state IN ('QUEUED', 'IN_PROGRESS') AND c.expires_at < now()
    RETURNING c.org_id, c.device_id, c.id
  $$;
REVOKE ALL ON FUNCTION iotp.expire_commands() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION iotp.expire_commands() TO iotp_command;
