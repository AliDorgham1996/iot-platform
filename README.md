# iot-platform

A generic, multi-tenant IoT platform. New customer projects are configuration and plugins, never core edits.
**Not for safety-critical control** (see [ADR-0006](docs/adr/0006-firmware-rules-and-safety-scope.md)).

Status: demo stage 4: simulated device → broker → ingest → TimescaleDB → live dashboard, plus on/off commands with acks, expiry and catch-up, a door contact (digital input) and a 0 to 10 V setpoint (analogue output). ESP32 firmware for the real board is in progress (builds and passes host tests; not yet on hardware). Not released.

## Quick start

Needs Docker Desktop, Node 26 and pnpm 12 (or the dev container in `.devcontainer/`).

```sh
make setup      # pinned dependencies + gitleaks pre-commit hook
make up         # creates .env with random secrets, starts the stack, waits for health
make test       # unit tests
make test-integration   # end-to-end checks against the running stack
```

On Windows, just double-click **`start-demo.cmd`** (and `stop-demo.cmd` to stop). It checks the
requirements, starts everything and prints how to watch the data. Manual PowerShell steps are in
[docs/runbooks/demo-stage-1-2.md](docs/runbooks/demo-stage-1-2.md). It also shows how to watch the data in MQTTX.
New to Node-RED? [docs/runbooks/nodered-getting-started.md](docs/runbooks/nodered-getting-started.md)
has four starter flows for the ESP32 (watch, alert, switch the LED, read stored data).

## Layout

| Path | What |
|---|---|
| `contracts/` | Versioned device contract: JSON Schemas + AsyncAPI ([README](contracts/README.md)) |
| `device-types/` | Device-type catalogue: channels (analog/digital, in/out), units, ranges ([README](device-types/README.md)) |
| `firmware/` | ESP32 firmware: portable C in `common/`, chip code in `ports/esp32/` ([README](firmware/README.md)) |
| `services/simulator/` | Simulated temperature/humidity device ([README](services/simulator/README.md)) |
| `services/ingest/` | MQTT telemetry → TimescaleDB ([README](services/ingest/README.md)) |
| `services/command/` | On/off commands, desired state, acks and expiry ([README](services/command/README.md)) |
| `services/dashboard/` | Interim live chart and relay switch at http://localhost:8090 ([README](services/dashboard/README.md)) |
| `infra/` | Docker Compose stack, broker config, database migrations ([README](infra/README.md)) |
| `tests/e2e/` | Cross-component tests against the running stack |
| `tools/` | Repo scripts: `.env` generator, traceability matrix, licence check |
| `docs/` | ADRs, requirements, architecture, runbooks, security, compliance ([index](docs/README.md)) |

Every component has the same layout: `component.yaml`, `README.md`, `CHANGELOG.md`, `Makefile`,
`src/`, `include/` (public interface), `tests/`, `config/`, `docs/`.

## Make targets

`setup env up down ps logs build test test-integration lint report trace sbom licenses secrets clean` (run `make help`).

## Security

See [SECURITY.md](SECURITY.md). Never commit `.env`; the pre-commit hook and CI run gitleaks.
