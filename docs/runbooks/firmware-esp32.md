# Runbook: build, flash and watch the ESP32 firmware (Windows)

For Ali's ESP32 DevKit (ESP32-WROOM-32, micro-USB). Flash natively on Windows with PlatformIO
(CLAUDE.md section 4); containers do not see the USB port reliably.

> **One working folder:** `D:\IOT_Dashboard\firmware`, the folder with `platformio.ini`. Open
> that folder in VS Code / PlatformIO and run every `pio` command there. Do not open
> `firmware\ports\esp32`: it holds only the ESP32 sources (`include\`, `src\`), so PlatformIO
> finds no project in it.

## 0. Once: check the USB driver

1. Plug the board in with a **data** USB cable (some cables only charge).
2. Open **Device Manager** → **Ports (COM & LPT)**. You should see one of:
   - `Silicon Labs CP210x USB to UART Bridge (COMx)`
   - `USB-SERIAL CH340 (COMx)` or `USB-Enhanced-SERIAL CH9102 (COMx)`
3. Note the `COMx` number. If the board shows under "Other devices" with a yellow mark instead,
   install the driver for that chip: Silicon Labs "CP210x VCP" for CP210x, WCH "CH341SER" for
   CH340/CH9102 (from the chip maker's site), then unplug and replug.

## 1. Once: site settings (Wi-Fi and broker)

1. In `D:\IOT_Dashboard\firmware\ports\esp32\include\` copy `site_config.example.h` to
   `site_config.h` (same folder).
2. Fill in your **2.4 GHz** Wi-Fi name and password, and the broker lines from section 1b.
3. `site_config.h` is git-ignored. Never commit it.

## 1b. Once: connect the board to the platform

The platform registers `esp-001` itself (broker login, access rules, device row). You only open the
broker to your home network and copy its password into the firmware.

1. Stop the demo (`stop-demo.cmd`, keep the data).
2. In `D:\IOT_Dashboard\.env` set `IOTP_MQTT_BIND=0.0.0.0`. Default `127.0.0.1` means this PC only.
   Plain MQTT with passwords: do this on your **home** network only, never on public Wi-Fi.
3. Start the demo (`start-demo.cmd`). It adds `IOTP_ESP_DEVICE_ID` and a fresh
   `IOTP_ESP_MQTT_PASSWORD` to `.env` if they are missing.
4. Allow port 1883 through the Windows firewall, private networks only (PowerShell **as admin**):

   ```powershell
   New-NetFirewallRule -DisplayName "iotp MQTT 1883 (LAN demo)" -Direction Inbound -Protocol TCP -LocalPort 1883 -Profile Private -Action Allow
   ```

   Your Wi-Fi must be set to **Private** in Windows (Settings, Network, Wi-Fi, your network).
   Remove the rule later with `Remove-NetFirewallRule -DisplayName "iotp MQTT 1883 (LAN demo)"`.
5. Find the PC's address: `ipconfig`, the **IPv4 Address** of the Wi-Fi adapter, e.g. `192.168.1.23`.
6. In `site_config.h` set:
   - `IOTP_MQTT_URI` to `"mqtt://192.168.1.23:1883"` (your address),
   - `IOTP_MQTT_PASSWORD` to the value of `IOTP_ESP_MQTT_PASSWORD` from `.env`,
   - `IOTP_ORG_ID "demo-org"` and `IOTP_DEVICE_ID "esp-001"` (must match `.env`).

If the PC's address changes (new DHCP lease), update `IOTP_MQTT_URI` and flash again.

Pins are all in `firmware\ports\esp32\include\board_pins.h`; task timing in `rtos_config.h` (same folder).

## 2. Open the firmware in VS Code

Two ways; both work.

- **A. Only the firmware (simplest for firmware work):** PlatformIO icon (ant head) on the left
  → **PIO Home** → **Open Project** → choose `D:\IOT_Dashboard\firmware` (the folder with
  `platformio.ini`). PlatformIO then sets up IntelliSense by itself after the first build.
- **B. The whole repo** (`D:\IOT_Dashboard`): the repo's `.vscode/c_cpp_properties.json` points
  the C/C++ extension at the firmware's include folders and at ESP-IDF in
  `%USERPROFILE%\.platformio`. In the bottom-right status bar pick the C/C++ configuration
  **"ESP32 firmware (PlatformIO)"**. After the first build (step 3) also run
  `pio run -t compiledb` once in `firmware\`; then IntelliSense uses the exact include paths and
  defines of the build, and red squiggles under `esp_log.h`, `freertos/FreeRTOS.h`, `nvs.h`
  and so on go away. Before the first build ESP-IDF is not downloaded yet, so those includes
  are red: that is the editor, not a build error.

Recommended extensions (VS Code offers them from `.vscode/extensions.json`): PlatformIO IDE,
C/C++. **CMake Tools is not needed**; if it asks to configure, choose "Never". If it already
wrote `"cmake.sourceDirectory"` into `.vscode/settings.json`, discard that local change:
`git checkout -- .vscode/settings.json` (it is safe; the setting only pointed CMake Tools at the
firmware folder).

## 3. Build

In VS Code: PlatformIO toolbar at the bottom → **✓ Build**. Or open a PlatformIO terminal
(PlatformIO sidebar → Quick Access → Miscellaneous → **New Terminal**) and run:

```powershell
cd D:\IOT_Dashboard\firmware
pio run
```

Then, once, for editor IntelliSense (writes `firmware\compile_commands.json`, git-ignored):

```powershell
pio run -t compiledb
```

The **first** build downloads the pinned espressif32 9.0.0 platform, ESP-IDF 6.1.1, the Xtensa
toolchain and esp-mqtt 1.1.0 (about 1 to 2 GB, 10 to 20 minutes). Later builds take under a
minute. It ends with `[SUCCESS]`. A message about a missing `site_config.h` means step 1 is not
done.

Outside VS Code, `pio` is at `%USERPROFILE%\.platformio\penv\Scripts\pio.exe`.

## 4. Flash

```powershell
pio run -t upload                      # finds the port by itself
pio run -t upload --upload-port COM5   # or name it (your COMx from step 0)
```

Or the **→ Upload** button. If it stops at `Connecting....___` or says "Wrong boot mode":
hold **BOOT**, tap **EN** (reset), release BOOT when "Connecting" appears. Close any serial
monitor first: only one program can use the COM port.

## 5. Watch the serial log

```powershell
pio device monitor        # 115200 baud; Ctrl+C to quit
```

Or the **plug** button. Expected after a reset:

```
I (…) main: iotp firmware, device type esp32-demo-node, boot 1
I (…) net: Wi-Fi connected
I (…) app: free stack: iotp_app … of 6144 B, iotp_sensor … of 3072 B
I (…) net: MQTT connected
```

Then in the dashboard pick **esp-001 · ESP32 demo node**: temperature and humidity update every
5 s. `MQTT disconnected` repeating means: wrong IP or password in `site_config.h`, firewall rule
missing, Wi-Fi set to Public, or `IOTP_MQTT_BIND` still `127.0.0.1`.

## 5b. Check the PIR, the LED and the display

- **PIR:** after power-up a PIR (HC-SR501) needs about 30 to 60 s to settle. Then wave a hand in
  front of it. The serial log shows `app: motion: true`, and after the PIR's hold time
  (orange "Tx" potentiometer, about 3 s at minimum) `app: motion: false`. On the dashboard the
  **Motion** card changes and each change appears in "Digital input changes".
- **LED:** on the dashboard pick `esp-001`, press **Turn on** in the LED card. The blue LED on
  GPIO2 lights, the log shows `app: command ack: {... "SUCCEEDED" ...}`, and the card says
  "Device matches what you asked for". **Turn on / Turn off** is the switch; the
  **brightness** slider sets how bright it is while it is on (100 % after every boot). The
  steps are gamma-corrected, so 50 % looks about half as bright; below about 10 % it is very dim.
- **Display** (`BOARD_HAS_DISPLAY 1`): the temperature for 3 s, then the humidity for 3 s with the
  decimal point lit. If it looks wrong, see the comments next to `BOARD_DISP_*` in `board_pins.h`.

`boot` goes up by one on every reset. `DHT11 read failed` means check the DHT11 wiring (GPIO4).

## 6. Without a board: tests on the PC

In the dev container (or any shell with a C compiler and Node): `make -C firmware test` runs
the host unit tests and the contract check; `make -C firmware lint` runs clang-tidy and cppcheck.

## Troubleshooting

| Symptom | Fix |
|---|---|
| No COM port | Other cable (data, not charge-only); driver from step 0 |
| `Access is denied` on COMx | Close the serial monitor, MQTTX, Arduino IDE or anything else using the port |
| `site_config.h ... fill it in` | Do step 1 |
| Wi-Fi never connects | 2.4 GHz network? Password correct? The board refuses open networks by design |
| Board resets when the LED or a part switches | Power: use a better USB port or a powered hub |
| Brown-out messages | Same as above; the board resets cleanly on low voltage by design |
