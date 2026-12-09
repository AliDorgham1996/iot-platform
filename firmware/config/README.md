# firmware: configuration

| What | Where | In git? |
|---|---|---|
| Channels (names, kinds, ranges, commands) | `device-types/types/esp32-demo-node.json` → generated `common/include/device_type_cfg.h` (`make -C firmware gen`) | yes |
| Pin map | `ports/esp32/include/board_pins.h` | yes |
| ESP-IDF options (watchdog, MQTT 5, brown-out, partitions) | `sdkconfig.defaults` | yes |
| Wi-Fi name and password, broker address and password, org and device id | `ports/esp32/include/site_config.h`, copied from `site_config.example.h` | **no** (git-ignored, holds passwords) |
