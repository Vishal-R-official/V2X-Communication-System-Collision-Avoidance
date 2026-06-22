'use strict';
const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const currentLevel = LEVELS[process.env.LOG_LEVEL || 'info'] ?? 1;
const fmt = (level, msg) => JSON.stringify({ ts: new Date().toISOString(), level, msg });
module.exports = {
  debug: (m) => { if (0 >= currentLevel) process.stdout.write(fmt('DEBUG', m) + '\n'); },
  info:  (m) => { if (1 >= currentLevel) process.stdout.write(fmt('INFO',  m) + '\n'); },
  warn:  (m) => { if (2 >= currentLevel) process.stderr.write(fmt('WARN',  m) + '\n'); },
  error: (m) => { if (3 >= currentLevel) process.stderr.write(fmt('ERROR', m) + '\n'); },
};
