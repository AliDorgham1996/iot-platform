# Runbook: build, flash and watch the ESP32 firmware (Windows)

For Ali's ESP32 DevKit (ESP32-WROOM-32, micro-USB). Flash natively on Windows with PlatformIO
(CLAUDE.md section 4); containers do not see the USB port reliably.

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
2. Fill in your **2.4 GHz** Wi-Fi name and password. Leave the broker lines as they are until the
   platform side for the board is set up (next stage); the board runs fine without it (sensors,
   LED off, display), it just keeps retrying the broker.
3. `site_config.h` is git-ignored. Never commit it.

Pins are all in `ports/esp32/include/board_pins.h`; task timing in `rtos_config.h`.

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
W (…) net: MQTT disconnected          <- normal until the board is set up on the platform
```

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
