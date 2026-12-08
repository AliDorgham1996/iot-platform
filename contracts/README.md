# contracts

The versioned device contract (ADR-0004): one source of truth for firmware, simulator, ingest and API.

| File | What |
|---|---|
| `include/v1/telemetry.schema.json` | Device → cloud readings |
| `include/v1/status.schema.json` | Retained online/offline (offline = Last Will) |
| `include/v1/command.schema.json` | Cloud → device command (MQTT 5 expiry + correlation) |
| `include/v1/ack.schema.json` | Device → cloud command result |
| `include/v1/asyncapi.yaml` | Topic tree `org/{orgId}/dev/{deviceId}/...` |
| `include/v1/frozen.json` | SHA-256 lock of the released v1 files |
| `include/index.ts` | Public TypeScript interface: `createValidators()`, `deviceTopic()`, `parseTopic()`, types |

Example telemetry:

```json
{ "v": 1, "ts": "2026-12-08T10:00:00Z", "seq": 42, "boot": 7, "fw": "0.1.0",
  "metrics": { "temperature": 24.5, "humidity": 61 } }
```

## Build and test alone

```sh
make -C contracts test     # build + 24 unit tests (fixtures, topics, AsyncAPI, freeze lock)
```

## Changing the contract

v1.0.0 is **frozen**. A change to any v1 file fails `TST-CONTRACTS-006` on purpose.
Additive change (new optional field, new topic): bump the minor version, run
`pnpm --filter @iotp/contracts freeze`, add a changelog entry. Breaking change: new major
(`include/v2/`), an ADR, and the server keeps accepting v1 (N-1).
