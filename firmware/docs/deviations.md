# firmware: coding-rule deviations (MISRA C:2023 / SEI CERT C)

Coding rules, not safety claims (ADR-0006). Each deviation has a reason and a scope.

| ID | Rule | Scope | Reason |
|---|---|---|---|
| D-001 | MISRA 15.5 (advisory, single exit) | `ports/esp32/src/dht11.c wait_while()` | Early return on a timeout inside a busy-wait keeps the timing loop short; no resource is left open. `common/` has single exits. |
| D-002 | CLAUDE.md 6.3 "no heap after init" | ESP-IDF Wi-Fi, lwIP, esp-mqtt | The vendor stacks allocate internally (connect, reconnect). Our code allocates nothing; heap use is watched in the serial log during HIL runs. |
| D-003 | clang-tidy `clang-analyzer-security.insecureAPI.DeprecatedOrUnsafeBufferHandling` disabled | `common/` | Asks for C11 Annex K (`snprintf_s`, `memset_s`), which newlib and glibc do not provide. All calls use explicit bounds (`snprintf` with `sizeof`, `memset` of the object size). |
| D-004 | MISRA 21.6 (stdio) | `iso_time.c`, `json_writer.c` (`snprintf` only) | Bounded number formatting; no file or console I/O in `common/`. |
| D-005 | Third-party code; MISRA 2.5 for `JSMN_STATIC`/`JSMN_STRICT` in `cmd_codec.c` | `common/third_party/jsmn/` (MIT, 2010 Serge Zaitsev, commit 25647e6) | Not analysed for MISRA; compiled as a system header. It never allocates and works on a caller-provided token array. |
| D-006 | MISRA 8.7 (advisory, external linkage only when used in several units) | public functions of `common/src/` (declared in `common/include/`) | `common/` is the portable library; its callers are in `ports/esp32/` and `tests/unit/`, which the MISRA run does not analyse (they need ESP-IDF or the test harness). Newer cppcheck (2.19) reports every such API function as used in one unit only. Truly local helpers stay `static`. |
