const http = require('http');
const os = require('os');

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('OK');
  }
  if (req.url === '/load') {
    const end = Date.now() + 20000;
    while (Date.now() < end) {}
    res.writeHead(200);
    return res.end('load done');
  }
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<h1>Highly available app on AWS</h1><p>Served by: ' + os.hostname() + '</p><p>Created by Sukitha Gowda -v2 deployed by pipeline</p>');
});

server.listen(8080, '0.0.0.0');
