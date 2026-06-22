'use strict';

/**
 * V2X Module 01 — WebSocket Bridge (ws-bridge.js)
 *
 * Bridges the MQTT broker to WebSocket clients so that the dashboard (Module 04)
 * and mobile app (Module 03) can receive live telemetry and alerts without
 * implementing full MQTT stacks.
 *
 * Features:
 *   - Subscribes to 'telemetry/#' and 'alerts/#' on internal MQTT
 *   - Fans out all matching messages to connected WS clients
 *   - Per-client topic filter: clients send {"subscribe":"telemetry/vehicle/VH001"} to narrow feed
 *   - Heartbeat pings every 30s; terminates dead connections
 *   - Each client gets a unique session ID for tracking
 *
 * Protocol:
 *   Server → Client:  { type:"telemetry"|"alert", topic:string, payload:object, ts:string }
 *   Client → Server:  { action:"subscribe"|"unsubscribe", topic:string }
 *                     { action:"ping" }
 */

require('dotenv').config();

const WebSocket = require('ws');
const mqtt      = require('mqtt');
const { v4: uuidv4 } = require('uuid');
const logger    = require('./logger');

const WS_PORT      = parseInt(process.env.WS_BRIDGE_PORT || '8080', 10);
const MQTT_PORT    = parseInt(process.env.MQTT_BROKER_PORT || '1883', 10);
const BROKER_HOST  = process.env.MQTT_BROKER_HOST || '127.0.0.1';
const BROKER_URL   = `mqtt://${BROKER_HOST}:${MQTT_PORT}`;
const PING_INTERVAL_MS = 30000;

// MQTT topics the bridge subscribes to (wildcard — receives everything)
const BRIDGE_SUBSCRIPTIONS = ['telemetry/#', 'alerts/#'];

// ─── Internal MQTT Subscriber ─────────────────────────────────────────────────

/**
 * Create an internal MQTT client that subscribes to all V2X topics.
 * This client is marked __internal so the broker bypasses JWT auth.
 * @returns {MqttClient}
 */
function createInternalSubscriber() {
  const clientId = `ws-bridge-internal-${uuidv4().slice(0, 8)}`;

  const client = mqtt.connect(BROKER_URL, {
    clientId,
    username: 'ws-bridge',
    password: '__INTERNAL__',
    clean: true,
    reconnectPeriod: 2000,
    connectTimeout: 10000,
  });

  client.on('connect', () => {
    logger.info(`[ws-bridge] Internal MQTT subscriber connected (${clientId})`);
    client.subscribe(BRIDGE_SUBSCRIPTIONS, { qos: 1 }, (err) => {
      if (err) {
        logger.error(`[ws-bridge] Failed to subscribe: ${err.message}`);
      } else {
        logger.info(`[ws-bridge] Subscribed to: ${BRIDGE_SUBSCRIPTIONS.join(', ')}`);
      }
    });
  });

  client.on('error', (err) => {
    logger.error(`[ws-bridge] Internal MQTT error: ${err.message}`);
  });

  return client;
}

// ─── Topic Filter Matching ────────────────────────────────────────────────────

/**
 * Check if an MQTT topic matches an MQTT filter pattern.
 * Supports wildcards: '#' (multi-level), '+' (single-level)
 *
 * @param {string} filter  - e.g. 'telemetry/vehicle/+'
 * @param {string} topic   - e.g. 'telemetry/vehicle/VH001'
 * @returns {boolean}
 */
function topicMatchesFilter(filter, topic) {
  const filterParts = filter.split('/');
  const topicParts  = topic.split('/');

  for (let i = 0; i < filterParts.length; i++) {
    if (filterParts[i] === '#') return true;        // Matches everything remaining
    if (filterParts[i] === '+') continue;            // Matches exactly one level
    if (filterParts[i] !== topicParts[i]) return false; // Literal mismatch
    if (i === filterParts.length - 1 && i < topicParts.length - 1) return false; // filter too short
  }

  return filterParts.length === topicParts.length;
}

// ─── WebSocket Bridge ─────────────────────────────────────────────────────────

class WsBridge {
  constructor() {
    this._wss         = null;
    this._mqttClient  = null;
    this._clients     = new Map();  // sessionId → { ws, filters: Set<string>, isAlive }
    this._pingTimer   = null;

    this.stats = {
      totalConnections: 0,
      activeConnections: 0,
      messagesForwarded: 0,
      messagesDrop:      0,
    };
  }

  /**
   * Start the WS bridge server.
   * @returns {Promise<void>}
   */
  start() {
    return new Promise((resolve, reject) => {
      // 1. Connect internal MQTT subscriber
      this._mqttClient = createInternalSubscriber();

      // 2. Start WebSocket server immediately
      this._wss = new WebSocket.Server({ port: WS_PORT }, () => {
        logger.info(`[ws-bridge] WebSocket server listening on ws://0.0.0.0:${WS_PORT} ✓`);
        this._bindMqttEvents();
        this._startHeartbeat();
        resolve();
      });

      this._wss.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          logger.error(`[ws-bridge] FATAL: Port ${WS_PORT} already in use.`);
        } else {
          logger.error(`[ws-bridge] WS server error: ${err.message}`);
        }
        reject(err);
      });

