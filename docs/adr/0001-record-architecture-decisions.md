# ADR-0001: Record architecture decisions

- Status: Accepted
- Date: 2026-12-08

## Context
The platform is built by one developer with Claude Code across many sessions. Decisions made in chat get lost, and the brief drifted from what was agreed (pnpm/own-JWT vs Keycloak, multi-repo vs monorepo).

## Decision
Every significant decision (technology, structure, contract, security, scope) is an ADR in `docs/adr/`, using `template.md`. `CLAUDE.md` summarises; ADRs are the source of truth. Claude Code proposes an ADR before any change to the core, a contract, or this list.

## Consequences
Reasons survive sessions and are reviewable. Small cost per decision. Superseding instead of editing keeps the history honest.

## Revisit when
Never; this is the process itself.
