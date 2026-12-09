# Runbook: Node-RED for beginners (with the demo's ESP32)

**What you get:** four ready-made flows on your own demo, each one a small lesson:

1. watch every message the ESP32 `esp-001` sends,
2. raise an alert when the temperature or the humidity goes above a limit,
3. switch the LED and set its brightness from Node-RED,
4. read the last 15 minutes of stored data and get min / average / max.

You need the demo running (`start-demo.cmd`). For flow 1 to 3 to show real data, the ESP32 must be
online (see `firmware-esp32.md`).

## 0. Ten words of Node-RED

- **Node**: one box. It gets a message on the left, does one thing, sends a message on the right.
- **Wire**: the line between two nodes. Messages travel along it.
- **Flow**: a tab full of nodes and wires.
- **msg**: the message. The important part is `msg.payload` (the data) and `msg.topic` (its name).
- **Deploy**: the red button, top right. Nothing you change runs until you press it.
- **Debug tab**: the bug icon in the right sidebar. A green **debug** node prints there.
- **Inject**: the blue node with a square button on its left. Click the square to send a message.

## 1. Open Node-RED and log in

1. Start the demo: double-click `start-demo.cmd`. At the end it opens Node-RED in the browser and
   copies the Node-RED password to the clipboard.
2. If the browser did not open: go to **http://localhost:1880**. It opens only on this PC.
3. Log in: user **`admin`**, password = the value of **`IOTP_NODERED_ADMIN_PASSWORD`** in
   `D:\IOT_Dashboard\.env` (open `.env` with Notepad; copy what is after the `=`).

## 2. Import the starter flows (once)

1. Click the **menu** (three lines, top right) → **Import**.
2. Click **select a file to import** and pick
   `D:\IOT_Dashboard\infra\node-red\starter-flows.json`.
3. Click **Import**. A new tab **iotp starter** appears with four boxes (groups), numbered 1 to 4.
4. Click **Deploy** (red, top right).
5. Under the two purple **mqtt in** nodes you should see a green dot and **connected**.
6. Open the **Debug** tab: click the **bug icon** in the right sidebar.

If Node-RED says some nodes "already exist", choose **Import copy** only if you want a second copy;
normally pick **Replace** (or delete the old tab first: double-click the tab name → **Delete**).

## 3. Flow 1: watch the ESP32 telemetry

- The purple node **esp-001 telemetry** listens on the MQTT topic
  `org/demo-org/dev/esp-001/telemetry`. Every 5 s (and at once on motion) the board sends one message.
- **metrics** prints only the readings, like
  `{ temperature: 22, humidity: 60, motion: false, led_on: false, led_brightness: 100 }`.
  Its status under the node shows the last temperature.
- **whole message** is switched off (grey square on its right). Click the square to switch it on:
  now you also see the topic, the sequence number and the time. Click again to switch it off.

Try: wave at the PIR. A message with `motion: true` arrives at once.

## 4. Flow 2: alert on a limit

- **check limits** is a **function** node (JavaScript). Double-click it to read it.
- The limits are the first two lines: `TEMP_MAX = 30` and `HUM_MAX = 70`.
- It prints only when the state changes ("ALERT: ..." and later "OK: ... back to ..."), not every 5 s.
  The dot under the node is red while a value is above its limit, green when all is fine.

Try: set `HUM_MAX = 40` (below your room), click **Done**, then **Deploy**. Within 5 s the Debug tab
shows `ALERT: humidity ... is above 40 %RH`. Breathe on the DHT11 for a faster test. Set it back.

## 5. Flow 3: switch the LED

- Click the square on **LED on**, **LED off** or **brightness 30 %**.
- **command result** shows `status: 202` (accepted and sent). The LED changes, and the dashboard's
  command table shows the same command as **done**.
- **command and ack on the wire** shows what really travels to the board, the contract v1 command:

  ```json
  { "v": 1, "id": "3f1c…", "name": "led.set", "params": { "on": true }, "ts": "2026-12-09T07:15:10Z" }
  ```

  and the board's answer on `.../cmd/ack`: `{ "v": 1, "id": "3f1c…", "state": "SUCCEEDED", … }`.

**Why not an "mqtt out" node straight to the board?** The command service does more than publish:
it stores the wanted value (so the board gets it back after a restart), sets the MQTT 5 expiry,
tracks the ack and keeps a history. A raw publish would skip all of that, so the broker does not
allow it: Node-RED's broker login (`dev-viewer`) can only read. Node-RED therefore asks the command
service, exactly like the dashboard does, with its own token.

Try: change **brightness 30 %** to `55` (double-click it, edit the payload, **Done**, **Deploy**,
click it). Try `150`: you get `status: 400` and `out_of_range`; the board is never asked.

## 6. Flow 4: read stored data

- Click the square on **last 15 min**. **summary** shows, per metric, how many points, min, average
  and max, for example `temperature: { points: 180, min: 21.8, avg: 22.1, max: 22.6 }`.
- It asks the dashboard's read API (`http://dashboard:8090/api/history?device=esp-001&minutes=15`).
  That API uses the read-only database login and only sees your org (row-level security), so
  Node-RED never needs a database password.

Try: change `minutes=15` to `minutes=60` in the **dashboard history API** node.

## 7. Safety rules (please keep them)

- **Never type a password or token into a node.** The flows read them from environment variables
  that Docker Compose fills from `.env`: `${IOTP_NODERED_MQTT_PASSWORD}` in the broker settings,
  `env.get('IOTP_NODERED_COMMAND_TOKEN')` in a function. `.env` is never committed.
- Your edited flows are saved in the Docker volume `node-red-data` when you press Deploy, not in
  git. To share a flow: select it → menu → **Export** → **Download**. The export never contains
  credentials. Check the file for passwords before you commit it.
- Node-RED is internal only: it listens on `127.0.0.1:1880`, needs the admin login, and cannot run
  shell commands, touch files or install extra nodes (ADR-0005, REQ-INFRA-004).
- Names used: org `demo-org`, devices `th-001` (simulator) and `esp-001` (ESP32). To watch the
  simulator, double-click **esp-001 telemetry** and change `esp-001` to `th-001` in the topic.

## 8. Troubleshooting

| You see | Fix |
|---|---|
| mqtt in nodes say **disconnected** | Restart the demo (`stop-demo.cmd`, `start-demo.cmd`). If it stays, the broker login in `.env` (`IOTP_MQTT_VIEWER_PASSWORD`) changed while Node-RED was running. |
| **command result** shows `status: 401` | The token is missing: restart the demo once, it adds `IOTP_NODERED_COMMAND_TOKEN` to `.env`. |
| `status: 404` with `device not found` | The device id is wrong, or the ESP32 is not registered (see `firmware-esp32.md`). |
| `status: 202` but the LED does nothing | The board is offline: the command expires after 30 s, and the board gets the wanted value when it comes back. |
| Nothing in the Debug tab | Is the debug node's square green (on)? Is the filter at the top of the Debug tab set to **all nodes**? |
| The login page refuses the password | Copy it again from `.env` (no spaces). It changes only if `.env` is recreated. |
