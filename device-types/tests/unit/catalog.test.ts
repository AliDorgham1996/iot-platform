import { describe, expect, it } from 'vitest';
import { checkDeviceType, checkOutputValue, findOutput, getDeviceType, outputForCommand, outputs } from '../../include/index.js';

const type = getDeviceType();

describe('device-type catalogue', () => {
  // [test REQ-DT-001]
  it('TST-DT-001 the simulated node declares its five channels with kinds, units and ranges', () => {
    expect(type.channels.map((c) => `${c.name}:${c.kind}`)).toEqual([
      'temperature:analog_in', 'humidity:analog_in', 'door_open:digital_in', 'relay_on:digital_out', 'setpoint:analog_out',
    ]);
    expect(findOutput(type, 'setpoint')).toMatchObject({ unit: 'V', min: 0, max: 10, step: 0.1, command: 'setpoint.set', param: 'value' });
    expect(outputs(type).map((c) => c.name)).toEqual(['relay_on', 'setpoint']);
    expect(outputForCommand(type, 'relay.set')?.name).toBe('relay_on');
    expect(() => getDeviceType('nope')).toThrow(/unknown/);
  });

  // [test REQ-DT-002]
  it('TST-DT-002 bad declarations are refused when loaded', () => {
    const ok = { name: 'x-type', title: 'X', channels: [{ name: 'a', kind: 'analog_in', title: 'A' }] };
    expect(checkDeviceType(ok).name).toBe('x-type');
    expect(() => checkDeviceType({ ...ok, channels: [{ name: 'o', kind: 'analog_out', title: 'O', command: 'o.set', param: 'value' }] })).toThrow(/invalid/); // no range
    expect(() => checkDeviceType({ ...ok, channels: [{ name: 'o', kind: 'analog_out', title: 'O', min: 5, max: 5, command: 'o.set', param: 'value' }] })).toThrow(/min < max/);
    expect(() => checkDeviceType({ ...ok, channels: [ok.channels[0], ok.channels[0]] })).toThrow(/twice/);
    expect(() => checkDeviceType({ ...ok, channels: [{ name: 'd', kind: 'digital_out', title: 'D' }] })).toThrow(/invalid/); // no command
    expect(() => checkDeviceType({ ...ok, channels: [{ name: 'd', kind: 'digital_in', title: 'D', max: 1 }] })).toThrow(/digital/);
  });

  // [test REQ-DT-003]
  it('TST-DT-003 output values are absolute, typed, inside the range and on the step', () => {
    const sp = findOutput(type, 'setpoint')!;
    const relay = findOutput(type, 'relay_on')!;
    expect(checkOutputValue(sp, 0)).toEqual({ ok: true, value: 0 });
    expect(checkOutputValue(sp, 10)).toEqual({ ok: true, value: 10 });
    expect(checkOutputValue(sp, 5.3)).toEqual({ ok: true, value: 5.3 });
    expect(checkOutputValue(sp, 10.1)).toEqual({ ok: false, reason: 'out_of_range' });
    expect(checkOutputValue(sp, -0.1)).toEqual({ ok: false, reason: 'out_of_range' });
    expect(checkOutputValue(sp, 5.25)).toEqual({ ok: false, reason: 'off_step' });
    expect(checkOutputValue(sp, '5')).toEqual({ ok: false, reason: 'bad_type' });
    expect(checkOutputValue(sp, Number.NaN)).toEqual({ ok: false, reason: 'bad_type' });
    expect(checkOutputValue(relay, true)).toEqual({ ok: true, value: true });
    expect(checkOutputValue(relay, 'toggle')).toEqual({ ok: false, reason: 'bad_type' });
  });

  // [test REQ-DT-004]
  it('TST-DT-004 the ESP32 demo node declares its five channels; the LED brightness is 0 to 100 % in steps of 1', () => {
    const esp = getDeviceType('esp32-demo-node');
    expect(esp.channels.map((c) => `${c.name}:${c.kind}`)).toEqual([
      'temperature:analog_in', 'humidity:analog_in', 'motion:digital_in', 'led_on:digital_out', 'led_brightness:analog_out',
    ]);
    const b = findOutput(esp, 'led_brightness')!;
    expect(b).toMatchObject({ unit: '%', min: 0, max: 100, step: 1, command: 'brightness.set', param: 'value' });
    expect(outputForCommand(esp, 'led.set')?.name).toBe('led_on');
    expect(checkOutputValue(b, 42)).toEqual({ ok: true, value: 42 });
    expect(checkOutputValue(b, 42.5)).toEqual({ ok: false, reason: 'off_step' });
    expect(checkOutputValue(b, 101)).toEqual({ ok: false, reason: 'out_of_range' });
    expect(getDeviceType().name).toBe('sim-th-node'); // default unchanged
  });

  // [test REQ-DT-005]
  it('TST-DT-005 only an analogue output may declare a boot default, inside its range and on its step', () => {
    const out = { name: 'o', kind: 'analog_out', title: 'O', min: 0, max: 100, step: 1, command: 'o.set', param: 'value' };
    const t = (c: object) => ({ name: 'x-type', title: 'X', channels: [c] });
    expect(checkDeviceType(t({ ...out, default: 100 })).channels[0]?.default).toBe(100);
    expect(() => checkDeviceType(t({ ...out, default: 101 }))).toThrow(/out_of_range/);
    expect(() => checkDeviceType(t({ ...out, default: 2.5 }))).toThrow(/off_step/);
    expect(() => checkDeviceType(t({ name: 'a', kind: 'analog_in', title: 'A', min: 0, max: 5, default: 1 }))).toThrow(/only analogue outputs/);
    expect(findOutput(getDeviceType('esp32-demo-node'), 'led_brightness')?.default).toBe(100);
  });
});
