# device-types: threat model

| Threat | Mitigation |
|---|---|
| Tampering: out-of-range or toggling output values | Every output value is checked against the declaration in the command service and again on the device |
| Denial of service: a broken declaration | Checked at load; services refuse to start |
