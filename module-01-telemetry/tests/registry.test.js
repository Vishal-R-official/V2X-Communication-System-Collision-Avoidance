'use strict';

/**
 * registry.test.js — VehicleRegistry Unit Tests
 *
 * Tests the VehicleRegistry class in full isolation (no MQTT, no broker).
 *
 * Covers:
 *   - registerVehicle: JWT issuance, idempotency, invalid input
 *   - updateVehicle: state update, auto-register, status classification
 *   - getVehicle: single lookup, missing vehicle
 *   - getActiveVehicles: time-window filtering
 *   - expireStaleVehicles: stale status marking
 *   - deregisterVehicle: removal and events
 *   - verifyToken: valid / expired / tampered token
 *   - getStats: counters
 */

// Set required env vars before importing the module
process.env.JWT_SECRET = 'test_secret_for_registry_tests_32ch';
process.env.JWT_EXPIRES_IN = '1h';

const { VehicleRegistry } = require('../src/vehicle-registry');
const jwt = require('jsonwebtoken');

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeTelemetry(overrides = {}) {
  return {
    vehicle_id: 'VH001',
    timestamp:  new Date().toISOString(),
    location:   { lat: 28.6315, lon: 77.2167 },
    speed:      60.5,
    heading:    87.3,
    ...overrides,
  };
}

// ─── registerVehicle() ────────────────────────────────────────────────────────

describe('VehicleRegistry.registerVehicle()', () => {
  let reg;
  beforeEach(() => { reg = new VehicleRegistry(); });

  test('returns a valid JWT token for a new vehicle', () => {
    const { token, alreadyExisted } = reg.registerVehicle('VH001');
    expect(typeof token).toBe('string');
    expect(token.split('.').length).toBe(3);  // JWT has 3 parts
    expect(alreadyExisted).toBe(false);
  });

  test('JWT payload contains correct vehicle_id and issuer', () => {
    const { token } = reg.registerVehicle('VH001');
    const decoded = jwt.verify(token, 'test_secret_for_registry_tests_32ch');
    expect(decoded.vehicle_id).toBe('VH001');
    expect(decoded.iss).toBe('v2x-telemetry-core');
    expect(decoded.sub).toBe('VH001');
  });

  test('JWT payload contains unique jti (nonce)', () => {
    const { token: t1 } = reg.registerVehicle('VH001');
    const { token: t2 } = reg.registerVehicle('VH002');
    const d1 = jwt.decode(t1);
    const d2 = jwt.decode(t2);
    expect(d1.jti).toBeDefined();
    expect(d1.jti).not.toBe(d2.jti);
  });

  test('second registration for same ID returns the same token (idempotent)', () => {
    const { token: t1, alreadyExisted: ae1 } = reg.registerVehicle('VH001');
    const { token: t2, alreadyExisted: ae2 } = reg.registerVehicle('VH001');
    expect(t1).toBe(t2);
    expect(ae1).toBe(false);
    expect(ae2).toBe(true);
  });

  test('multiple vehicles have distinct tokens', () => {
    const { token: t1 } = reg.registerVehicle('VH001');
    const { token: t2 } = reg.registerVehicle('VH002');
    const { token: t3 } = reg.registerVehicle('VH003');
    expect(new Set([t1, t2, t3]).size).toBe(3);
  });

  test('throws TypeError for empty vehicle_id', () => {
    expect(() => reg.registerVehicle('')).toThrow(TypeError);
  });

  test('throws TypeError for non-string vehicle_id', () => {
    expect(() => reg.registerVehicle(null)).toThrow(TypeError);
    expect(() => reg.registerVehicle(123)).toThrow(TypeError);
    expect(() => reg.registerVehicle(undefined)).toThrow(TypeError);
  });

  test('emits vehicle:registered event', () => {
    const handler = jest.fn();
    reg.on('vehicle:registered', handler);
    reg.registerVehicle('VH010');
    expect(handler).toHaveBeenCalledWith({ vehicle_id: 'VH010' });
  });

  test('stats.registered increments', () => {
    reg.registerVehicle('VH001');
    reg.registerVehicle('VH002');
    expect(reg.stats.registered).toBe(2);
  });

  test('re-registration does NOT increment stats.registered', () => {
    reg.registerVehicle('VH001');
    reg.registerVehicle('VH001');  // duplicate
    expect(reg.stats.registered).toBe(1);
  });
});

// ─── updateVehicle() ──────────────────────────────────────────────────────────

