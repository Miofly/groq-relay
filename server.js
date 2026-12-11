const http = require('http');
const https = require('https');

const PORT = process.env.PORT || 10000;
const UPSTREAM = 'https://api.groq.com/openai';
const TIMEOUT_MS = 100000;

// One fresh TLS connection per call: pooled sockets to Groq were stalling after the
// first request on the free instance (agent: false), so keepalive is not used.
function forward(method, path, headers, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(UPSTREAM + path);
    const started = Date.now();
    const req = https.request({
      hostname: url.hostname,
      path: url.pathname + url.search,
      method,
      headers,
      agent: false,
      timeout: TIMEOUT_MS,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        console.log(`${method} ${path} upstream=${res.statusCode} ${Date.now() - started}ms`);
        resolve({ status: res.statusCode, type: res.headers['content-type'], body: Buffer.concat(chunks) });
      });
    });
    req.on('timeout', () => { console.log(`${method} ${path} upstream timeout`); req.destroy(new Error('upstream timeout')); });
    req.on('error', (err) => { console.log(`${method} ${path} upstream error ${err.message}`); reject(err); });
    if (body && body.length) req.write(body);
    req.end();
  });
}

function reply(res, status, type, body) {
  res.writeHead(status, { 'content-type': type || 'application/json', 'cache-control': 'no-store' });
  res.end(body);
}

http.createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/health' || req.url === '/')) {
    return reply(res, 200, 'application/json', JSON.stringify({ ok: true, time: new Date().toISOString() }));
  }

  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) {
    return reply(res, 401, 'application/json', JSON.stringify({ error: { message: 'missing bearer' } }));
  }

  if (req.method === 'GET' && (req.url === '/v1/models' || req.url === '/openai/v1/models')) {
    try {
      const r = await forward('GET', '/v1/models', { authorization: auth });
      return reply(res, r.status, r.type, r.body);
    } catch (e) {
      return reply(res, 502, 'application/json', JSON.stringify({ error: { message: String(e) } }));
    }
  }

  if (req.method === 'POST' && (req.url === '/v1/chat/completions' || req.url === '/openai/v1/chat/completions')) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    try {
      const r = await forward('POST', '/v1/chat/completions', {
        authorization: auth,
        'content-type': 'application/json',
        'content-length': body.length,
      }, body);
      return reply(res, r.status, r.type, r.body);
    } catch (e) {
      return reply(res, 502, 'application/json', JSON.stringify({ error: { message: String(e) } }));
    }
  }

  reply(res, 404, 'application/json', JSON.stringify({ error: { message: 'not found' } }));
}).listen(PORT, () => console.log(`groq-relay listening on ${PORT}`));