# Runbook: demo stages 1 to 4 (stack, simulator, storage, live chart, on/off command, door input, 0-10 V output)

**What you get:** Mosquitto, TimescaleDB and Node-RED running locally, one simulated
device `th-001` (org `demo-org`) publishing temperature and humidity every 5 seconds, the
ingest service storing every reading in TimescaleDB, a live chart at http://localhost:8090,
an on/off switch for the device's (simulated) relay, a door contact (digital input) and a
0 to 10 V setpoint (analogue output).

## 0. Easiest: double-click (Windows)

1. Start Docker Desktop (the script also tries to start it for you).
2. Double-click **`start-demo.cmd`** in `D:\IOT_Dashboard`.

It checks the project files, Docker and Compose, Node/pnpm (warnings only, needed for tests),
`.env` (creates it with random passwords the first time) and the ports 1883, 1880, 5432, 8090
and 8091.
Each problem is printed with a fix. If all is fine it builds and starts the stack, waits until it
is healthy, then opens the tools:

- **MQTTX** starts with a ready-made connection file `.local\mqttx-iotp-local.json` (viewer login,
  password and the telemetry/status subscriptions, taken from `.env`). MQTTX has no way to add a
  connection from outside, so the **first time only** you import it: Settings > Data Recovery >
  JSON > click the file field, press Ctrl+V (the path is on the clipboard) > Confirm. After that,
  just click `iotp-local` > Connect. The import is asked again only if `.env` changes.
- **Dashboard** opens at http://localhost:8090: current temperature and humidity, and a chart
  that grows every 5 s (green "live" dot top right). Pick 15 min to 24 h in "Window".
  The **Door** card shows the door contact (digital input): Open (amber) or Closed (green) and since
  when; the table "Digital input changes" lists each change (see section 3c).
  The **Relay** card has "Turn on" / "Turn off" and shows what you asked for, what the device
  reports, and the last 10 commands with their result (see section 3b).
- **Node-RED** opens in the browser at http://localhost:1880 with the admin password on the
  clipboard: user `admin`, click the password field, Ctrl+V. Let the browser save it.
  First steps and starter flows: [nodered-getting-started.md](nodered-getting-started.md).

No password is printed. `.local\` and `logs\` are git-ignored. Note that Windows clipboard history
(Win+V) keeps copied passwords; clear it if other people use your PC.
A log of the checks is in `logs\start-demo.log`.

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

## 3. Check the stored data (stage 3)

| What | How |
|---|---|
| Live chart | http://localhost:8090. A new point every 5 s; it survives `stop-demo.cmd` + `start-demo.cmd` because data is in the database. |
| Rows in the database | SQLTools as `postgres` (password `IOTP_DB_PASSWORD`): `select time, metric, value_num from iotp.telemetry order by time desc limit 10;` (the superuser sees all orgs) |
| Tenant isolation | As `iotp_reader` (password `IOTP_DB_READER_PASSWORD`): `select count(*) from iotp.telemetry;` returns 0 until you run `select set_config('app.current_org','demo-org',false);` |
| Rejected messages | MQTTX, subscribe to `sys/dead-letter/#`. Each bad message shows a `reason`. |
| Ingest log | `docker compose --env-file .env -f infra/compose/compose.yaml logs -f ingest` (a `stats` line every minute) |

## 3b. Switch the relay (stage 4)

| Try this | What you should see |
|---|---|
| Click **Turn on** | A row "relay.set on · you · sent, waiting" turns "done" within a second; "Device reports: on" and the button turns blue. |
| Click **Turn off** | The same, back to off. Each command has its own id and expires after 30 s. |
| Stop the device: `docker compose --env-file .env -f infra/compose/compose.yaml stop simulator`, then click **Turn on** | Relay shows "offline", the row stays "sent, waiting", then after 30 s "no answer (expired)". "Wanted: on" stays. |
| Start it again: `... start simulator` | Within a few seconds a "catch-up" row appears, then "Device reports: on": the device got the wanted value when it came back. |
| Watch the MQTT traffic | MQTTX (`iotp-local`): subscribe to `org/demo-org/dev/+/cmd` and `org/demo-org/dev/+/cmd/ack`. |
| Command history | SQLTools as `postgres`: `select created_at, name, params, source, state, reason from iotp.commands order by created_at desc limit 10;` |

