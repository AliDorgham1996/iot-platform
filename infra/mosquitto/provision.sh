#!/bin/sh
# Creates the broker identities for local development (dynamic-security plugin).
# Idempotent: safe to run on every `make up`; .env stays the source of truth for passwords.
# [impl REQ-INFRA-003] [impl REQ-INFRA-005]
set -eu

: "${MOSQUITTO_DYNSEC_PASSWORD:?missing}"
: "${IOTP_SIM_MQTT_PASSWORD:?missing}"
: "${IOTP_MQTT_VIEWER_PASSWORD:?missing}"
ORG="${IOTP_SIM_ORG_ID:-demo-org}"
DEV="${IOTP_SIM_DEVICE_ID:-th-001}"
HOST="${IOTP_MQTT_HOST:-mosquitto}"

for v in "$MOSQUITTO_DYNSEC_PASSWORD" "$IOTP_SIM_MQTT_PASSWORD" "$IOTP_MQTT_VIEWER_PASSWORD"; do
  case "$v" in CHANGE_ME*) echo "provision: .env still has CHANGE_ME placeholders; run 'make env'" >&2; exit 1 ;; esac
done

# Password is passed via -P inside the private compose network only (never logged).
ctrl() { mosquitto_ctrl -h "$HOST" -u admin -P "$MOSQUITTO_DYNSEC_PASSWORD" dynsec "$@" 2>&1 | grep -v -e 'without encryption' -e 'visible on the network' -e '^$' || true; }
# Run a command that may fail only because the object already exists.
ensure() { out="$(ctrl "$@")"; case "$out" in ''|*'already exists'*|*'OK'*) ;; *) echo "provision: '$1 $2' -> $out" >&2; exit 1 ;; esac; }
# addClientRole is not idempotent in 2.1.4 ("Internal error" if present), so check first.
ensure_client_role() { ctrl getClient "$1" | grep -q "Roles:.*\b$2 " || ensure addClientRole "$1" "$2" 1; }

# Device identity: may publish only its own telemetry/status/ack and subscribe only to its own commands.
ROLE="device-$ORG-$DEV"
BASE="org/$ORG/dev/$DEV"
ensure createRole "$ROLE"
ensure addRoleACL "$ROLE" publishClientSend "$BASE/telemetry" allow 10
ensure addRoleACL "$ROLE" publishClientSend "$BASE/status" allow 10
ensure addRoleACL "$ROLE" publishClientSend "$BASE/cmd/ack" allow 10
ensure addRoleACL "$ROLE" subscribeLiteral "$BASE/cmd" allow 10
ensure createClient "$DEV" -p "$IOTP_SIM_MQTT_PASSWORD"
ensure setClientPassword "$DEV" "$IOTP_SIM_MQTT_PASSWORD"
ensure_client_role "$DEV" "$ROLE"

# Development viewer (MQTTX): read-only on the device topic tree. Never deployed beyond a laptop.
ensure createRole dev-viewer
ensure addRoleACL dev-viewer subscribePattern "org/#" allow 10
ensure addRoleACL dev-viewer publishClientSend "#" deny 10
ensure createClient dev-viewer -p "$IOTP_MQTT_VIEWER_PASSWORD"
ensure setClientPassword dev-viewer "$IOTP_MQTT_VIEWER_PASSWORD"
ensure_client_role dev-viewer dev-viewer

echo "provision: broker identities ready (device '$DEV' in org '$ORG', 'dev-viewer')"
