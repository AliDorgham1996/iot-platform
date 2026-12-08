# ADR-0006: Firmware coding rules and safety scope

- Status: Accepted
- Date: 2026-12-08
- Supersedes: the "ASIL-D firmware profile" idea

## Context
Ali wants automotive-grade discipline (MISRA, CERT, AUTOSAR-style layering, ASIL-D). ASIL-D is an ISO 26262 process and hardware target: qualified toolchain, lockstep/SEooC MCU, certified RTOS, MC/DC coverage, independent assessment. Espressif's only safety evidence is an IEC 60730 Class B self-test library; the ESP32 has no ISO 26262 or IEC 61508 claim. A false safety claim creates liability.

## Decision
- **MISRA C:2023 and SEI CERT C are coding rules**, enforced by cppcheck (MISRA addon) and clang-tidy in CI, with documented deviations. Not safety claims.
- **AUTOSAR-inspired layering** (Application → Services → HAL → Port) as design vocabulary only. Only `ports/<mcu>/` is chip-specific.
- The firmware quality bar is named the **Safety-Inspired Coding Profile (SICP)**. No ASIL/SIL wording anywhere in code, docs or marketing.
- The project states: **not for safety-critical control.** The cloud is never on a safety path; it monitors and requests, the device decides.
- A real safety function requires a separate, opt-in **Functional Safety Profile** on a suitable safety-rated MCU with its own process, decided by a new ADR. The ESP32 then acts as a non-safety co-processor.
- OTA installs require an on-device safe-state precondition, else report `REJECTED`.

## Consequences
Strong, checkable firmware quality without misleading claims. Portable firmware across MCUs.

## Revisit when
A customer project has a real safety function.
