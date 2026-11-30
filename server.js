// BolKhata server — zero dependencies, Node 18+.
// Serves the web app and the same /api/* handlers that Vercel runs,
// so `docker compose up` and `vercel` behave identically.
// Every API key is optional: without keys the app still starts and uses the
// browser's own speech engine; the API routes answer "key not set".

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const MAX_BODY = 5 * 1024 * 1024;

// Treat values copied unchanged from .env.example as "not set".
for (const k of ['SARVAM_API_KEY', 'ELEVENLABS_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY']) {
  if (process.env[k] && /^your_|^<|placeholder/i.test(process.env[k])) delete process.env[k];
}

const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/parser.js': ['parser.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8']
};

const API = {
  '/api/parse': require('./api/parse.js'),
  '/api/stt': require('./api/stt.js'),
  '/api/tts': require('./api/tts.js'),
  '/api/status': require('./api/status.js')
};

// Minimal Vercel-style helpers on the Node response object.
function enhance(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (obj) => {
    if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
    return res;
  };
  res.send = (body) => { res.end(body); return res; };
  return res;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('body too large'), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  enhance(res);
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  try {
    if (API[pathname]) {
      if (req.method === 'POST') {
        const raw = await readBody(req);
        try { req.body = raw ? JSON.parse(raw) : {}; } catch (e) { req.body = {}; }
      }
      return await API[pathname](req, res);
    }

    const file = STATIC[pathname];
    if (file && (req.method === 'GET' || req.method === 'HEAD')) {
      const data = fs.readFileSync(path.join(ROOT, file[0]));
      res.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-cache' });
      return res.end(req.method === 'HEAD' ? undefined : data);
    }

    if (pathname === '/healthz') return res.status(200).json({ ok: true });
    res.status(404).json({ error: 'not found' });
  } catch (e) {
    if (!res.headersSent) res.status(e.code === 413 ? 413 : 500).json({ error: e.message });
    else res.end();
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const on = (k) => (process.env[k] ? 'set' : 'not set');
  console.log(`BolKhata running on http://localhost:${PORT}`);
  console.log(`  SARVAM_API_KEY: ${on('SARVAM_API_KEY')} | ELEVENLABS_API_KEY: ${on('ELEVENLABS_API_KEY')} | AI parse: ${process.env.ANTHROPIC_API_KEY || process.env.GEMINI_API_KEY ? 'set' : 'not set'}`);
  console.log('  Missing keys are fine: the app falls back to the browser speech engine.');
});
