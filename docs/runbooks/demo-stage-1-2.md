# Runbook: demo stages 1 and 2 (stack + contract + simulator)

**What you get:** Mosquitto, TimescaleDB and Node-RED running locally, and one simulated
device `th-001` (org `demo-org`) publishing temperature and humidity every 5 seconds.

## 0. Easiest: double-click (Windows)

1. Start Docker Desktop (the script also tries to start it for you).
2. Double-click **`start-demo.cmd`** in `D:\IOT_Dashboard`.

It checks the project files, Docker and Compose, Node/pnpm (warnings only, needed for tests),
`.env` (creates it with random passwords the first time) and the ports 1883, 1880 and 5432.
Each problem is printed with a fix. If all is fine it builds and starts the stack, waits until it
is healthy, and prints the MQTTX settings including the read-only viewer password.
A log of the checks is in `logs\start-demo.log` (git-ignored).

To stop: double-click **`stop-demo.cmd`** (data is kept). To also delete all demo data, run
`.\stop-demo.cmd -DeleteData` in a terminal and type `DELETE` to confirm.

## 1. Start by hand (PowerShell on Windows, no dev container needed)

Docker Desktop must show "Engine running" first.

```powershell
cd D:\IOT_Dashboard
node tools/gen-env.mjs                     # creates .env with random passwords (once)
docker compose --env-file .env -f infra/compose/compose.yaml up -d --build --wait
docker compose --env-file .env -f infra/compose/compose.yaml ps
```

Inside the dev container (or on macOS/Linux) the same is just `make up` and `make ps`.

Expected `ps`: `mosquitto`, `timescaledb`, `node-red` are `healthy`, `simulator` is `Up`,
`mqtt-provision` is `Exited (0)` (it is a one-shot job).

## 2. Watch the data in MQTTX

1. Get the viewer password:
   ```powershell
   Select-String -Path .env -Pattern '^IOTP_MQTT_VIEWER_PASSWORD='
   ```
2. In MQTTX click **+ New Connection** and fill in:
   | Field | Value |
   |---|---|
   | Name | `iotp-local` |
   | Host | `mqtt://` `localhost` |
   | Port | `1883` |
   | Username | `dev-viewer` |
   | Password | the value from step 1 |
   | MQTT Version | `5.0` |
   Leave Client ID as generated. Click **Connect**.
3. Click **+ New Subscription**, topic `org/demo-org/dev/+/telemetry`, QoS `1`, **Confirm**.
4. Set the message view to **JSON**. Every 5 s you see:
   ```json
   { "v": 1, "ts": "...", "seq": 12, "boot": 1, "fw": "0.1.0",
     "metrics": { "temperature": 22.6, "humidity": 53.5 } }
   ```
5. Optional: subscribe to `org/demo-org/dev/+/status`. You get the retained
   `{"v":1,"online":true,...}` at once. Stop the simulator
   (`docker compose --env-file .env -f infra/compose/compose.yaml stop simulator`) and it turns `false`.

`dev-viewer` can only read. Publishing from MQTTX is refused by design (the broker answers "Not authorized").

## 3. Other checks

| What | How |
|---|---|
| Simulator log | `docker compose --env-file .env -f infra/compose/compose.yaml logs -f simulator` |
| Node-RED | Open http://localhost:1880, user `admin`, password `IOTP_NODERED_ADMIN_PASSWORD` from `.env` |
| Database | SQLTools: host `localhost`, port `5432`, db `iotp`, user `postgres`, password `IOTP_DB_PASSWORD`. Run `select extversion from pg_extension where extname='timescaledb';` (expect `2.32.2`). No tables yet: the ingest service creates them in Phase 1. |
| All automated checks | `pnpm install`, `pnpm run build`, `pnpm run test` (unit), then `pnpm --filter @iotp/e2e run test:e2e` (needs the stack running) |

## 4. Stop

```powershell
docker compose --env-file .env -f infra/compose/compose.yaml down        # keeps data
docker compose --env-file .env -f infra/compose/compose.yaml down -v     # also deletes data volumes
```

## Troubleshooting

- `required variable ... is missing a value: run make env`: create `.env` (step 1).
- `mqtt-provision` exits 1 with `CHANGE_ME`: `.env` still has placeholders; delete it and run `node tools/gen-env.mjs` again.
- You changed `IOTP_MQTT_ADMIN_PASSWORD` after the first start: the broker keeps the old one in its volume. Run `down -v` once (deletes broker data) and start again.
- Port already in use (1883, 1880 or 5432): stop the other local Mosquitto/Postgres/Node-RED first.
