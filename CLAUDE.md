# iot-platform demo

> Project brief for Claude Code. Read all of it before writing any code.
> Owner: Ali (Windows, PowerShell, Africa/Cairo time zone). Last updated: 2026-12-07.
> Stack research behind the decisions below: https://claude.ai/artifact/8pu9ZcT1P2ht3kR12WaJmT

---

## 1. Goal

### What we are building

A **generic, multi-tenant IoT SaaS platform for commercial use**. It must be:

- **Hardware-agnostic:** ESP32, STM32, NXP, AVR, Linux gateways, anything that can send data.
- **Protocol-agnostic:** WiFi/MQTT first, then LoRa, LoRaWAN, HTTP, CoAP, cellular and others, each through an adapter.
- **Multi-tenant from day one:** many customer organizations on one platform, each seeing only its own data.

### The core principle

**Every generic thing has generic logic.** The core (SaaS + backend + frontend shell) is stable and is **never edited for a single project**. Each new customer project differs only by **configuration and plugins**:

| Plugin / config | What it describes |
|---|---|
| Device type | JSON Schema of the device's metrics (name, type, unit, min/max, label) and commands |
| Payload decoder | Raw bytes or JSON → metrics (LoRa codecs, binary ESP32/STM frames) |
| Protocol / transport adapter | MQTT, ChirpStack (LoRaWAN), HTTP, CoAP → one internal message format |
| Widget | A React component plus a JSON config schema (gauge, line chart, value card, table, switch...) |
| Rule | Threshold, offline or custom, with actions (email, Telegram, webhook, command) |
| Branding | Logo, colours, domain |

A customer project is a **"project pack"**: one folder in `/projects/<customer>/` holding its device types, decoders, widget layouts, rules and theme, plus a project `.env`. A CLI imports the pack and **one command deploys it**. Target: **a new customer project ready in a few hours, at most a day.**

> **Core rule: never edit core for a project. Add config or a plugin.** If a project seems to need a core change, stop and propose a generic extension point instead.

### Strategy: small demos first, then expand

1. **Demo 1:** a simulated temperature/humidity node with one on/off command (relay), end to end: device → broker → ingest → database → API → live dashboard → command back to the device. Then replace the simulator with **Ali's real ESP32**.
2. **Demo 2:** a deliberately different device, e.g. a **LoRaWAN sensor via ChirpStack**, added only through config and plugins. If Demo 2 needs a core edit, the core is not generic enough yet: fix the core, not the project.
3. Only after both demos work, expand toward a commercial product.

### Future needs (design for them, do not build them yet)

- **Provisioning:** device onboarding, auto-generated broker credentials and ACLs.
- **OTA firmware updates:** start simple (firmware file + SHA-256 + signature, MQTT command, device pulls over HTTPS); look at **Eclipse hawkBit** (EPL-2.0) and **Mender** (open core, advanced features paid) for staged rollouts.
- **Alerts and notifications** (email, Telegram, webhook).
- **Audit logs** (who did what, when).
- **Roles and permissions** (`owner`, `admin`, `viewer`, later custom).
- **Backups** of Postgres and config.
- **Platform monitoring** (Prometheus, Grafana + Loki internally, Uptime Kuma).
- **Billing and usage metering** (devices, messages, storage per org).

### About Ali (how to explain)

Ali has a strong embedded background (ESP32, firmware, sensors) and knows **Node-RED**, but is **new to IoT platforms, backend services and web dashboards**. So:

- Explain every major choice in 1 to 3 plain sentences: what it is and why we use it.
- The first time a web/backend term appears (JWT, migration, hypertable, row-level security, reverse proxy, CORS, WebSocket...), give a one-line explanation.
- Prefer boring, well-known tools over clever ones.

---

## 2. Tools

### Stack decisions

| Layer | Choice | Why (short) |
|---|---|---|
| Core | **Build our own core** | No open-source platform fits a paid, white-label, multi-tenant SaaS under a permissive license (see "Avoid" below). |
| MQTT broker | **Mosquitto 2.1** (EPL-2.0) | Mature, light; the dynamic-security plugin gives per-device users and ACLs. Single node, which is fine for a long time. |
| LoRaWAN (later) | **ChirpStack v4** (MIT) | Built-in tenants, JS codecs, forwards into our MQTT topics. One ChirpStack tenant per customer org. |
| Database | **PostgreSQL + TimescaleDB** | One database for relational data and time-series (`telemetry` hypertable, compression, continuous aggregates). |
| Tenant isolation | **Postgres row-level security (RLS)** | The database itself refuses rows from another org, so a missed `WHERE org_id = ...` in the API cannot leak data. |
| Ingestion (core path) | **Own TypeScript ingest worker** | MQTT shared subscription → decoder plugin → schema validation → normalize → batch insert → publish live update. Typed and testable. |
| Ingestion (extras) | **Node-RED** | Kept for prototypes and per-customer integrations, not on the core hot path (hard to test and isolate per tenant). |
| API | **Node.js + TypeScript + Fastify + Zod** | Lighter and less magic than NestJS. JWT auth, REST for CRUD/history, WebSocket or SSE for live data, publishes commands to MQTT. |
| Frontend | **React + Vite + TypeScript**, Tailwind CSS, shadcn/ui, TanStack Query, Apache ECharts, react-grid-layout | Standard, well documented, exactly what a widget-plugin dashboard needs. |
| Auth | **Own JWT auth** in Fastify for the MVP, designed to swap to OIDC; **Keycloak** (Apache 2.0, Organizations = tenants) later when customers need SSO/MFA. |
| Reverse proxy | **Caddy** | Routes traffic to API and frontend; automatic HTTPS later. |
| Infra | **Docker Compose** | Every service in a container; same setup on the PC and on a VPS. |
| Monitoring (internal) | Prometheus + Alertmanager, Grafana + Loki, Uptime Kuma | For running the platform, never embedded in the customer product. |

