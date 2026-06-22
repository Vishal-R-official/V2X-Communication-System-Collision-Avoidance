'use strict';

/**
 * schema.test.js — JSON Schema Validation Tests
 *
 * Tests the telemetry and alert schema validators via validateTelemetry()
 * and validateAlert() from telemetry.js.
 *
 * Covers: valid payloads, missing required fields, out-of-range values,
 * wrong types, extra fields (additionalProperties), and edge cases.
 */

const { validateTelemetry, validateAlert, buildPayload } = require('../src/telemetry');

// ─── Telemetry Schema Tests ───────────────────────────────────────────────────

describe('Telemetry Schema — validateTelemetry()', () => {

  const validBase = {
    vehicle_id: 'VH001',
    timestamp:  '2026-04-27T20:30:00.000Z',
    location:   { lat: 28.6315, lon: 77.2167 },
    speed:      60.5,
    heading:    87.3,
  };

  test('accepts a valid complete telemetry payload', () => {
    const { valid, errors } = validateTelemetry({ ...validBase });
    expect(valid).toBe(true);
    expect(errors).toBeNull();
  });

  test('accepts optional fields: acceleration, altitude, gps_accuracy', () => {
    const { valid } = validateTelemetry({
      ...validBase,
      acceleration: -2.5,
      altitude:     220.0,
      gps_accuracy: 3.2,
    });
    expect(valid).toBe(true);
  });

  test('rejects missing vehicle_id', () => {
    const { vehicle_id, ...rest } = validBase;
    const { valid, errors } = validateTelemetry(rest);
    expect(valid).toBe(false);
    expect(errors.some(e => e.params?.missingProperty === 'vehicle_id')).toBe(true);
  });

  test('rejects missing timestamp', () => {
    const { timestamp, ...rest } = validBase;
    const { valid } = validateTelemetry(rest);
    expect(valid).toBe(false);
  });

  test('rejects missing location', () => {
    const { location, ...rest } = validBase;
    const { valid } = validateTelemetry(rest);
    expect(valid).toBe(false);
  });

  test('rejects missing speed', () => {
    const { speed, ...rest } = validBase;
    const { valid } = validateTelemetry(rest);
    expect(valid).toBe(false);
  });

  test('rejects missing heading', () => {
    const { heading, ...rest } = validBase;
    const { valid } = validateTelemetry(rest);
    expect(valid).toBe(false);
  });

  test('rejects latitude > 90', () => {
    const { valid } = validateTelemetry({ ...validBase, location: { lat: 91.0, lon: 77.2 } });
    expect(valid).toBe(false);
  });

  test('rejects latitude < -90', () => {
    const { valid } = validateTelemetry({ ...validBase, location: { lat: -91.0, lon: 77.2 } });
    expect(valid).toBe(false);
  });

  test('rejects longitude > 180', () => {
    const { valid } = validateTelemetry({ ...validBase, location: { lat: 28.0, lon: 181.0 } });
    expect(valid).toBe(false);
  });

  test('rejects negative speed', () => {
    const { valid } = validateTelemetry({ ...validBase, speed: -1 });
    expect(valid).toBe(false);
  });

  test('rejects speed > 300', () => {
    const { valid } = validateTelemetry({ ...validBase, speed: 301 });
    expect(valid).toBe(false);
  });

  test('rejects heading = 360 (exclusiveMaximum)', () => {
    const { valid } = validateTelemetry({ ...validBase, heading: 360 });
    expect(valid).toBe(false);
  });

  test('rejects heading < 0', () => {
    const { valid } = validateTelemetry({ ...validBase, heading: -1 });
    expect(valid).toBe(false);
  });

  test('accepts heading = 0', () => {
    const { valid } = validateTelemetry({ ...validBase, heading: 0 });
    expect(valid).toBe(true);
  });

  test('accepts heading = 359.99', () => {
    const { valid } = validateTelemetry({ ...validBase, heading: 359.99 });
    expect(valid).toBe(true);
  });

  test('rejects empty vehicle_id string', () => {
    const { valid } = validateTelemetry({ ...validBase, vehicle_id: '' });
    expect(valid).toBe(false);
  });

  test('rejects vehicle_id with spaces (pattern violation)', () => {
    const { valid } = validateTelemetry({ ...validBase, vehicle_id: 'VH 001' });
    expect(valid).toBe(false);
  });

  test('rejects additional unknown properties', () => {
    const { valid } = validateTelemetry({ ...validBase, unknown_field: 'hack' });
    expect(valid).toBe(false);
  });

  test('rejects non-string vehicle_id (number)', () => {
    const { valid } = validateTelemetry({ ...validBase, vehicle_id: 123 });
    expect(valid).toBe(false);
  });

  test('rejects invalid timestamp format (not ISO 8601)', () => {
    const { valid } = validateTelemetry({ ...validBase, timestamp: '27-04-2026' });
    expect(valid).toBe(false);
  });

  test('rejects acceleration out of range (< -20)', () => {
    const { valid } = validateTelemetry({ ...validBase, acceleration: -21 });
    expect(valid).toBe(false);
  });

  test('accepts acceleration = 0', () => {
    const { valid } = validateTelemetry({ ...validBase, acceleration: 0 });
    expect(valid).toBe(true);
  });
});

