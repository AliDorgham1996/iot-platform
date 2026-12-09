#!/bin/sh
# Applies infra/db/migrations/*.sql in name order, each once, each in its own transaction,
# then sets service role passwords and the development seed from .env. Idempotent.
# [impl REQ-DB-005] [impl REQ-INFRA-005]
set -eu
: "${PGPASSWORD:?missing}"
: "${IOTP_DB_INGEST_PASSWORD:?missing}"
: "${IOTP_DB_READER_PASSWORD:?missing}"
: "${IOTP_DB_COMMAND_PASSWORD:?missing}"
for v in "$PGPASSWORD" "$IOTP_DB_INGEST_PASSWORD" "$IOTP_DB_READER_PASSWORD" "$IOTP_DB_COMMAND_PASSWORD"; do
  case "$v" in CHANGE_ME*) echo "migrate: .env still has CHANGE_ME placeholders" >&2; exit 1 ;; esac
done
export PGHOST="${PGHOST:-timescaledb}" PGUSER="${PGUSER:-postgres}" PGDATABASE="${PGDATABASE:-iotp}"
export PGOPTIONS="-c client_min_messages=warning"
PSQL="psql -X -q -v ON_ERROR_STOP=1"

$PSQL -c "CREATE TABLE IF NOT EXISTS public.schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"

applied=0
for file in /migrations/*.sql; do
  version="$(basename "$file" .sql)"
  if [ "$($PSQL -tA -c "SELECT 1 FROM public.schema_migrations WHERE version = '$version'")" = "1" ]; then
    continue
  fi
  echo "migrate: applying $version"
  # Migration and its bookkeeping row commit together or not at all.
  $PSQL -o /dev/null -1 -f "$file" -c "INSERT INTO public.schema_migrations (version) VALUES ('$version')"
  applied=$((applied + 1))
done

# Passwords come from .env on every run, so .env stays the source of truth (never logged).
$PSQL -v ingest_pw="$IOTP_DB_INGEST_PASSWORD" -v reader_pw="$IOTP_DB_READER_PASSWORD" -v command_pw="$IOTP_DB_COMMAND_PASSWORD" <<'SQL'
ALTER ROLE iotp_ingest PASSWORD :'ingest_pw';
ALTER ROLE iotp_reader PASSWORD :'reader_pw';
ALTER ROLE iotp_command PASSWORD :'command_pw';
SQL

# Development seed: the demo org and the simulated device (project pack import comes in Phase 4).
ORG="${IOTP_SIM_ORG_ID:-demo-org}"
DEV="${IOTP_SIM_DEVICE_ID:-th-001}"
ESP="${IOTP_ESP_DEVICE_ID:-esp-001}"
$PSQL -o /dev/null -v org="$ORG" -v dev="$DEV" -v esp="$ESP" <<'SQL'
BEGIN;
SELECT set_config('app.current_org', :'org', true);
INSERT INTO iotp.orgs (org_id, name) VALUES (:'org', 'Demo organisation') ON CONFLICT DO NOTHING;
INSERT INTO iotp.devices (org_id, device_id, name, device_type) VALUES (:'org', :'dev', 'Simulated T/H node', 'sim-th-node')
  ON CONFLICT (org_id, device_id) DO UPDATE SET device_type = EXCLUDED.device_type;
-- The real ESP32 board (firmware/). [impl REQ-INFRA-008] [impl REQ-DB-009]
INSERT INTO iotp.devices (org_id, device_id, name, device_type) VALUES (:'org', :'esp', 'ESP32 demo node', 'esp32-demo-node')
  ON CONFLICT (org_id, device_id) DO UPDATE SET device_type = EXCLUDED.device_type;
COMMIT;
SQL

echo "migrate: database ready ($applied new migration(s); seed org '$ORG', devices '$DEV' and '$ESP')"
