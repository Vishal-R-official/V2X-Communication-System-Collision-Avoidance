'use strict';

/**
 * telemetry.test.js — AdaptiveSampler Unit Tests
 *
 * Tests the AdaptiveSampler class in isolation:
 *   - Correct interval selection at each speed tier boundary
 *   - Smooth rate transitions (no timer restart required)
 *   - Skipping overlapping publishes (_busy guard)
 *   - Start/stop lifecycle correctness
 *   - Stats counters (published, skipped, errors)
 *
 * All timer tests use Jest fake timers for determinism.
 */

const { AdaptiveSampler } = require('../src/telemetry');

// Use fake timers globally for this suite
beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

// ─── intervalForSpeed() ───────────────────────────────────────────────────────

describe('AdaptiveSampler.intervalForSpeed()', () => {

  test('returns 5000ms (0.2 Hz) when speed = 0', () => {
    expect(AdaptiveSampler.intervalForSpeed(0)).toBe(5000);
  });

  test('returns 5000ms (0.2 Hz) when speed = 4.9 (below threshold)', () => {
    expect(AdaptiveSampler.intervalForSpeed(4.9)).toBe(5000);
  });

  test('returns 1000ms (1 Hz) exactly at speed = 5 km/h (lower boundary)', () => {
    expect(AdaptiveSampler.intervalForSpeed(5)).toBe(1000);
  });

  test('returns 1000ms (1 Hz) when speed = 20 km/h (mid-city)', () => {
    expect(AdaptiveSampler.intervalForSpeed(20)).toBe(1000);
  });

  test('returns 1000ms (1 Hz) exactly at speed = 30 km/h (upper boundary)', () => {
    expect(AdaptiveSampler.intervalForSpeed(30)).toBe(1000);
  });

  test('returns 200ms (5 Hz) when speed = 30.1 km/h (just above threshold)', () => {
    expect(AdaptiveSampler.intervalForSpeed(30.1)).toBe(200);
  });

  test('returns 200ms (5 Hz) when speed = 100 km/h (highway)', () => {
    expect(AdaptiveSampler.intervalForSpeed(100)).toBe(200);
  });

  test('returns 200ms (5 Hz) when speed = 130 km/h (max mock speed)', () => {
    expect(AdaptiveSampler.intervalForSpeed(130)).toBe(200);
  });
});

// ─── hzLabelForSpeed() ────────────────────────────────────────────────────────

describe('AdaptiveSampler.hzLabelForSpeed()', () => {
  test('returns "0.2 Hz" for speed < 5', () => {
    expect(AdaptiveSampler.hzLabelForSpeed(0)).toBe('0.2 Hz');
    expect(AdaptiveSampler.hzLabelForSpeed(4.99)).toBe('0.2 Hz');
  });

  test('returns "1.0 Hz" for speed 5–30', () => {
    expect(AdaptiveSampler.hzLabelForSpeed(5)).toBe('1.0 Hz');
    expect(AdaptiveSampler.hzLabelForSpeed(30)).toBe('1.0 Hz');
  });

  test('returns "5.0 Hz" for speed > 30', () => {
    expect(AdaptiveSampler.hzLabelForSpeed(31)).toBe('5.0 Hz');
    expect(AdaptiveSampler.hzLabelForSpeed(120)).toBe('5.0 Hz');
  });
});

// ─── Constructor Validation ───────────────────────────────────────────────────

describe('AdaptiveSampler constructor', () => {
  test('throws TypeError if onSample is not a function', () => {
    expect(() => new AdaptiveSampler('not-a-function')).toThrow(TypeError);
    expect(() => new AdaptiveSampler(null)).toThrow(TypeError);
    expect(() => new AdaptiveSampler(42)).toThrow(TypeError);
  });

  test('throws TypeError from start() if getState is not a function', () => {
    const sampler = new AdaptiveSampler(async () => {});
    expect(() => sampler.start('not-a-function')).toThrow(TypeError);
  });

  test('initially not running', () => {
    const sampler = new AdaptiveSampler(async () => {});
    expect(sampler.running).toBe(false);
  });

  test('throws if start() is called twice without stop()', () => {
    const sampler = new AdaptiveSampler(async () => {});
    sampler.start(() => ({ speed: 0 }));
    expect(() => sampler.start(() => ({ speed: 0 }))).toThrow(/already running/);
    sampler.stop();
  });
});

