'use strict';

/**
 * V2X Module 01 — Logger (logger.js)
 *
 * Minimal structured logger that respects LOG_LEVEL.
 * Outputs JSON-formatted log lines for easy parsing.
 * No external dependencies — pure Node.js.
 */

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';
const currentLevel = LEVELS[LOG_LEVEL] ?? LEVELS.info;

function formatLog(level, message) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
  };
  return JSON.stringify(entry);
}

const logger = {
  debug(msg) {
    if (LEVELS.debug >= currentLevel) process.stdout.write(formatLog('DEBUG', msg) + '\n');
  },
  info(msg) {
    if (LEVELS.info >= currentLevel) process.stdout.write(formatLog('INFO', msg) + '\n');
  },
  warn(msg) {
    if (LEVELS.warn >= currentLevel) process.stderr.write(formatLog('WARN', msg) + '\n');
  },
  error(msg) {
    if (LEVELS.error >= currentLevel) process.stderr.write(formatLog('ERROR', msg) + '\n');
  },
};

module.exports = logger;
