// Phase 13 E2E helper — temporary on_publish echo server. Prints the field
// NAMES nginx-rtmp actually posts (never values, so no key is materialised).
//   node scripts/e2e-echo-publish.mjs
import { createServer } from 'node:http';

createServer((req, res) => {
  let body = '';
  req.on('data', (c) => {
    body += c;
  });
  req.on('end', () => {
    const keys = [...new URLSearchParams(body).keys()];
    console.log(`ON_PUBLISH_FIELDS=${keys.join(',')}`);
    console.log(`CT=${req.headers['content-type'] ?? 'none'}`);
    res.writeHead(204).end();
  });
}).listen(3999, '0.0.0.0', () => console.log('echo listening on 3999'));