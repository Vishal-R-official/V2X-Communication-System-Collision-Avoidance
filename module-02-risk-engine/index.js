'use strict';

/**
 * V2X Module 02 — Risk Engine Entry Point
 *
 * Runs the risk engine, connects to the MQTT broker, and spins up a basic
 * Express API to expose analytics for the Dashboard (Module 04).
 */

require('dotenv').config();

const express = require('express');
const { RiskEngine } = require('./src/risk-engine');
const logger = require('./src/logger');

const HTTP_PORT = process.env.PORT || 4000;

// ─── Setup Risk Engine ────────────────────────────────────────────────────────

const engine = new RiskEngine();

// ─── Setup Analytics Dashboard API ────────────────────────────────────────────

const app = express();

// Simple CORS
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
  next();
});

// Endpoint: Health & Stats
app.get('/api/stats', (req, res) => {
  res.json({
    status: engine._running ? 'online' : 'offline',
    ...engine.getStats()
  });
});

// Endpoint: Recent Alerts
app.get('/api/alerts', (req, res) => {
  const limit = parseInt(req.query.limit, 10) || 50;
  res.json(engine.getRecentAlerts(limit));
});

// ─── Startup & Shutdown ───────────────────────────────────────────────────────

async function main() {
  logger.info('╔══════════════════════════════════════════════╗');
  logger.info('║   V2X Communication System — Module 02      ║');
  logger.info('║   Risk Engine & Collision Predictor          ║');
  logger.info('╚══════════════════════════════════════════════╝');

  await engine.start();

  const server = app.listen(HTTP_PORT, () => {
    logger.info(`[api] Analytics API listening on port ${HTTP_PORT}`);
  });

  // Graceful shutdown
  const shutdown = async () => {
    logger.info('\n[sys] Shutting down Risk Engine...');
    await engine.stop();
    server.close(() => {
      logger.info('[sys] Analytics API closed.');
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(err => {
  logger.error(`[sys] Fatal error: ${err.message}\n${err.stack}`);
  process.exit(1);
});