describe('VehicleRegistry.updateVehicle()', () => {
  let reg;
  beforeEach(() => {
    reg = new VehicleRegistry();
    reg.registerVehicle('VH001');
  });

  test('updates location correctly', () => {
    reg.updateVehicle('VH001', makeTelemetry({ location: { lat: 28.6400, lon: 77.2200 } }));
    const v = reg.getVehicle('VH001');
    expect(v.location).toEqual({ lat: 28.6400, lon: 77.2200 });
  });

  test('updates speed and heading correctly', () => {
    reg.updateVehicle('VH001', makeTelemetry({ speed: 90, heading: 180 }));
    const v = reg.getVehicle('VH001');
    expect(v.speed).toBe(90);
    expect(v.heading).toBe(180);
  });

  test('sets status to "idle" when speed < 5', () => {
    reg.updateVehicle('VH001', makeTelemetry({ speed: 0 }));
    expect(reg.getVehicle('VH001').status).toBe('idle');
  });

  test('sets status to "idle" at speed = 4.9', () => {
    reg.updateVehicle('VH001', makeTelemetry({ speed: 4.9 }));
    expect(reg.getVehicle('VH001').status).toBe('idle');
  });

  test('sets status to "active" when speed >= 5', () => {
    reg.updateVehicle('VH001', makeTelemetry({ speed: 5 }));
    expect(reg.getVehicle('VH001').status).toBe('active');
  });

  test('sets status to "active" at highway speed', () => {
    reg.updateVehicle('VH001', makeTelemetry({ speed: 100 }));
    expect(reg.getVehicle('VH001').status).toBe('active');
  });

  test('increments message_count on each update', () => {
    reg.updateVehicle('VH001', makeTelemetry());
    reg.updateVehicle('VH001', makeTelemetry());
    reg.updateVehicle('VH001', makeTelemetry());
    expect(reg.getVehicle('VH001').message_count).toBe(3);
  });

  test('updates last_seen timestamp on every call', () => {
    reg.updateVehicle('VH001', makeTelemetry());
    const before = reg.getVehicle('VH001').last_seen;
    reg.updateVehicle('VH001', makeTelemetry());
    const after = reg.getVehicle('VH001').last_seen;
    // Both should be valid ISO strings; after >= before
    expect(new Date(after).getTime()).toBeGreaterThanOrEqual(new Date(before).getTime());
  });

  test('auto-registers unknown vehicle on first update', () => {
    expect(reg.getVehicle('UNKNOWN')).toBeNull();
    reg.updateVehicle('UNKNOWN', makeTelemetry({ vehicle_id: 'UNKNOWN' }));
    expect(reg.getVehicle('UNKNOWN')).not.toBeNull();
  });

  test('emits vehicle:updated event with sanitized state (no token)', () => {
    const handler = jest.fn();
    reg.on('vehicle:updated', handler);
    reg.updateVehicle('VH001', makeTelemetry());
    expect(handler).toHaveBeenCalled();
    const { state } = handler.mock.calls[0][0];
    expect(state.token).toBeUndefined();   // Token must not leak
    expect(state.vehicle_id).toBe('VH001');
  });

  test('sanitized state does not expose JWT token', () => {
    reg.updateVehicle('VH001', makeTelemetry());
    const v = reg.getVehicle('VH001');
    expect(v.token).toBeUndefined();
  });
});

// ─── getActiveVehicles() ──────────────────────────────────────────────────────

describe('VehicleRegistry.getActiveVehicles()', () => {
  let reg;
  beforeEach(() => { reg = new VehicleRegistry(); });

  test('returns empty array when no vehicles have reported', () => {
    reg.registerVehicle('VH001');
    // No update → last_seen is null → not active
    expect(reg.getActiveVehicles()).toHaveLength(0);
  });

  test('returns vehicle immediately after update', () => {
    reg.registerVehicle('VH001');
    reg.updateVehicle('VH001', makeTelemetry());
    expect(reg.getActiveVehicles()).toHaveLength(1);
    expect(reg.getActiveVehicles()[0].vehicle_id).toBe('VH001');
  });

  test('returns multiple recently-active vehicles', () => {
    reg.registerVehicle('VH001');
    reg.registerVehicle('VH002');
    reg.updateVehicle('VH001', makeTelemetry({ vehicle_id: 'VH001' }));
    reg.updateVehicle('VH002', makeTelemetry({ vehicle_id: 'VH002' }));
    expect(reg.getActiveVehicles()).toHaveLength(2);
  });

  test('does not expose token in active vehicles list', () => {
    reg.registerVehicle('VH001');
    reg.updateVehicle('VH001', makeTelemetry());
    const vehicles = reg.getActiveVehicles();
    expect(vehicles[0].token).toBeUndefined();
  });
});

// ─── expireStaleVehicles() ────────────────────────────────────────────────────

