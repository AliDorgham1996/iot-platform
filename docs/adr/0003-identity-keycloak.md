# ADR-0003: Identity with Keycloak Organizations

- Status: Accepted
- Date: 2026-12-08
- Supersedes: own JWT auth in Fastify (earlier brief)

## Context
A commercial multi-tenant SaaS needs login, password policy, MFA, SSO for business customers, roles and an org claim in tokens. Hand-building these is security-critical work. Keycloak (Apache 2.0) supports Organizations fully since 26.0. It adds a JVM service, which is a real cost for a solo developer.

## Decision
- Keycloak is the identity provider, run in Compose.
- **One realm** with **Organizations**; an org = a tenant. No realm-per-tenant.
- The API validates OIDC access tokens and reads the org claim; it never issues its own user tokens.
- Org membership and roles (`owner`, `admin`, `viewer`) are authoritative in Keycloak only. The DB keeps `org_id` references, not a second membership table.
- Devices do not use Keycloak; they use broker credentials (ADR-0005).

## Consequences
MFA, SSO and password handling come for free and are battle-tested. More memory and one more service to back up and upgrade. Local dev needs a realm export (no secrets) in `infra/keycloak/`.

## Revisit when
Keycloak resource use blocks the target VPS size, or a lighter OIDC provider with Organizations becomes clearly better.
