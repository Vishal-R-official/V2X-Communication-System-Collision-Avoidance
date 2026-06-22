'use strict';

/**
 * vehicle-api.js
 *
 * REST API routes for the User-Facing App.
 *
 * POST /api/vehicles/register    → Register a vehicle, return JWT token
 * GET  /api/vehicles             → List active vehicles
 * GET  /api/vehicles/:id         → Get one vehicle state
 * GET  /api/alerts               → Recent alerts (query: ?limit=N)
 * GET  /api/stats                → System stats
 * POST /api/telemetry            → HTTP telemetry ingestion
 * GET  /api/health               → Health check
 * POST /api/simulation/run       → Launch a simulator scenario
 * GET  /api/simulation/status    → Current simulation status
 * POST /api/simulation/stop      → Stop running simulation
 */

const express    = require('express');
const jwt        = require('jsonwebtoken');
const rateLimit  = require('express-rate-limit');
const { spawn }  = require('child_process');
const path       = require('path');
const logger     = require('./logger');

const router     = express.Router();
const JWT_SECRET = process.env.JWT_SECRET    || 'v2x_super_secret_changeme_in_prod_32chars';
const JWT_EXP    = process.env.JWT_EXPIRES_IN || '24h';

// ─── Simulation State (in-process singleton) ─────────────────────────────────

/** @type {{ proc: import('child_process').ChildProcess|null, scenario: string|null, startedAt: number|null }} */
const simState = { proc: null, scenario: null, startedAt: null };

const SCENARIO_MAP = {
  'head-on':      path.join(__dirname, '../../module-05-simulator/src/scenarios/head-on.js'),
  'intersection': path.join(__dirname, '../../module-05-simulator/src/scenarios/intersection.js'),
  'lane-merge':   path.join(__dirname, '../../module-05-simulator/src/scenarios/lane-merge.js'),
  'ambulance':    path.join(__dirname, '../../module-05-simulator/src/scenarios/ambulance.js'),
  'ambulance-emergency': path.join(__dirname, '../../module-05-simulator/src/scenarios/ambulance-emergency.js'),
};

const SIMULATOR_INDEX = path.join(__dirname, '../../module-05-simulator/index.js');

// ─── Rate Limits ─────────────────────────────────────────────────────────────

const registerLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 50,
  message: { error: 'Too many registrations from this IP, please try again after a minute.' },
});

const simLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 50, // Relaxed to 50 to prevent collision on fast double-clicks during scenario testing
  message: { error: 'Too many simulation requests, slow down.' },
});

// ─── Vehicle Registration ────────────────────────────────────────────────────

router.post('/vehicles/register', registerLimiter, (req, res) => {
  const { vehicle_id, name, type } = req.body;

  if (!vehicle_id) {
    return res.status(400).json({ error: 'vehicle_id is required' });
  }

  if (!/^[A-Z0-9_-]{2,16}$/.test(vehicle_id)) {
    return res.status(400).json({
      error: 'vehicle_id must be 2-16 chars: uppercase A-Z, 0-9, _ or -',
    });
  }

  const token = jwt.sign(
    { vehicle_id, name: name || vehicle_id, type: type || 'car' },
    JWT_SECRET,
    { expiresIn: JWT_EXP }
  );

  logger.info(`[vehicle-api] Registered vehicle: ${vehicle_id} (${type || 'car'})`);

  res.json({
    vehicle_id,
    token,
    expires_in: JWT_EXP,
    message: `Vehicle ${vehicle_id} registered. Use the token to publish telemetry.`,
  });
});

// ─── Vehicle State ───────────────────────────────────────────────────────────

router.get('/vehicles', (req, res) => {
  const bridge = req.app.locals.mqttBridge;
  res.json(bridge ? bridge.getVehicles() : {});
});

router.get('/vehicles/:id', (req, res) => {
  const bridge   = req.app.locals.mqttBridge;
  const vehicles = bridge ? bridge.getVehicles() : {};
  const vehicle  = vehicles[req.params.id];
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found or offline' });
  res.json(vehicle);
});

// ─── Alerts ─────────────────────────────────────────────────────────────────

router.get('/alerts', (req, res) => {
  const bridge = req.app.locals.mqttBridge;
  const limit  = Math.min(parseInt(req.query.limit, 10) || 50, 200);
  res.json(bridge ? bridge.getAlerts(limit) : []);
});

// ─── Stats ───────────────────────────────────────────────────────────────────

router.get('/stats', (req, res) => {
  const bridge = req.app.locals.mqttBridge;
  res.json(bridge ? bridge.getStats() : { error: 'bridge not ready' });
});

