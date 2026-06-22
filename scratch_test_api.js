const http = require('http');

const options = {
  hostname: 'localhost',
  port: 3000,
  path: '/api/simulation/run',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  }
};

const req = http.request(options, res => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    console.log('Run response:', data);
    
    // Poll status
    setInterval(() => {
      http.get('http://localhost:3000/api/simulation/status', res2 => {
        let st = '';
        res2.on('data', chunk => st += chunk);
        res2.on('end', () => {
          console.log('Status:', st);
        });
      });
    }, 1000);
  });
});

req.write(JSON.stringify({ scenario: 'ambulance' }));
req.end();
