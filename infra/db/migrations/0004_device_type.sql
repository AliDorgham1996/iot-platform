-- 0004: each device names its device type (device-types/types/<name>.json, ADR-0012), so the
-- command service and the dashboard use that device's own channels and commands.
-- Existing devices keep the demo type they used until now.
-- [impl REQ-DB-009]
-- Applied once by infra/db/migrate.sh inside a transaction. Never edit after release; add a new file.

ALTER TABLE iotp.devices
  ADD COLUMN device_type text NOT NULL DEFAULT 'sim-th-node'
  CHECK (device_type ~ '^[a-z0-9][a-z0-9-]{1,62}$');
