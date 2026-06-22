'use strict';

/**
 * V2X Module 03 — User-Facing App & API Gateway (server.js)
 *
 * Responsibilities:
 *   1. Serve the public landing page (/)  and live user app (/app)
 *   2. REST API under /api/ (vehicle registration, alerts, stats, telemetry)
 *   3. WebSocket gateway at /ws — streams live telemetry & alerts to browsers
 *   4. MQTT bridge — subscribes to Module 01 broker, caches vehicle states,
 *      optionally publishes browser-originated telemetry back to the broker
 *
 * Connections:
 *   → Module 01  mqtt://127.0.0.1:1883  (MQTT broker — internal subscriber)
 *   ← Browser    ws://<host>/ws         (WebSocket — push telemetry & alerts)
 *   ← Browser    http://<host>/api/*    (REST API)
 */

require('dotenv').config();

const express  = require('express');
const path     = require('path');
const http     = require('http');
const cors     = require('cors');
const helmet   = require('helmet');
const rateLimit = require('express-rate-limit');

const { MqttBridge } = require('./src/mqtt-bridge');
const { WsGateway  } = require('./src/ws-gateway');
const vehicleApi     = require('./src/vehicle-api');
const logger         = require('./src/logger');

const PORT = parseInt(process.env.PORT || '5000', 10);

// ─── Express App ─────────────────────────────────────────────────────────────

const app = express();

// Security Headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https://*.basemaps.cartocdn.com", "https://unpkg.com"],
      connectSrc: ["'self'", "ws:", "wss:", "http:", "https:"],
      workerSrc: ["'self'", "blob:"],
    }
  },
  crossOriginEmbedderPolicy: false
}));

// Rate Limiting
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 reqs per windowMs
  message: { error: 'Too many requests, please try again later.' }
});

const statusLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1500, // Allow up to 1500 reqs per windowMs for background status polling
  message: { error: 'Too many status requests, please try again later.' }
});

app.use(cors({ origin: '*', methods: ['GET', 'POST', 'OPTIONS'] }));
app.use(express.json());

// Target status polling with statusLimiter, and general API requests with generalLimiter
app.use('/api', (req, res, next) => {
  if (req.path === '/simulation/status' || req.originalUrl === '/api/simulation/status') {
    return statusLimiter(req, res, next);
  }
  generalLimiter(req, res, next);
});
app.use(express.json());

// Runtime config — injected into frontend so URLs are never hardcoded
app.get('/config.json', (req, res) => {
  const proto = req.secure ? 'wss' : 'ws';
  const host  = req.headers.host || `localhost:${PORT}`;
  res.json({
    wsUrl:      `${proto}://${host}/ws`,
    apiUrl:     `${req.protocol}://${host}/api`,
    version:    '1.0.0',
    module:     'module-03-user-app',
    generated:  new Date().toISOString(),
  });
});

// TEMPORARY BUILD ENDPOINT
app.get('/api/build', (req, res) => {
  const { exec } = require('child_process');
  const clientDir = path.join(__dirname, 'client');
  logger.info('[server] Triggering frontend build...');
  exec('npm run build', { cwd: clientDir }, (error, stdout, stderr) => {
    if (error) {
      logger.error(`[server] Build error: ${error.message}`);
      return res.status(500).send(`Error: ${error.message}\n${stderr}`);
    }
    logger.info(`[server] Build complete:\n${stdout}`);
    res.send(`Build successful:\n${stdout}`);
  });
});

// REST API
app.use('/api', vehicleApi);

// Static files (landing page, app, CSS, JS assets)
app.use(express.static(path.join(__dirname, 'public')));

// SPA-style fallback for React Router
app.get('*', (_req, res) =>
  res.sendFile(path.join(__dirname, 'public', 'index.html'))
);

// ─── HTTP Server ──────────────────────────────────────────────────────────────

const server = http.createServer(app);

// ─── MQTT Bridge & WS Gateway ────────────────────────────────────────────────

const mqttBridge = new MqttBridge();
const wsGateway  = new WsGateway(server, mqttBridge);

// Expose bridge to REST routes via app.locals
app.locals.mqttBridge = mqttBridge;

// ─── Startup ─────────────────────────────────────────────────────────────────

async function main() {
  logger.info('╔══════════════════════════════════════════════╗');
  logger.info('║   V2X Communication System — Module 03      ║');
  logger.info('║   User-Facing App & API Gateway              ║');
  logger.info('╚══════════════════════════════════════════════╝');

  // 1. Connect MQTT bridge (will retry automatically on disconnect)
  try {
    await mqttBridge.connect();
    logger.info('[server] MQTT bridge connected ✓');
  } catch (err) {
    logger.warn(`[server] MQTT bridge failed to connect: ${err.message}`);
    logger.warn('[server] Running in offline mode — live data unavailable until Module 01 starts');
  }

  // 2. Start WebSocket gateway
  wsGateway.start();

  // 3. Start HTTP server
  server.listen(PORT, () => {
    logger.info(`[server] Landing page  → http://localhost:${PORT}/`);
    logger.info(`[server] Live user app → http://localhost:${PORT}/app`);
    logger.info(`[server] REST API      → http://localhost:${PORT}/api`);
    logger.info(`[server] WebSocket     → ws://localhost:${PORT}/ws`);
    logger.info('[server] System ready ✓  (Ctrl+C to stop)');
  });

  // ─── Graceful Shutdown ───────────────────────────────────────────────────
  const shutdown = async () => {
    logger.info('\n[server] Shutting down…');
    await mqttBridge.disconnect().catch(() => {});
    server.close(() => {
      logger.info('[server] HTTP server closed. Bye.');
      process.exit(0);
    });
  };

  process.on('SIGINT',  shutdown);
  process.on('SIGTERM', shutdown);
  process.on('uncaughtException',  (err) => logger.error(`[server] Uncaught: ${err.message}\n${err.stack}`));
  process.on('unhandledRejection', (r)   => logger.error(`[server] Unhandled rejection: ${r}`));
}

main().catch((err) => {
  logger.error(`[server] Fatal startup error: ${err.message}\n${err.stack}`);
  process.exit(1);
});
