const { execSync } = require('child_process');
const path = require('path');

const simulatorDir = path.join(__dirname, 'module-05-simulator');
try {
  console.log('Running simulator...');
  const output = execSync('node index.js --scenario=intersection', { 
    cwd: simulatorDir,
    env: { ...process.env, SIM_SPEED: '10' } // Run fast
  });
  console.log('SUCCESS:\n' + output.toString());
} catch (err) {
  console.log('ERROR:\n' + err.message);
  if (err.stdout) console.log('STDOUT:\n' + err.stdout.toString());
  if (err.stderr) console.log('STDERR:\n' + err.stderr.toString());
}
