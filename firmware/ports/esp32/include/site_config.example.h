/* Site settings for one board. Copy to site_config.h (git-ignored) and fill in.
 * Never commit site_config.h: it holds the Wi-Fi and broker passwords (the repo is public).
 * The MQTT password is IOTP_ESP_MQTT_PASSWORD from the repo's .env (see firmware/README.md). */
#ifndef SITE_CONFIG_H
#define SITE_CONFIG_H

#define IOTP_WIFI_SSID "your-2.4GHz-network"
#define IOTP_WIFI_PASSWORD "your-wifi-password"

/* Your laptop's LAN address, where the demo broker listens for boards (port 1883, no TLS on
 * the laptop only; TLS and per-device certificates come with hardening, CLAUDE.md item 6). */
#define IOTP_MQTT_URI "mqtt://192.168.1.10:1883"
#define IOTP_MQTT_PASSWORD "paste IOTP_ESP_MQTT_PASSWORD from .env"

#define IOTP_ORG_ID "demo-org"
#define IOTP_DEVICE_ID "esp-001"

#define IOTP_SNTP_SERVER "pool.ntp.org"

#endif /* SITE_CONFIG_H */