### Topic tree and payload

```
org/{orgId}/dev/{deviceId}/telemetry   device → server
org/{orgId}/dev/{deviceId}/status      online/offline (MQTT Last Will)
org/{orgId}/dev/{deviceId}/cmd         server → device
org/{orgId}/dev/{deviceId}/cmd/ack     device → server
```

```json
{ "ts": "2026-12-07T10:00:00Z", "metrics": { "temperature": 24.5, "humidity": 61, "relay1": true } }
```

`ts` is optional (server time if missing). Metric names must exist in the device type schema. Non-JSON devices (LoRa, binary frames) go through a payload decoder first.

Telemetry table (narrow/long format, keeps it generic):

```sql
telemetry(time TIMESTAMPTZ, org_id UUID, device_id UUID, metric TEXT,
          value_num DOUBLE PRECISION NULL, value_bool BOOLEAN NULL, value_text TEXT NULL)
-- hypertable on time; index (device_id, metric, time DESC); RLS on org_id
```

### Avoid / licensing notes

- **ThingsBoard:** do not use as a base. Since v4.4 (Sept 2026) it is under BUSL 1.1 (100-device free limit, no white-label). Use it only as a design reference (device profiles, rule chains, widget bundles).
- **EMQX:** do not plan on it. 5.9+ is BSL; clustering or offering it as a hosted service needs a paid license. Scale Mosquitto by sharding per tenant first.
- **Grafana, Zitadel (v3+):** AGPL. Grafana only for internal monitoring, unmodified. Do not embed in the product.
- **TimescaleDB:** compression, continuous aggregates and retention are under the Timescale License (TSL). An IoT SaaS fits its "value added" clause if customers cannot change the schema and the terms of service mention the TSL. **This needs a lawyer's review before commercial launch.** Fallback: plain Postgres partitioning.
- Keep each third-party component behind an interface, pin versions, and recheck licenses at every major upgrade. This is research, not legal advice.

### Monorepo layout (pnpm workspaces)

```
/infra           docker-compose.yml, Mosquitto config, Caddy config, DB init scripts
/backend         Fastify API + ingest worker (TypeScript)
/frontend        React + Vite app
/nodered-flows   exported Node-RED flows (flows.json), for integrations
/simulator       Node.js device simulator (publishes telemetry, answers commands)
/firmware        ESP32 (PlatformIO) and later other MCUs
/projects        project packs, one folder per customer (config + plugins only)
/docs            architecture notes, short ADRs, how-tos for Ali
/packages/shared shared TypeScript types, Zod schemas, plugin interfaces
```

---

## 3. Environment

Verified on Ali's machine (Windows, PowerShell, Africa/Cairo):

| Tool | Version / state |
|---|---|
| OS / shell | Windows 11, **PowerShell**, execution policy `RemoteSigned` (CurrentUser), WSL2 enabled |
| Git | 2.50.1, identity set |
| GitHub CLI | `gh`, logged in as **AliDorgham1996** |
| VS Code | 1.149, with PlatformIO, ESLint, Prettier, Docker, Tailwind CSS IntelliSense, Thunder Client, GitLens, SQLTools + PostgreSQL driver |
| Node.js | **v26.14.0** (very new: if a package misbehaves, pin an LTS via `.nvmrc` and `"engines"`, and ask Ali before installing nvm-windows) |
| npm | 11.21.3 |
| pnpm | 12.26.0 (installed with `npm -g`; corepack is not bundled with Node 25+) |
| Docker | Docker Desktop, Docker 29.10.1, Compose v5.8.1 (`hello-world` verified). **Docker Desktop must be running before any `docker compose` command.** |
| Python | 3.14.7 |
| winget | available |
| MQTTX | installed (desktop MQTT client to watch topics) |
| Hardware | ESP32 dev board owned by Ali. USB-serial driver (CP210x or CH340) **not yet verified**. |

