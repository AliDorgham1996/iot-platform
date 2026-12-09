# ESP-IDF component for the ESP32 port. The portable layers in common/ are compiled in here;
# only this folder is chip-specific (CLAUDE.md 6.5).
set(COMMON ${CMAKE_CURRENT_SOURCE_DIR}/../../../common)

idf_component_register(
  SRCS
    "main.c" "app_task.c" "sensor_task.c" "board.c" "dht11.c" "display.c" "net.c"
    "${COMMON}/src/channel.c" "${COMMON}/src/cmd_codec.c" "${COMMON}/src/device_app.c"
    "${COMMON}/src/exec_ring.c" "${COMMON}/src/iso_time.c" "${COMMON}/src/json_writer.c" "${COMMON}/src/seg7.c" "${COMMON}/src/led_pwm.c"
  INCLUDE_DIRS "../include" "${COMMON}/include"
  PRIV_INCLUDE_DIRS "${COMMON}/third_party/jsmn"
  PRIV_REQUIRES esp_driver_gpio esp_driver_ledc esp_event esp_netif esp_timer esp_wifi nvs_flash
)

# Firmware version (keep equal to component.yaml), passed to the code.
target_compile_definitions(${COMPONENT_LIB} PRIVATE IOTP_FW_VERSION="0.1.0")
