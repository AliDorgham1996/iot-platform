-- 0003: desired value per output channel (digital and analogue), replacing the relay-only
-- iotp.device_state. Existing relay values are copied; device_state is kept read-only for history.
-- [impl REQ-DB-008]
-- Applied once by infra/db/migrate.sh inside a transaction. Never edit after release; add a new file.

CREATE TABLE iotp.desired_outputs (
  org_id      text NOT NULL,
  device_id   text NOT NULL,
  channel     text NOT NULL CHECK (channel ~ '^[a-z][a-z0-9_]{0,31}$'),
  value_num   double precision,
  value_bool  boolean,
  version     bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(value_num, value_bool) = 1),
  PRIMARY KEY (org_id, device_id, channel),
  FOREIGN KEY (org_id, device_id) REFERENCES iotp.devices (org_id, device_id)
);

ALTER TABLE iotp.desired_outputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE iotp.desired_outputs FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON iotp.desired_outputs USING (org_id = iotp.current_org()) WITH CHECK (org_id = iotp.current_org());

-- Runs as the migration superuser, so RLS does not hide other orgs here.
INSERT INTO iotp.desired_outputs (org_id, device_id, channel, value_bool, version, updated_at)
SELECT org_id, device_id, 'relay_on', desired_on, version, updated_at FROM iotp.device_state;

GRANT SELECT, INSERT, UPDATE ON iotp.desired_outputs TO iotp_command;
GRANT SELECT ON iotp.desired_outputs TO iotp_reader;
-- The old table stays for history but nobody writes to it any more.
REVOKE INSERT, UPDATE ON iotp.device_state FROM iotp_command;
