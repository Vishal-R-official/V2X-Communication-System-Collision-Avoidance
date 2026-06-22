const { exec } = require('child_process');

exec('netstat -aon | findstr "1883 3000 4000 5000 5173 8080"', (err, stdout, stderr) => {
  console.log('STDOUT:', stdout);
  console.log('STDERR:', stderr);
});