describe('VehicleRegistry.expireStaleVehicles()', () => {
  let reg;
  beforeEach(() => { reg = new VehicleRegistry(); });

  test('marks vehicle as "stale" after STALE_THRESHOLD', () => {
    reg.registerVehicle('VH001');
    // Manually set last_seen to 31s ago
    const entry = reg._vehicles.get('VH001');
    entry.last_seen = new Date(Date.now() - 31_000).toISOString();

    reg.expireStaleVehicles();
    expect(reg.getVehicle('VH001').status).toBe('stale');
  });

  test('does NOT mark recently-active vehicle as stale', () => {
    reg.registerVehicle('VH001');
    reg.updateVehicle('VH001', makeTelemetry());  // last_seen = now
    reg.expireStaleVehicles();
    expect(reg.getVehicle('VH001').status).not.toBe('stale');
  });

  test('emits vehicle:stale event for stale vehicle', () => {
    const handler = jest.fn();
    reg.on('vehicle:stale', handler);
    reg.registerVehicle('VH001');
    const entry = reg._vehicles.get('VH001');
    entry.last_seen = new Date(Date.now() - 31_000).toISOString();
    reg.expireStaleVehicles();
    expect(handler).toHaveBeenCalledWith({ vehicle_id: 'VH001' });
  });

  test('does not expire vehicles with null last_seen (never connected)', () => {
    reg.registerVehicle('VH001');
    // last_seen is null by default
    reg.expireStaleVehicles();
    expect(reg.getVehicle('VH001').status).toBe('offline');
  });
});

// ─── deregisterVehicle() ─────────────────────────────────────────────────────

describe('VehicleRegistry.deregisterVehicle()', () => {
  let reg;
  beforeEach(() => { reg = new VehicleRegistry(); });

  test('removes vehicle and getVehicle returns null', () => {
    reg.registerVehicle('VH001');
    const removed = reg.deregisterVehicle('VH001');
    expect(removed).toBe(true);
    expect(reg.getVehicle('VH001')).toBeNull();
  });

  test('returns false for unknown vehicle', () => {
    expect(reg.deregisterVehicle('GHOST')).toBe(false);
  });

  test('emits vehicle:deregistered event', () => {
    const handler = jest.fn();
    reg.on('vehicle:deregistered', handler);
    reg.registerVehicle('VH001');
    reg.deregisterVehicle('VH001');
    expect(handler).toHaveBeenCalledWith({ vehicle_id: 'VH001' });
  });
});

// ─── verifyToken() ────────────────────────────────────────────────────────────

describe('VehicleRegistry.verifyToken()', () => {
  let reg;
  beforeEach(() => { reg = new VehicleRegistry(); });

  test('returns valid=true for a token issued by registerVehicle()', () => {
    const { token } = reg.registerVehicle('VH001');
    const { valid, decoded } = reg.verifyToken(token);
    expect(valid).toBe(true);
    expect(decoded.vehicle_id).toBe('VH001');
  });

  test('returns valid=false for a tampered token', () => {
    const { token } = reg.registerVehicle('VH001');
    const tampered = token.slice(0, -5) + 'XXXXX';
    const { valid, error } = reg.verifyToken(tampered);
    expect(valid).toBe(false);
    expect(typeof error).toBe('string');
  });

  test('returns valid=false for a token signed with wrong secret', () => {
    const fakeToken = jwt.sign({ vehicle_id: 'VH001' }, 'wrong_secret');
    const { valid } = reg.verifyToken(fakeToken);
    expect(valid).toBe(false);
  });

  test('returns valid=false for an expired token', () => {
    const expired = jwt.sign(
      { vehicle_id: 'VH001' },
      'test_secret_for_registry_tests_32ch',
      { expiresIn: 0, issuer: 'v2x-telemetry-core' }
    );
    // Wait a tick for it to expire
    const { valid } = reg.verifyToken(expired);
    expect(valid).toBe(false);
  });

  test('returns valid=false for an empty string', () => {
    const { valid } = reg.verifyToken('');
    expect(valid).toBe(false);
  });
});

// ─── getStats() ───────────────────────────────────────────────────────────────

describe('VehicleRegistry.getStats()', () => {
  test('reports correct totals', () => {
    const reg = new VehicleRegistry();
    reg.registerVehicle('VH001');
    reg.registerVehicle('VH002');
    reg.updateVehicle('VH001', makeTelemetry({ vehicle_id: 'VH001' }));

    const stats = reg.getStats();
    expect(stats.registered).toBe(2);
    expect(stats.total).toBe(2);
    expect(stats.active).toBe(1);  // Only VH001 was updated
  });
});