// ─── HTTP Telemetry Ingestion ────────────────────────────────────────────────

router.post('/telemetry', (req, res) => {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Bearer token required' });
  }

  let decoded;
  try {
    decoded = jwt.verify(auth.slice(7), JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token', detail: err.message });
  }

  const { location, speed, heading, acceleration } = req.body;

  if (!location?.lat || !location?.lon) {
    return res.status(400).json({ error: 'location.lat and location.lon are required' });
  }

  const payload = {
    vehicle_id:   decoded.vehicle_id,
    timestamp:    new Date().toISOString(),
    location:     { lat: parseFloat(location.lat), lon: parseFloat(location.lon) },
    speed:        parseFloat(speed)        || 0,
    heading:      parseFloat(heading)      || 0,
    acceleration: parseFloat(acceleration) || 0,
  };

  const bridge = req.app.locals.mqttBridge;
  if (bridge) bridge.publish(decoded.vehicle_id, payload);

  res.json({ ack: true, vehicle_id: decoded.vehicle_id, ts: payload.timestamp });
});

// ─── Health ───────────────────────────────────────────────────────────────────

router.get('/health', (req, res) => {
  const bridge = req.app.locals.mqttBridge;
  res.json({
    status:  'ok',
    module:  'module-03-user-app',
    version: '2.0.0',
    mqtt:    bridge?.getStats()?.connected ?? false,
    uptime:  process.uptime(),
    ts:      new Date().toISOString(),
  });
});

// ─── Simulation API ───────────────────────────────────────────────────────────

/**
 * POST /api/simulation/run
 * Body: { scenario: 'head-on' | 'intersection' | 'lane-merge' }
 *
 * Spawns the simulator as a child process with the given scenario.
 * Output is streamed back via the existing MQTT → WebSocket pipeline.
 */
router.post('/simulation/run', simLimiter, (req, res) => {
  const { scenario, vehicleId } = req.body;

  if (!scenario || !SCENARIO_MAP[scenario]) {
    return res.status(400).json({
      error: 'Invalid scenario. Must be one of: ' + Object.keys(SCENARIO_MAP).join(', '),
    });
  }

  // Kill any existing simulation
  if (simState.proc && !simState.proc.killed) {
    simState.proc.kill(); // Default signal works best on Windows
    simState.proc = null;
  }

  logger.info(`[simulation-api] Launching scenario: ${scenario} with user vehicle ID: ${vehicleId || 'VH_USER'}`);

  // Spawn the simulator index.js with the SCENARIO env var
  const simulatorDir = path.join(__dirname, '../../module-05-simulator');
  const proc = spawn('node', ['index.js'], {
    cwd:  simulatorDir,
    env:  { ...process.env, SCENARIO: scenario, SIM_SPEED: '1', USER_VEHICLE_ID: vehicleId || 'VH_USER' },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: true
  });

  simState.proc      = proc;
  simState.scenario  = scenario;
  simState.startedAt = Date.now();

  proc.stdout.on('data', (d) => logger.info(`[sim:${scenario}] ${d.toString().trim()}`));
  proc.stderr.on('data', (d) => logger.warn(`[sim:${scenario}] ERR: ${d.toString().trim()}`));

  proc.on('close', (code) => {
    logger.info(`[simulation-api] Scenario "${scenario}" exited with code ${code}`);
    if (simState.scenario === scenario) {
      simState.proc      = null;
      simState.scenario  = null;
      simState.startedAt = null;
    }
  });

  proc.on('error', (err) => {
    logger.error(`[simulation-api] Failed to spawn simulator: ${err.message}`);
    simState.proc = null;
  });

  res.json({
    ack:       true,
    scenario,
    message:   `Scenario "${scenario}" started. Watch the map for live vehicle telemetry.`,
    startedAt: new Date().toISOString(),
  });
});

/**
 * GET /api/simulation/status
 */
router.get('/simulation/status', (req, res) => {
  res.json({
    running:   simState.proc !== null && !simState.proc.killed,
    scenario:  simState.scenario,
    startedAt: simState.startedAt ? new Date(simState.startedAt).toISOString() : null,
    elapsed:   simState.startedAt ? Math.floor((Date.now() - simState.startedAt) / 1000) : 0,
  });
});

/**
 * POST /api/simulation/stop
 */
router.post('/simulation/stop', (req, res) => {
  if (simState.proc && !simState.proc.killed) {
    simState.proc.kill();
    logger.info('[simulation-api] Simulation stopped by user request.');
  }
  simState.proc      = null;
  simState.scenario  = null;
  simState.startedAt = null;
  res.json({ ack: true, message: 'Simulation stopped.' });
});

module.exports = router;