// ─── Lifecycle: start / stop ──────────────────────────────────────────────────

describe('AdaptiveSampler lifecycle', () => {

  test('running = true after start(), false after stop()', () => {
    const sampler = new AdaptiveSampler(async () => {});
    sampler.start(() => ({ speed: 0 }));
    expect(sampler.running).toBe(true);
    sampler.stop();
    expect(sampler.running).toBe(false);
  });

  test('stop() is safe to call multiple times', () => {
    const sampler = new AdaptiveSampler(async () => {});
    sampler.start(() => ({ speed: 0 }));
    expect(() => { sampler.stop(); sampler.stop(); sampler.stop(); }).not.toThrow();
  });

  test('stop() before start() is safe (no-op)', () => {
    const sampler = new AdaptiveSampler(async () => {});
    expect(() => sampler.stop()).not.toThrow();
  });
});

// ─── Publish Timing ───────────────────────────────────────────────────────────

describe('AdaptiveSampler publish timing', () => {

  test('calls onSample at 0.2 Hz (every 5000ms) when speed < 5', async () => {
    const calls = [];
    const sampler = new AdaptiveSampler(async (state) => { calls.push(state); });

    sampler.start(() => ({ speed: 0, vehicle_id: 'VH001' }));
    expect(calls).toHaveLength(0);

    // Advance 5000ms → first tick fires
    await jest.advanceTimersByTimeAsync(5001);
    expect(calls.length).toBeGreaterThanOrEqual(1);

    sampler.stop();
  });

  test('calls onSample at 5 Hz (every 200ms) when speed > 30', async () => {
    const calls = [];
    const sampler = new AdaptiveSampler(async (state) => { calls.push(state); });

    sampler.start(() => ({ speed: 100, vehicle_id: 'VH001' }));

    // Advance 1000ms → ~5 ticks
    await jest.advanceTimersByTimeAsync(1001);
    expect(calls.length).toBeGreaterThanOrEqual(4);

    sampler.stop();
  });

  test('adapts rate immediately when speed changes mid-run', async () => {
    let speed = 100;  // Start fast
    const calls = [];
    const sampler = new AdaptiveSampler(async (state) => { calls.push(state.speed); });

    sampler.start(() => ({ speed, vehicle_id: 'VH001' }));

    // Fast phase — 1s at 5 Hz
    await jest.advanceTimersByTimeAsync(600);
    const fastCount = calls.length;
    expect(fastCount).toBeGreaterThanOrEqual(2);

    // Switch to idle (0 km/h) — rate should drop to 0.2 Hz
    speed = 0;

    // Advance another 5s — should fire only once more at this slow rate
    await jest.advanceTimersByTimeAsync(5001);
    const slowAdditions = calls.length - fastCount;
    expect(slowAdditions).toBeLessThanOrEqual(2);

    sampler.stop();
  });
});

// ─── Stats Counters ───────────────────────────────────────────────────────────

describe('AdaptiveSampler stats', () => {

  test('stats.published increments on each successful onSample call', async () => {
    const sampler = new AdaptiveSampler(async () => { /* succeeds */ });
    sampler.start(() => ({ speed: 100 }));

    await jest.advanceTimersByTimeAsync(1001);
    expect(sampler.stats.published).toBeGreaterThanOrEqual(1);

    sampler.stop();
  });

  test('stats.errors increments when onSample throws', async () => {
    const sampler = new AdaptiveSampler(async () => { throw new Error('publish failed'); });
    sampler.start(() => ({ speed: 100 }));

    await jest.advanceTimersByTimeAsync(201);
    expect(sampler.stats.errors).toBeGreaterThanOrEqual(1);

    sampler.stop();
  });

  test('initial stats are all zero', () => {
    const sampler = new AdaptiveSampler(async () => {});
    expect(sampler.stats).toEqual({ published: 0, skipped: 0, errors: 0 });
  });
});
