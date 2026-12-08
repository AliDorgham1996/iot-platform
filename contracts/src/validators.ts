// Ajv validators compiled from the v1 schemas. Strict mode: a schema mistake fails at startup.
// [impl REQ-CONTRACTS-006]
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import ackSchema from '../include/v1/ack.schema.json' with { type: 'json' };
import commandSchema from '../include/v1/command.schema.json' with { type: 'json' };
import statusSchema from '../include/v1/status.schema.json' with { type: 'json' };
import telemetrySchema from '../include/v1/telemetry.schema.json' with { type: 'json' };
import type { AckV1, CommandV1, StatusV1, TelemetryV1 } from './types.js';

// ajv-formats ships CommonJS; under NodeNext the plugin function is its .default export.
const addFormats = addFormatsModule.default;

/** Largest telemetry payload accepted, in bytes (CLAUDE.md §6.3). */
export const MAX_TELEMETRY_BYTES = 1024;

export const schemas = {
  telemetry: telemetrySchema,
  command: commandSchema,
  ack: ackSchema,
  status: statusSchema,
} as const;

export interface ContractValidators {
  telemetry: ValidateFunction<TelemetryV1>;
  command: ValidateFunction<CommandV1>;
  ack: ValidateFunction<AckV1>;
  status: ValidateFunction<StatusV1>;
}

export function createValidators(): ContractValidators {
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  addFormats(ajv, ['date-time', 'uuid']);
  return {
    telemetry: ajv.compile<TelemetryV1>(telemetrySchema),
    command: ajv.compile<CommandV1>(commandSchema),
    ack: ajv.compile<AckV1>(ackSchema),
    status: ajv.compile<StatusV1>(statusSchema),
  };
}
