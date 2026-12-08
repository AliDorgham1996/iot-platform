# contracts: threat model (STRIDE, short)

| Threat | Example | Mitigation |
|---|---|---|
| Spoofing | Payload claims another tenant (`"orgId": "x"`) | No tenant field in payloads; unknown fields rejected; tenant comes from the credential (ADR-0005) |
| Tampering | Silent schema edit weakens validation | Freeze lock test, ADR for breaking change |
| Repudiation | Device denies sending a command result | Ack carries command id; audit log arrives with the API (Phase 2/4) |
| Information disclosure | Free-text fields leak data | Strings capped (64/128 chars); no personal-data fields in v1 |
| Denial of service | Huge or deeply nested payloads | 32 metrics max, string limits, 1 KB budget, flat metric values |
| Elevation of privilege | Topic wildcard injected as id | Topic helpers reject non-slug ids (`+`, `#`, `/`) |
