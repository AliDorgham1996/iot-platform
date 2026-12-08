# ADR-0008: Portable toolchain

- Status: Accepted
- Date: 2026-12-08
- Supersedes: "pnpm only" as the project-wide build tool

## Context
The project must build identically on Windows, macOS and Linux and mix TypeScript and C firmware. pnpm covers only the TypeScript side. On Windows, containers reach USB only via usbipd-win and lose it on board reset.

## Decision
- **Dev container** with pinned tools (Node 26, pnpm, PlatformIO, make, cppcheck, clang-tidy, gitleaks).
- **`make` is the single task runner**: same targets at root and in every component (`setup up down build test lint report trace sbom clean`).
- **pnpm workspaces** for TypeScript packages; PlatformIO with pinned platform versions for firmware; lockfiles committed.
- **Pinned Docker images** (exact versions; digests for releases).
- `.gitattributes` (`* text=auto eol=lf`), `.editorconfig`, config only via env vars named `IOTP_<COMPONENT>_<NAME>`.
- **CI matrix** on Linux, Windows and macOS for build and unit tests; Compose integration tests on Linux.
- **Firmware is flashed natively on the host** with PlatformIO; containers build only.

## Consequences
A fresh machine needs Docker, VS Code and PlatformIO, then `make setup`. CI uses more minutes (three OSes), which is acceptable in one public repo.

## Revisit when
CI minutes or build times become a bottleneck.
