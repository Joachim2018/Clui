// Optional local server:  node server.js  ->  http://localhost:8000   (Node 18+, no packages)
// Serves Clui and relays API calls, for browsers that block direct calls (CORS).
const http = require('http');
const fs = require('fs');
const path = require('path');

global.window = {};
try { require('./config.js'); } catch {
  console.error('Missing config.js. Copy config.example.js to config.js and add your keys.');
  process.exit(1);
}
const KEYS = window.CLUI_CONFIG;
const PORT = process.env.PORT || 8000;
const FILES = { '/': 'index.html', '/index.html': 'index.html', '/styles.css': 'styles.css',
  '/app.js': 'app.js', '/config.js': 'config.js' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };

async function relay(res, url, options) {
  const r = await fetch(url, options);
  res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/octet-stream' });
  res.end(Buffer.from(await r.arrayBuffer()));
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    // Only answer pages served from this machine, so other sites cannot spend your credits.
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
    if (!local.test(req.headers.host || '') ||
        (req.headers.origin && !local.test(new URL(req.headers.origin).host))) {
      res.writeHead(403); return res.end('Forbidden');
    }
    if (url.pathname === '/api/remove-bg' && req.method === 'POST') {
      const chunks = []; let size = 0;
      for await (const c of req) {
        size += c.length;
        if (size > 21 * 1024 * 1024) { res.writeHead(413); return res.end('Image too large'); }
        chunks.push(c);
      }
      return await relay(res, 'https://api.poof.bg/v1/remove', {
        method: 'POST',
        headers: { 'x-api-key': KEYS.POOF_API_KEY, 'content-type': req.headers['content-type'] },
        body: Buffer.concat(chunks)
      });
    }
    if (url.pathname === '/api/pexels') {
      const q = url.searchParams.get('query');
      const page = Number(url.searchParams.get('page')) || 1;
      const target = q
        ? `https://api.pexels.com/v1/search?per_page=18&page=${page}&query=${encodeURIComponent(q)}`
        : `https://api.pexels.com/v1/curated?per_page=18&page=${page}`;
      return await relay(res, target, { headers: { Authorization: KEYS.PEXELS_API_KEY } });
    }
    const file = FILES[url.pathname];
    if (!file) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] });
    res.end(fs.readFileSync(path.join(__dirname, file)));
  } catch (err) {
    res.writeHead(502); res.end('Relay error: ' + err.message);
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Clui running at http://localhost:${PORT}`));
