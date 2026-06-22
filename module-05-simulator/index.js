'use strict';

/**
 * V2X Module 05 — Simulator Entry Point (index.js)
 *
 * Usage:
 *   node index.js                         # runs SCENARIO from .env (default: head-on)
 *   node index.js --scenario=head-on
 *   node index.js --scenario=lane-merge   --speed=1
 *   node index.js --scenario=intersection --speed=10
 */

require('dotenv').config();

const { ScenarioRunner } = require('./src/scenario-runner');
const logger = require('./src/logger');

// ─── CLI argument parsing ─────────────────────────────────────────────────────

const args = Object.fromEntries(
  process.argv.slice(2)
    .filter(a => a.startsWith('--'))
    .map(a => a.replace('--', '').split('='))
);

const envScenario = (args.scenario || process.env.SCENARIO || '').toLowerCase();
const simSpeed     = parseFloat(args.speed || process.env.SIM_SPEED || '1');
process.env.SIM_SPEED = String(simSpeed);

// ─── Scenario Registry ────────────────────────────────────────────────────────

const SCENARIO_MAP = {
  'head-on':      './src/scenarios/head-on',
  'intersection': './src/scenarios/intersection',
  'lane-merge':   './src/scenarios/lane-merge',
  'ambulance':    './src/scenarios/ambulance',
  'ambulance-emergency': './src/scenarios/ambulance-emergency',
};

const SCENARIO_KEYS = Object.keys(SCENARIO_MAP);

// ─── Main ─────────────────────────────────────────────────────────────────────

async function runScenario(scenarioName) {
  if (!SCENARIO_MAP[scenarioName]) {
    logger.error(`[sim] Unknown scenario: "${scenarioName}". Available: ${SCENARIO_KEYS.join(', ')}`);
    process.exit(1);
  }

  logger.info(`[sim] Running Scenario : ${scenarioName}`);
  logger.info(`[sim] Speed          : ${simSpeed}× real-time`);

  const scenario = require(SCENARIO_MAP[scenarioName]);
  const runner   = new ScenarioRunner(scenario);

  try {
    const { evaluation } = await runner.run();
    const allPass = evaluation.every(r => r.pass);
    logger.info(`[sim] Scenario complete. Press Ctrl+C to exit or wait for next. (In automated mode, exits).`);
  } catch (err) {
    logger.error(`[sim] Fatal error: ${err.message}\n${err.stack}`);
  }
}

async function main() {
  logger.info('╔══════════════════════════════════════════════╗');
  logger.info('║   V2X Communication System — Module 05       ║');
  logger.info('║   Simulation & Testing Harness               ║');
  logger.info('╚══════════════════════════════════════════════╝');

  if (envScenario) {
    await runScenario(envScenario);
    process.exit(0);
  }

  const readline = require('readline').createInterface({
    input: process.stdin,
    output: process.stdout
  });

  const promptMenu = () => {
    console.log('\nAvailable Scenarios:');
    SCENARIO_KEYS.forEach((key, index) => {
      console.log(`  [${index + 1}] ${key}`);
    });
    console.log(`  [q] Quit`);
    
    readline.question('\nSelect a scenario to run: ', async (answer) => {
      if (answer.toLowerCase() === 'q') {
        readline.close();
        process.exit(0);
      }
      const choice = parseInt(answer) - 1;
      if (choice >= 0 && choice < SCENARIO_KEYS.length) {
        await runScenario(SCENARIO_KEYS[choice]);
      } else {
        console.log('Invalid selection.');
      }
      promptMenu();
    });
  };

  promptMenu();
}

main();
