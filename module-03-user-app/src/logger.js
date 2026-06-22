'use strict';

const { createLogger, format, transports } = require('winston');

const LOG_LEVEL = process.env.LOG_LEVEL || 'info';

const logger = createLogger({
  level: LOG_LEVEL,
  format: format.combine(
    format.timestamp({ format: 'HH:mm:ss.SSS' }),
    format.printf(({ timestamp, level, message }) => {
      const lvl = level.toUpperCase().padEnd(5);
      return `[${timestamp}] ${lvl} ${message}`;
    })
  ),
  transports: [new transports.Console()],
});

module.exports = logger;
