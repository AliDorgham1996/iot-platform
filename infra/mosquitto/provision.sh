#!/bin/sh
# Creates the broker identities for local development (dynamic-security plugin).
# Idempotent: safe to run on every `make up`; .env stays the source of truth for passwords.
# [impl REQ-INFRA-003] [impl REQ-INFRA-005] [impl REQ-INFRA-008]
set -eu

: "${MOSQUITTO_DYNSEC_PASSWORD:?missing}"
: "${IOTP_SIM_MQTT_PASSWORD:?missing}"
: "${IOTP_MQTT_VIEWER_PASSWORD:?missing}"
: "${IOTP_INGEST_MQTT_PASSWORD:?missing}"
: "${IOTP_COMMAND_MQTT_PASSWORD:?missing}"
ORG="${IOTP_SIM_ORG_ID:-demo-org}"
DEV="${IOTP_SIM_DEVICE_ID:-th-001}"
HOST="${IOTP_MQTT_HOST:-mosquitto}"

for v in "$MOSQUITTO_DYNSEC_PASSWORD" "$IOTP_SIM_MQTT_PASSWORD" "$IOTP_MQTT_VIEWER_PASSWORD" "$IOTP_INGEST_MQTT_PASSWORD" "$IOTP_COMMAND_MQTT_PASSWORD"; do
  case "$v" in CHANGE_ME*) echo "provision: .env still has CHANGE_ME placeholders; run 'make env'" >&2; exit 1 ;; esac
done

# Password is passed via -P inside the private compose network only (never logged).
ctrl() { mosquitto_ctrl -h "$HOST" -u admin -P "$MOSQUITTO_DYNSEC_PASSWORD" dynsec "$@" 2>&1 | grep -v -e 'without encryption' -e 'visible on the network' -e '^$' || true; }
# Run a command that may fail only because the object already exists.
ensure() { out="$(ctrl "$@")"; case "$out" in ''|*'already exists'*|*'OK'*) ;; *) echo "provision: '$1 $2' -> $out" >&2; exit 1 ;; esac; }
# addClientRole is not idempotent in 2.1.4 ("Internal error" if present), so check first.
ensure_client_role() { ctrl getClient "$1" | grep -q "Roles:.*\b$2 " || ensure addClientRole "$1" "$2" 1; }

# Device identity: may publish only its own telemetry/status/ack and subscribe only to its own commands.
device() {
  role="device-$ORG-$1"
  base="org/$ORG/dev/$1"
  ensure createRole "$role"
  ensure addRoleACL "$role" publishClientSend "$base/telemetry" allow 10
  ensure addRoleACL "$role" publishClientSend "$base/status" allow 10
  ensure addRoleACL "$role" publishClientSend "$base/cmd/ack" allow 10
  ensure addRoleACL "$role" subscribeLiteral "$base/cmd" allow 10
  ensure createClient "$1" -p "$2"
  ensure setClientPassword "$1" "$2"
  ensure_client_role "$1" "$role"
}
device "$DEV" "$IOTP_SIM_MQTT_PASSWORD"
# The real ESP32 board (firmware/), when .env has its password. [impl REQ-INFRA-008]
ESP="${IOTP_ESP_DEVICE_ID:-esp-001}"
ESP_PW="${IOTP_ESP_MQTT_PASSWORD:-}"
case "$ESP_PW" in CHANGE_ME*) echo "provision: IOTP_ESP_MQTT_PASSWORD is still CHANGE_ME" >&2; exit 1 ;; esac
if [ -n "$ESP_PW" ]; then device "$ESP" "$ESP_PW"; fi

# Development viewer (MQTTX): read-only on the device topic tree. Never deployed beyond a laptop.
ensure createRole dev-viewer
ensure addRoleACL dev-viewer subscribePattern "org/#" allow 10
ensure addRoleACL dev-viewer subscribePattern "sys/dead-letter/#" allow 10
ensure addRoleACL dev-viewer publishClientSend "#" deny 10
ensure createClient dev-viewer -p "$IOTP_MQTT_VIEWER_PASSWORD"
ensure setClientPassword dev-viewer "$IOTP_MQTT_VIEWER_PASSWORD"
ensure_client_role dev-viewer dev-viewer

# Ingest service: subscribe-only on telemetry (shared subscription), may publish only dead letters.
# [impl REQ-INGEST-006]
ensure createRole svc-ingest
ensure addRoleACL svc-ingest subscribePattern '$share/ingest/org/+/dev/+/telemetry' allow 10
ensure addRoleACL svc-ingest publishClientSend 'sys/dead-letter/ingest' allow 10
ensure createClient svc-ingest -p "$IOTP_INGEST_MQTT_PASSWORD"
ensure setClientPassword svc-ingest "$IOTP_INGEST_MQTT_PASSWORD"
ensure_client_role svc-ingest svc-ingest

# Command service: may publish only commands, and read only acks and status (never telemetry).
# Which org a caller may command is checked by the service's API (token bound to one org) and RLS.
# [impl REQ-CMD-009]
ensure createRole svc-command
ensure addRoleACL svc-command publishClientSend 'org/+/dev/+/cmd' allow 10
ensure addRoleACL svc-command subscribePattern 'org/+/dev/+/cmd/ack' allow 10
ensure addRoleACL svc-command subscribePattern 'org/+/dev/+/status' allow 10
ensure createClient svc-command -p "$IOTP_COMMAND_MQTT_PASSWORD"
ensure setClientPassword svc-command "$IOTP_COMMAND_MQTT_PASSWORD"
ensure_client_role svc-command svc-command

echo "provision: broker identities ready (devices '$DEV'${ESP_PW:+ and '$ESP'} in org '$ORG', 'dev-viewer', 'svc-ingest', 'svc-command')"