Results: **done** (device confirmed), **rejected by device** (with a reason such as
`unknown_command`; never retried), **no answer (expired)** (nobody answered within 30 s),
**failed** (the broker was unreachable). The relay is simulated: it starts off whenever the
simulator restarts, and the catch-up then switches it to what you last asked for.

## 3c. Watch the door contact (digital input)

| Try this | What you should see |
|---|---|
| Wait about 30 s | The Door card flips between Open and Closed now and then, with "since hh:mm:ss"; a new row appears in "Digital input changes". |
| MQTTX on `org/demo-org/dev/+/telemetry` | Every message has `"door_open": true/false`. When the door changes, a message comes at once, not only every 5 s. |
| Database | SQLTools as `postgres`: `select time, value_bool from iotp.telemetry where metric = 'door_open' order by time desc limit 10;` |
| Change faster or slower | Put `IOTP_SIM_DOOR_MEAN_S=10` in `.env` and run `start-demo.cmd` again. |

The door is simulated with random changes. A real device sends the same `door_open` metric from a
digital input pin. How device types will declare their channels (analogue and digital, inputs and
outputs) is described in ADR-0012.

## 3d. Set the analogue output (0 to 10 V setpoint)

| Try this | What you should see |
|---|---|
| Move the **Setpoint** slider to 6.5 V, click **Set** | A row "setpoint.set 6.5 V · you" turns "done"; "Device reports: 6.5 V". |
| Try a value outside 0 to 10 V through the API (PowerShell: `Invoke-RestMethod -Method Post -Uri "http://localhost:8090/api/output?device=th-001&channel=setpoint" -ContentType application/json -Body '{"value":12}'`) | Refused with 400 `out_of_range`; nothing is stored or sent. The slider cannot go outside the range anyway. |
| Stop and start the simulator (see 3b) | The setpoint starts at 0 V after the restart, then a "catch-up" row sets it back to what you asked for. |
| See the declaration | `device-types/types/sim-th-node.json`: channels, units, ranges. A new output is a line there (ADR-0012). |

## 4. Other checks

| What | How |
|---|---|
| Simulator log | `docker compose --env-file .env -f infra/compose/compose.yaml logs -f simulator` |
| Node-RED | Open http://localhost:1880, user `admin`, password `IOTP_NODERED_ADMIN_PASSWORD` from `.env` |
| Database | SQLTools: host `localhost`, port `5432`, db `iotp`, user `postgres`, password `IOTP_DB_PASSWORD`. Run `select extversion from pg_extension where extname='timescaledb';` (expect `2.32.2`). |
| Command service log | `docker compose --env-file .env -f infra/compose/compose.yaml logs -f command` (each command sent, acked or timed out) |
| All automated checks | `pnpm install`, `pnpm run build`, `pnpm run test` (unit), then `pnpm --filter @iotp/e2e run test:e2e` (needs the stack running) |

## 5. Stop

```powershell
docker compose --env-file .env -f infra/compose/compose.yaml down        # keeps data
docker compose --env-file .env -f infra/compose/compose.yaml down -v     # also deletes data volumes
```

## Troubleshooting

- `required variable ... is missing a value: run make env`: create `.env` (step 1).
- `mqtt-provision` exits 1 with `CHANGE_ME`: `.env` still has placeholders; delete it and run `node tools/gen-env.mjs` again.
- You changed `IOTP_MQTT_ADMIN_PASSWORD` after the first start: the broker keeps the old one in its volume. Run `down -v` once (deletes broker data) and start again.
- Upgrading from stage 2: `start-demo.cmd` adds the new passwords (`IOTP_INGEST_MQTT_PASSWORD`, `IOTP_DB_INGEST_PASSWORD`, `IOTP_DB_READER_PASSWORD`) to your existing `.env` automatically; existing values are kept.
- Upgrading from stage 3: `start-demo.cmd` adds `IOTP_COMMAND_MQTT_PASSWORD`, `IOTP_COMMAND_API_TOKEN` and `IOTP_DB_COMMAND_PASSWORD` to `.env` automatically.
- Relay card says "State unavailable (503)": the command service is not up; check `docker compose ... logs command`.
- Dashboard shows "no devices registered": `db-migrate` did not run; check `docker compose ... logs db-migrate`.
- Port already in use (1883, 1880, 5432, 8090 or 8091): stop the other local Mosquitto/Postgres/Node-RED first.
