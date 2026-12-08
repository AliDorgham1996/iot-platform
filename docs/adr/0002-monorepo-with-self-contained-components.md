# ADR-0002: Monorepo with self-contained components

- Status: Accepted
- Date: 2026-12-08
- Supersedes: the earlier idea of separate private repos linked from a public meta repo

## Context
Ali wants each software component to be self-contained (code, tests, reports, design, config, HW docs, integration description, build files) and to protect commercial code. Separate private repos pinned by a **public** meta repo was considered. Research found that this leaks repo names and the component list via `.gitmodules`, gives outsiders a tree they cannot build, multiplies CI minutes and token setup, and makes cross-component changes slow for a solo developer.

## Decision
- One repository (`iot-platform`) now.
- Every component follows the same self-contained layout: `component.yaml`, `README.md`, `CHANGELOG.md`, `Makefile`, `src/`, `include/`, `tests/`, `config/`, `docs/`, generated `reports/`.
- Components depend on each other only via `include/` or `contracts/`; no cycles. SemVer per component with tags `<component>/vX.Y.Z`.
- No public meta repo that pins private repos, and no git submodules.

## Consequences
One CI, one clone, atomic cross-component changes. Boundaries are enforced by layout and lint, not by repo walls. Code in this repo is public, so anything that must stay private is not committed here until a split happens.

## Revisit when
A component must be sold or licensed separately, another team owns it, or it must be private. Then move it, unchanged, to a private repo and consume it as a pinned, versioned package; if a manifest repo is needed, make it private too.