Project folder: `D:\IOT_Dashboard`. Public GitHub repo: `AliDorgham1996/iot-platform`.

---

## 4. Setup

### How to start

1. Start **Docker Desktop** and wait until it says it is running.
2. Open `D:\IOT_Dashboard` in Claude Code (or VS Code).
3. Copy the env file and start the services (once Phase 0 exists):

```powershell
Copy-Item .env.example .env
```

```powershell
docker compose -f infra/docker-compose.yml up -d
```

```powershell
docker compose -f infra/docker-compose.yml ps
```

### Roadmap

**Phase 0: Repo, local stack, minimal live demo**
- [ ] Monorepo skeleton: pnpm workspace, `.gitignore`, `.gitattributes`, `.env.example`, `README.md`
- [ ] `infra/docker-compose.yml`: Mosquitto, TimescaleDB; Node-RED optional (profile)
- [ ] Simulator: 2 to 3 fake temperature/humidity devices with one relay command
- [ ] Minimal live demo: simulator data visible live in a page
- [ ] `/docs/getting-started.md` for Ali
- [ ] **Success test:** write down the steps for "new project in a few hours" and check they need no core edits

**Phase 1: Ingestion and schema**
- [ ] Migrations: orgs, users, memberships, device_types, devices, telemetry hypertable (compression/retention notes)
- [ ] RLS policies on every tenant table
- [ ] TypeScript ingest worker: subscribe → decode → validate against device type → normalize → batch insert; log rejects
- [ ] Online/offline status via MQTT Last Will
- [ ] Seed: demo org, demo user, demo device type, simulator devices

**Phase 2: API, auth, multi-tenancy**
- [ ] Fastify app, config from env, health endpoint, OpenAPI/Swagger
- [ ] Register/login, password hashing (argon2), JWT access + refresh
- [ ] Org-scoped CRUD for device types and devices; telemetry history with `time_bucket`
- [ ] WebSocket/SSE live stream per org
- [ ] Automated cross-tenant leak tests

**Phase 3: Frontend with live widgets**
- [ ] Vite + React + TS, Tailwind, shadcn/ui, TanStack Query, router
- [ ] Login, org switcher, device list, device detail
- [ ] Widgets as plugins: gauge, line chart, value card, table, switch; live updates

**Phase 4: Configuration, alerts, commands, real ESP32**
- [ ] Device type editor (metrics/commands schema) and widget layout config (react-grid-layout)
- [ ] Dashboards built only from config
- [ ] Alert rules (threshold, offline) and alert list
- [ ] Commands: UI switch → API → MQTT `cmd` → device `ack` → UI feedback
- [ ] Project pack format + import CLI
- [ ] Real ESP32 firmware (PlatformIO) replacing the simulator for one device

**Phase 5: Second demo, security, deployment**
- [ ] Demo 2: LoRaWAN sensor via ChirpStack, added only through a project pack (decoder + adapter + device type)
- [ ] MQTT over TLS (8883), per-device credentials and ACLs generated on device creation
- [ ] Caddy with HTTPS, production Compose profile, Postgres backups
- [ ] Deploy to a VPS; GitHub Actions CI (lint, test, build)

### Working agreements

- **pnpm only** (workspaces). Never mix in npm or yarn lockfiles.
- **Docker Compose** runs all services. API and frontend may run on the host with `pnpm dev` during development.
- **No secrets in git. The repo is public.** Use `.env` (git-ignored) and keep `.env.example` current with safe placeholders. Check every commit for keys, passwords and tokens.
- **Small commits** with clear messages.
- **Ask Ali first** before installing global tools, changing system settings, or touching anything outside `D:\IOT_Dashboard`.
- Quality: TypeScript `strict`, ESLint + Prettier, a few meaningful Vitest tests (especially tenant isolation).
- Ports: MQTT 1883 (8883 TLS), Postgres 5432, Node-RED 1880, API 3000, frontend dev 5173, Caddy 80/443.
- After each phase, give Ali a short "how to run it / how to check it works" note, also saved in `/docs`.
- **Windows caveats:**
  - Give commands in PowerShell syntax; use `;` not `&&` for Windows PowerShell 5.
  - `.gitattributes` with `* text=auto eol=lf`: files mounted into Linux containers must have LF line endings.
  - JSON on the PowerShell command line is painful: put payloads in files or scripts.
  - Forward slashes in Compose files and configs; no spaces in paths.
  - Use named Docker volumes for database data (bind mounts from `D:\` are slow).

---

## 5. My mindset and workflow (Ali)

- I have a big vision: one generic, reusable core that serves many customers and many kinds of hardware.
- Everything should be plug-and-play: a new project is config and plugins, never core changes.
- I learn by building. Demos first, prove them, then expand.
- I want no waste and no delays: small steps that work, then the next step.
- Explain things to me clearly and simply, in plain language.
