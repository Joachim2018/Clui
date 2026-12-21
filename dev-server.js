// Local development only: npm run dev -> http://localhost:8000 (Vercel does not use this file).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import * as removeBg from './api/remove-bg.js';
import * as pexels from './api/pexels.js';

try { process.loadEnvFile(); } catch { console.warn('No .env file found. Copy .env.example to .env.'); }

const API = { '/api/remove-bg': removeBg, '/api/pexels': pexels };
const FILES = { '/': ['index.html', 'text/html; charset=utf-8'], '/styles.css': ['styles.css', 'text/css'], '/app.js': ['app.js', 'text/javascript'] };

http.createServer(async (req, res) => {
  try {
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) { res.writeHead(403); return res.end(); }
    const path = req.url.split('?')[0];
    if (API[path]) {
      const handler = API[path][req.method];
      if (!handler) { res.writeHead(405); return res.end(); }
      const chunks = []; let size = 0;
      for await (const c of req) {
        size += c.length;
        if (size > 5 * 1024 * 1024) { res.writeHead(413); return res.end(); }
        chunks.push(c);
      }
      const out = await handler(new Request(`http://${req.headers.host}${req.url}`, {
        method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
      res.writeHead(out.status, Object.fromEntries(out.headers));
      return res.end(Buffer.from(await out.arrayBuffer()));
    }
    if (!FILES[path]) { res.writeHead(404); return res.end('Not found'); }
    const [name, type] = FILES[path];
    res.writeHead(200, { 'content-type': type });
    res.end(await readFile(new URL(`./public/${name}`, import.meta.url)));
  } catch (err) {
    console.error(err);
    res.writeHead(502); res.end();
  }
}).listen(process.env.PORT || 8000, '127.0.0.1', function () { console.log(`Clui: http://localhost:${this.address().port}`); });