// ─── Alert Schema Tests ───────────────────────────────────────────────────────

describe('Alert Schema — validateAlert()', () => {

  const validAlert = {
    type:              'collision_warning',
    severity:          'critical',
    target_vehicle_id: 'VH002',
    timestamp:         '2026-04-27T20:34:02.000Z',
    details:           'Head-on collision predicted in 3 seconds',
  };

  test('accepts a valid critical collision alert', () => {
    const { valid } = validateAlert({ ...validAlert });
    expect(valid).toBe(true);
  });

  test('accepts optional fields: source_vehicle_id, ttl, location', () => {
    const { valid } = validateAlert({
      ...validAlert,
      source_vehicle_id: 'VH001',
      ttl:   10,
      location: { lat: 28.6315, lon: 77.2167 },
    });
    expect(valid).toBe(true);
  });

  test('rejects unknown alert type', () => {
    const { valid } = validateAlert({ ...validAlert, type: 'explosion_warning' });
    expect(valid).toBe(false);
  });

  test('rejects unknown severity', () => {
    const { valid } = validateAlert({ ...validAlert, severity: 'catastrophic' });
    expect(valid).toBe(false);
  });

  test('rejects missing details', () => {
    const { details, ...rest } = validAlert;
    const { valid } = validateAlert(rest);
    expect(valid).toBe(false);
  });

  test('rejects empty details string', () => {
    const { valid } = validateAlert({ ...validAlert, details: '' });
    expect(valid).toBe(false);
  });

  test('rejects ttl = 0 (minimum is 1)', () => {
    const { valid } = validateAlert({ ...validAlert, ttl: 0 });
    expect(valid).toBe(false);
  });

  test('rejects ttl > 60', () => {
    const { valid } = validateAlert({ ...validAlert, ttl: 61 });
    expect(valid).toBe(false);
  });
});

// ─── buildPayload() Tests ─────────────────────────────────────────────────────

describe('buildPayload()', () => {

  test('builds a valid payload from a complete vehicle state', () => {
    const { payload, valid, errors } = buildPayload({
      vehicle_id: 'VH001',
      lat:        28.6315,
      lon:        77.2167,
      speed:      60.5,
      heading:    87.3,
    });
    expect(valid).toBe(true);
    expect(errors).toBeNull();
    expect(payload.vehicle_id).toBe('VH001');
    expect(payload.location).toEqual({ lat: 28.6315, lon: 77.2167 });
    expect(payload.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  test('omits acceleration from payload when not provided', () => {
    const { payload } = buildPayload({
      vehicle_id: 'VH001', lat: 28.6315, lon: 77.2167, speed: 60, heading: 0,
    });
    expect(payload.acceleration).toBeUndefined();
  });

  test('includes acceleration when provided', () => {
    const { payload } = buildPayload({
      vehicle_id: 'VH001', lat: 28.6315, lon: 77.2167, speed: 60, heading: 0, acceleration: 1.5,
    });
    expect(payload.acceleration).toBe(1.5);
  });

  test('throws if vehicle_id is missing', () => {
    expect(() => buildPayload({ lat: 28.6, lon: 77.2, speed: 60, heading: 0 })).toThrow();
  });

  test('throws if lat is missing', () => {
    expect(() => buildPayload({ vehicle_id: 'VH001', lon: 77.2, speed: 60, heading: 0 })).toThrow();
  });

  test('rounds coordinates to 7 decimal places', () => {
    const { payload } = buildPayload({
      vehicle_id: 'VH001', lat: 28.631523456789, lon: 77.216723456789, speed: 60, heading: 0,
    });
    const latStr = payload.location.lat.toString();
    const decimals = latStr.includes('.') ? latStr.split('.')[1].length : 0;
    expect(decimals).toBeLessThanOrEqual(7);
  });
});
