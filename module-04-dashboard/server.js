'use strict';

/**
 * V2X Module 04 — Dashboard Server (server.js)
 *
 * Responsibilities:
 *   1. Serve the static dashboard (public/) on DASHBOARD_PORT
 *   2. Proxy /proxy/api/* → Module 02 Risk Engine REST API
 *      so the browser never hits a CORS wall
 *   3. Inject runtime config into /config.json for the frontend
 *
 * Connections:
 *   ← Module 01  ws://127.0.0.1:8080   (WebSocket bridge — live telemetry & alerts)
 *   ← Module 02  http://127.0.0.1:4000 (Risk engine analytics REST API)
 */

require('dotenv').config();

const express  = require('express');
const path     = require('path');
const http     = require('http');
const { createProxyMiddleware } = require('http-proxy-middleware');

const PORT           = parseInt(process.env.DASHBOARD_PORT     || '3000', 10);
const WS_BRIDGE_URL  = process.env.WS_BRIDGE_URL               || 'ws://127.0.0.1:8080';
const RISK_API_URL   = process.env.RISK_ENGINE_API_URL         || 'http://127.0.0.1:4000';

const app = express();

// ─── Runtime config endpoint ────────────────────────────────────────────────
// Lets the frontend know where to connect without hardcoding URLs.
app.get('/config.json', (_req, res) => {
  res.json({
    wsBridgeUrl:   WS_BRIDGE_URL,
    riskApiUrl:    `/proxy`,          // Dashboard fetches via local proxy
    version:       '1.0.0',
    module:        'module-04-dashboard',
    generatedAt:   new Date().toISOString(),
  });
});

// ─── CORS proxy → Module 02 Risk Engine API ─────────────────────────────────
app.use('/proxy', createProxyMiddleware({
  target:      RISK_API_URL,
  changeOrigin: true,
  pathRewrite: { '^/proxy': '' },
  on: {
    error: (err, req, res) => {
      console.error(`[proxy] Module 02 unreachable: ${err.message}`);
      res.status(502).json({ error: 'Risk Engine API unavailable', detail: err.message });
    },
  },
}));

// ─── Static frontend ────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// SPA fallback
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ─── Start ───────────────────────────────────────────────────────────────────
const server = http.createServer(app);

server.listen(PORT, () => {
  console.log('╔══════════════════════════════════════════════╗');
  console.log('║   V2X Communication System — Module 04      ║');
  console.log('║   Real-Time Operational Dashboard            ║');
  console.log('╚══════════════════════════════════════════════╝');
  console.log(`[dashboard] Serving on  → http://127.0.0.1:${PORT}`);
  console.log(`[dashboard] WS Bridge   → ${WS_BRIDGE_URL}`);
  console.log(`[dashboard] Risk API    → ${RISK_API_URL}  (proxied at /proxy)`);
  console.log(`[dashboard] Open your browser at http://localhost:${PORT}`);
});

// Graceful shutdown
process.on('SIGINT',  () => { server.close(() => process.exit(0)); });
process.on('SIGTERM', () => { server.close(() => process.exit(0)); });
