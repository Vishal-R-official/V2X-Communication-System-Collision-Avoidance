'use strict';

/**
 * ws-gateway.js
 *
 * WebSocket server at ws://<host>/ws
 *
 * On connect  → sends `init` with current vehicle snapshot + stats
 * On telemetry → broadcasts `telemetry` to all clients
 * On alert    → broadcasts `alert` to all clients
 * On stats    → broadcasts `stats` to all clients
 *
 * Clients may send:
 *   { type: 'ping' }
 *   { type: 'subscribe_vehicle', vehicle_id: 'MY_CAR' }
 *   { type: 'publish_telemetry', vehicle_id, token, payload }
 */

const { WebSocketServer } = require('ws');
const jwt   = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const logger = require('./logger');

const JWT_SECRET = process.env.JWT_SECRET || 'v2x_super_secret_changeme_in_prod_32chars';

class WsGateway {
  /**
   * @param {import('http').Server} httpServer
   * @param {import('./mqtt-bridge').MqttBridge} mqttBridge
   */
  constructor(httpServer, mqttBridge) {
    this._httpServer = httpServer;
    this._bridge     = mqttBridge;
    this._wss        = null;
    this._clients    = new Map(); // clientId → { ws, vehicleId }
  }

  start() {
    this._wss = new WebSocketServer({ server: this._httpServer, path: '/ws' });

    this._wss.on('connection', (ws, req) => {
      const clientId = uuidv4().slice(0, 8);
      const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
      logger.info(`[ws-gateway] + Client ${clientId} connected from ${ip}`);

      this._clients.set(clientId, { ws, vehicleId: null });

      // Immediately send current snapshot
      this._sendCurrentState(ws);

      ws.on('message', (data) => this._handleMessage(clientId, data));
      ws.on('close',   ()     => {
        this._clients.delete(clientId);
        logger.info(`[ws-gateway] - Client ${clientId} disconnected`);
      });
      ws.on('error', (err) => {
        logger.error(`[ws-gateway] Client ${clientId} error: ${err.message}`);
        this._clients.delete(clientId);
      });
    });

    // ── Wire bridge events → broadcast ──────────────────────────────────────
    this._bridge.on('telemetry',      (d)  => this._broadcast({ type: 'telemetry', data: d }));
    this._bridge.on('alert',          (d)  => this._broadcast({ type: 'alert',     data: d }));
    this._bridge.on('stats',          (d)  => this._broadcast({ type: 'stats',     data: d }));
    this._bridge.on('broker_offline', ()   => this._broadcast({ type: 'broker_offline' }));

    logger.info('[ws-gateway] WebSocket gateway ready on /ws');
  }

  get clientCount() { return this._clients.size; }

  // ─── Private ──────────────────────────────────────────────────────────────

  _sendCurrentState(ws) {
    this._send(ws, {
      type: 'init',
      data: {
        vehicles: this._bridge.getVehicles(),
        alerts:   this._bridge.getAlerts(30),
        stats:    this._bridge.getStats(),
      },
    });
  }

  _handleMessage(clientId, raw) {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    const client = this._clients.get(clientId);
    if (!client) return;

    switch (msg.type) {
      case 'ping':
        this._send(client.ws, { type: 'pong', ts: Date.now() });
        break;

      case 'subscribe_vehicle':
        if (msg.vehicle_id) {
          client.vehicleId = msg.vehicle_id;
          logger.info(`[ws-gateway] Client ${clientId} tracking vehicle ${msg.vehicle_id}`);
          this._send(client.ws, { type: 'subscribed', vehicle_id: msg.vehicle_id });
        }
        break;

      case 'publish_telemetry':
        // Browser vehicle publishing its GPS to the MQTT broker via gateway
        this._handleBrowserTelemetry(client, msg);
        break;
    }
  }

  _handleBrowserTelemetry(client, msg) {
    if (!msg.vehicle_id || !msg.token || !msg.payload) return;

    // Verify JWT
    try {
      const decoded = jwt.verify(msg.token, JWT_SECRET);
      if (decoded.vehicle_id !== msg.vehicle_id) return;
    } catch {
      this._send(client.ws, { type: 'error', message: 'Invalid token' });
      return;
    }

    // Build valid telemetry payload and publish to broker
    // PRD-02 FR-01: honour original_timestamp for offline-queued packets
    const payload = {
      vehicle_id:   msg.vehicle_id,
      timestamp:    msg.payload.original_timestamp || new Date().toISOString(),
      location:     { lat: msg.payload.lat, lon: msg.payload.lon },
      speed:        msg.payload.speed        ?? 0,
      heading:      msg.payload.heading      ?? 0,
      acceleration: msg.payload.acceleration ?? 0,
      // carry through offline metadata for server-side analytics
      queued_offline:    msg.payload.queued_offline    ?? false,
      connection_mode:   msg.payload.connection_mode   ?? 'cloud',
    };

    this._bridge.publish(msg.vehicle_id, payload);
  }

  _broadcast(message) {
    const json = JSON.stringify(message);
    for (const { ws } of this._clients.values()) {
      if (ws.readyState === 1 /* OPEN */) ws.send(json);
    }
  }

  _send(ws, message) {
    if (ws.readyState === 1) ws.send(JSON.stringify(message));
  }
}

module.exports = { WsGateway };
