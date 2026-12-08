'use strict';
// Local dev server: serves /public and /api/game with an in-memory store.
const http = require('http');
const fs = require('fs');
const path = require('path');
const handler = require('./api/game');

const PUB = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

http.createServer((req, res) => {
  if (req.url.startsWith('/api/game')) {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      req.body = data;
      res.status = (n) => { res.statusCode = n; return res; };
      res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
      handler(req, res);
    });
    return;
  }
  let p = req.url.split('?')[0];
  if (p === '/') p = '/index.html';
  const f = path.join(PUB, path.normalize(p));
  if (!f.startsWith(PUB) || !fs.existsSync(f)) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log('Clue sheet on http://localhost:' + (process.env.PORT || 3000)));
