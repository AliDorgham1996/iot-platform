# device-types: design

- Files are bundled into the package with JSON imports and checked once at module load, so a bad
  declaration fails every service at startup instead of at the first command.
- Only outputs carry `command` and `param`; the command service builds `{name: command, params: {[param]: value}}`
  and the simulator maps a command back to its channel with `outputForCommand`.
- The step check uses a 1e-6 tolerance so decimal values such as 5.3 V (step 0.1) are accepted.
- Next: a `device_type` column in the device registry and project-pack import (Phase 4); then more
  types can be added here without touching services.
