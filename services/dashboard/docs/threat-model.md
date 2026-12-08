# dashboard: threat model (STRIDE, short)

| Threat | Mitigation | Still open |
|---|---|---|
| Spoofing: anyone uses the page | Bound to 127.0.0.1 | Login (Keycloak) arrives with the real web app |
| Tampering: injected query params | Slug/integer validation, parameterised SQL | — |
| Information disclosure: other tenants | Fixed org + RLS + reader role (TST-E2E-016) | — |
| XSS | Strict CSP (`script-src 'self'`), values written with `textContent` | — |
| Denial of service: many SSE tabs | Localhost only; one 1-s poll per tab | Connection limits in the real API |
