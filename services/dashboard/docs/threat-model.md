# dashboard: threat model (STRIDE, short)

| Threat | Mitigation | Still open |
|---|---|---|
| Spoofing: anyone uses the page | Bound to 127.0.0.1 | Login (Keycloak) arrives with the real web app |
| Tampering: injected query params | Slug/integer validation, parameterised SQL | — |
| Information disclosure: other tenants | Fixed org + RLS + reader role (TST-E2E-016) | — |
| XSS | Strict CSP (`script-src 'self'`), values written with `textContent` | — |
| Denial of service: many SSE tabs | Localhost only; one 1-s poll per tab | Connection limits in the real API |
| CSRF: another site switches the relay | POST only with `content-type: application/json` (forces a CORS preflight we never answer), `Origin`/`Sec-Fetch-Site` must be same-origin (TST-DASH-008) | — |
| Elevation: the page commands another org | The command token is bound to the dashboard's org; the command service checks it and RLS (TST-E2E-020) | Per-user rights with Keycloak |
