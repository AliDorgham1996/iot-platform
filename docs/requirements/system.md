# System requirements

Component requirements live in each component's `docs/requirements.md`. This file holds the cross-cutting ones.
IDs never change meaning; retire an ID instead of reusing it.

| ID | Requirement | Source |
|---|---|---|
| REQ-SYS-001 | The same stack builds and runs on Windows, macOS and Linux with pinned tools and images. | ADR-0008 |
| REQ-SYS-002 | No secret is ever committed; gitleaks runs before every commit and in CI. | §6.2.6 |
| REQ-SYS-003 | Every change keeps `make lint test` green and ships with a traceability link. | §7 |