      this._wss.on('connection', (ws, req) => this._handleConnection(ws, req));
    });
  }

  /**
   * Stop the bridge cleanly.
   * @returns {Promise<void>}
   */
  stop() {
    return new Promise((resolve) => {
      if (this._pingTimer) clearInterval(this._pingTimer);

      // Close all WS connections
      for (const { ws } of this._clients.values()) {
        ws.terminate();
      }
      this._clients.clear();

      this._mqttClient?.end(true);

      this._wss?.close(() => {
        logger.info('[ws-bridge] Stopped gracefully');
        resolve();
      });
    });
  }

  // ─── Private: MQTT → WS fan-out ────────────────────────────────────────────

  _bindMqttEvents() {
    this._mqttClient.on('message', (topic, messageBuffer) => {
      let payload;
      try {
        payload = JSON.parse(messageBuffer.toString());
      } catch (_) {
        payload = messageBuffer.toString();
      }

      const type = topic.startsWith('alerts/') ? 'alert' : 'telemetry';
      const envelope = JSON.stringify({
        type,
        topic,
        payload,
        ts: new Date().toISOString(),
      });

      let forwarded = 0;
      let dropped   = 0;

      for (const [sessionId, session] of this._clients) {
        if (session.ws.readyState !== WebSocket.OPEN) continue;

        // If client has filters set, check at least one matches
        if (session.filters.size > 0) {
          const matches = [...session.filters].some(f => topicMatchesFilter(f, topic));
          if (!matches) { dropped++; continue; }
        }

        try {
          session.ws.send(envelope);
          forwarded++;
        } catch (err) {
          logger.warn(`[ws-bridge] Send failed to ${sessionId}: ${err.message}`);
          dropped++;
        }
      }

      this.stats.messagesForwarded += forwarded;
      this.stats.messagesDrop      += dropped;
    });
  }

  // ─── Private: Connection Handler ───────────────────────────────────────────

  _handleConnection(ws, req) {
    const sessionId = uuidv4();
    const remoteAddr = req.socket.remoteAddress;

    const session = {
      ws,
      filters: new Set(),  // Empty = receive all topics
      isAlive:  true,
      connectedAt: new Date().toISOString(),
      remoteAddr,
    };

    this._clients.set(sessionId, session);
    this.stats.totalConnections++;
    this.stats.activeConnections++;

    logger.info(`[ws-bridge] Client connected — session: ${sessionId} | addr: ${remoteAddr}`);

    // Send welcome message with session info
    ws.send(JSON.stringify({
      type:    'system',
      event:   'connected',
      session: sessionId,
      message: 'V2X WebSocket Bridge — send {"action":"subscribe","topic":"telemetry/#"} to filter',
      ts:      new Date().toISOString(),
    }));

    // Handle messages from client
    ws.on('message', (data) => this._handleClientMessage(sessionId, session, data));

    // Heartbeat pong
    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('close', (code, reason) => {
      this._clients.delete(sessionId);
      this.stats.activeConnections--;
      logger.info(`[ws-bridge] Client disconnected — session: ${sessionId} | code: ${code}`);
    });

    ws.on('error', (err) => {
      logger.warn(`[ws-bridge] WS client error — session: ${sessionId}: ${err.message}`);
    });
  }

  // ─── Private: Client Message Handler ───────────────────────────────────────

  _handleClientMessage(sessionId, session, data) {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch (_) {
      session.ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
      return;
    }

    switch (msg.action) {
      case 'subscribe': {
        if (!msg.topic || typeof msg.topic !== 'string') {
          session.ws.send(JSON.stringify({ type: 'error', message: 'subscribe requires a topic string' }));
          return;
        }
        session.filters.add(msg.topic);
        logger.debug(`[ws-bridge] ${sessionId} subscribed to filter: ${msg.topic}`);
        session.ws.send(JSON.stringify({
          type: 'system', event: 'subscribed', topic: msg.topic,
        }));
        break;
      }

      case 'unsubscribe': {
        session.filters.delete(msg.topic);
        session.ws.send(JSON.stringify({
          type: 'system', event: 'unsubscribed', topic: msg.topic,
        }));
        break;
      }

      case 'clear_filters': {
        session.filters.clear();
        session.ws.send(JSON.stringify({ type: 'system', event: 'filters_cleared' }));
        break;
      }

      case 'ping': {
        session.ws.send(JSON.stringify({ type: 'system', event: 'pong', ts: new Date().toISOString() }));
        break;
      }

      case 'stats': {
        session.ws.send(JSON.stringify({ type: 'system', event: 'stats', data: this.stats }));
        break;
      }

      default: {
        session.ws.send(JSON.stringify({ type: 'error', message: `Unknown action: ${msg.action}` }));
      }
    }
  }

  // ─── Private: Heartbeat ─────────────────────────────────────────────────────

  _startHeartbeat() {
    this._pingTimer = setInterval(() => {
      for (const [sessionId, session] of this._clients) {
        if (!session.isAlive) {
          logger.warn(`[ws-bridge] Terminating dead connection — session: ${sessionId}`);
          session.ws.terminate();
          this._clients.delete(sessionId);
          this.stats.activeConnections--;
          continue;
        }
        session.isAlive = false;
        session.ws.ping();
      }
    }, PING_INTERVAL_MS);
  }
}

module.exports = { WsBridge, topicMatchesFilter };
