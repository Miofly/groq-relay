const http = require('http');
const PORT = process.env.PORT || 10000;
const UPSTREAM = 'https://api.groq.com/openai';

http.createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/health' || req.url === '/')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, time: new Date().toISOString() }));
  }
  if (req.method === 'GET' && (req.url === '/v1/models' || req.url === '/openai/v1/models')) {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) {
      res.writeHead(401, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: { message: 'missing bearer' } }));
    }
    try {
      const r = await fetch(`${UPSTREAM}/v1/models`, { headers: { authorization: auth } });
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' });
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: String(e) } }));
    }
    return;
  }
  if (req.method === 'POST' && (req.url === '/v1/chat/completions' || req.url === '/openai/v1/chat/completions')) {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) {
      res.writeHead(401, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: { message: 'missing bearer' } }));
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    try {
      const r = await fetch(`${UPSTREAM}/v1/chat/completions`, {
        method: 'POST',
        headers: { authorization: auth, 'content-type': 'application/json' },
        body: Buffer.concat(chunks),
      });
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' });
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: String(e) } }));
    }
    return;
  }
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: { message: 'not found' } }));
}).listen(PORT, () => console.log(`groq-relay listening on ${PORT}`));
