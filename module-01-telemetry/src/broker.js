'use strict';

/**
 * V2X Module 01 — MQTT Broker (broker.js)
 *
 * Runs an Aedes MQTT broker with:
 *   - Redis-backed persistence (aedes-persistence-redis)
 *   - JWT-based device authentication
 *   - Telemetry schema validation on incoming PUBLISH packets
 *   - Structured logging of client lifecycle events
 *
 * Ports:
 *   TCP MQTT  → process.env.MQTT_BROKER_PORT  (default 1883)
 */

require('dotenv').config();

const net             = require('net');
const aedes           = require('aedes');
const aedesPersistence = require('aedes-persistence-redis');
const jwt             = require('jsonwebtoken');
const { validateTelemetry } = require('./telemetry');
const logger          = require('./logger');

const MQTT_PORT   = parseInt(process.env.MQTT_BROKER_PORT || '1883', 10);
const REDIS_URL   = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const REDIS_PREFIX = process.env.REDIS_KEY_PREFIX || 'v2x:aedes:';
const JWT_SECRET  = process.env.JWT_SECRET || 'v2x_super_secret_changeme_in_prod_32chars';

// ─── Persistence Layer ────────────────────────────────────────────────────────

let persistence;
const useRedis = process.env.USE_REDIS === 'true';

if (useRedis) {
  try {
    persistence = aedesPersistence({
      url: REDIS_URL,
      keyPrefix: REDIS_PREFIX,
      maxSessionDelivery: 100,
    });
    
    persistence._redis.on('error', (err) => {
      logger.error(`[broker] Redis connection error: ${err.message}`);
    });
    logger.info(`[broker] Initializing with Redis persistence at ${REDIS_URL}`);
  } catch (err) {
    logger.warn(`[broker] Redis init failed: ${err.message}. Falling back to in-memory.`);
    persistence = null; // aedes will use internal memory
  }
} else {
  logger.info('[broker] Initializing with in-memory persistence (Redis disabled)');
}

// ─── Broker Instance ──────────────────────────────────────────────────────────

const broker = aedes({
  persistence: persistence || undefined,

  /**
   * Authentication handler.
   * Each vehicle must connect with:
   *   username = vehicle_id
   *   password = signed JWT containing { vehicle_id }
   *
   * Unauthenticated connections are rejected.
   */
  authenticate(client, username, password, callback) {
    // Allow internal connections (mock vehicles / ws-bridge)
    if (password && password.toString() === '__INTERNAL__') {
      logger.debug(`[broker] Internal client authenticated: ${username}`);
      return callback(null, true);
    }

    if (!username || !password) {
      logger.warn(`[broker] Auth rejected — missing credentials (client: ${client.id})`);
      const err = new Error('Missing credentials');
      err.returnCode = 4; // MQTT 3.1.1: bad username/password
      return callback(err, false);
    }

    try {
      const token = password.toString();
      const decoded = jwt.verify(token, JWT_SECRET);

      // Ensure the JWT was issued for this vehicle_id
      if (decoded.vehicle_id !== username) {
        throw new Error('vehicle_id mismatch');
      }

      logger.info(`[broker] Auth OK — vehicle: ${username}`);
      callback(null, true);
    } catch (err) {
      logger.warn(`[broker] Auth FAILED — vehicle: ${username} | reason: ${err.message}`);
      const authErr = new Error('Invalid token');
      authErr.returnCode = 5; // Not authorized
      callback(authErr, false);
    }
  },

  /**
   * Authorization for PUBLISH — reject packets that fail schema validation.
   * Topics validated:
   *   telemetry/vehicle/{id}  → telemetry schema
   */
  authorizePublish(client, packet, callback) {
    const topic = packet.topic;

    if (topic.startsWith('telemetry/vehicle/')) {
      let payload;
      try {
        payload = JSON.parse(packet.payload.toString());
      } catch (_) {
        logger.warn(`[broker] PUBLISH rejected — malformed JSON on topic: ${topic}`);
        return callback(new Error('Invalid JSON'));
      }

      const { valid, errors } = validateTelemetry(payload);
      if (!valid) {
        const errSummary = errors.map(e => `${e.instancePath} ${e.message}`).join('; ');
        logger.warn(`[broker] PUBLISH rejected — schema violation on ${topic}: ${errSummary}`);
        return callback(new Error(`Schema validation failed: ${errSummary}`));
      }
    }

    callback(null);
  },

  /**
   * Authorization for SUBSCRIBE — all registered clients can subscribe to any topic.
   * Extend here to restrict alert subscriptions to matching vehicle_id.
   */
  authorizeSubscribe(client, subscription, callback) {
    callback(null, subscription);
  },
});

// ─── Broker Event Handlers ────────────────────────────────────────────────────

broker.on('client', (client) => {
  logger.info(`[broker] Client connected    → id: ${client.id}`);
});

broker.on('clientDisconnect', (client) => {
  logger.info(`[broker] Client disconnected → id: ${client.id}`);
});

broker.on('clientError', (client, err) => {
  logger.error(`[broker] Client error — id: ${client?.id} | ${err.message}`);
});

broker.on('connectionError', (client, err) => {
  logger.error(`[broker] Connection error — ${err.message}`);
});

broker.on('publish', (packet, client) => {
  if (!client) return; // Ignore internal broker messages
  logger.debug(`[broker] PUBLISH from ${client.id} → topic: ${packet.topic} (${packet.payload.length} bytes)`);
});

broker.on('subscribe', (subscriptions, client) => {
  const topics = subscriptions.map(s => s.topic).join(', ');
  logger.debug(`[broker] SUBSCRIBE — client: ${client.id} | topics: ${topics}`);
});

broker.on('unsubscribe', (subscriptions, client) => {
  const topics = subscriptions.join(', ');
  logger.debug(`[broker] UNSUBSCRIBE — client: ${client.id} | topics: ${topics}`);
});

// ─── TCP Server ───────────────────────────────────────────────────────────────

const tcpServer = net.createServer(broker.handle);

/**
 * Start the broker.
 * @returns {Promise<{broker, tcpServer}>}
 */
function startBroker() {
  return new Promise((resolve, reject) => {
    logger.info(`[broker] Starting MQTT broker on port ${MQTT_PORT}...`);

    tcpServer.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        logger.error(`[broker] FATAL: Port ${MQTT_PORT} is already in use. Please close other instances or change MQTT_BROKER_PORT in .env.`);
      } else {
        logger.error(`[broker] FATAL: TCP server error: ${err.message}`);
      }
      reject(err);
    });

    tcpServer.listen(MQTT_PORT, '0.0.0.0', () => {
      logger.info(`[broker] MQTT broker listening on tcp://0.0.0.0:${MQTT_PORT} ✓`);
      if (useRedis) {
        logger.info(`[broker] Redis persistence → ${REDIS_URL} (prefix: ${REDIS_PREFIX})`);
      } else {
        logger.info('[broker] Using in-memory persistence (volatile)');
      }
      resolve({ broker, tcpServer });
    });
  });
}

/**
 * Gracefully shut down the broker and close the TCP server.
 * @returns {Promise<void>}
 */
function stopBroker() {
  return new Promise((resolve) => {
    broker.close(() => {
      tcpServer.close(() => {
        logger.info('[broker] Broker stopped gracefully.');
        resolve();
      });
    });
  });
}

module.exports = { broker, startBroker, stopBroker };
