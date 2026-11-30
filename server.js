import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize as normPath, sep } from 'node:path';
import { normalizeEntries } from './public/ledger.js';

const PORT = process.env.PORT || 8080;
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const KEY = process.env.GEMINI_API_KEY;
const PUBLIC = join(import.meta.dirname, 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

const PROMPT = `You read short notes written or spoken by a small shopkeeper in Pakistan, in Urdu, Roman Urdu or English.
Extract every ledger transaction. type "credit" = the customer took goods/money on udhaar (now owes more).
type "payment" = the customer paid back / jama karwaye / de gaya. amount is in rupees as a plain number
("dhai sau" = 250, "1.5k" = 1500, "hazar" = 1000). customer is the person's name in Roman script, Title Case.
note = the items or reason, short. date = YYYY-MM-DD only when a day is stated or written ("kal" = yesterday), else leave it out.
If a photo is given it is a page of the shopkeeper's paper khata: read every row, skip totals and crossed-out rows.
If nothing is a transaction, return an empty list.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    entries: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          customer: { type: 'STRING' },
          amount: { type: 'NUMBER' },
          type: { type: 'STRING', enum: ['credit', 'payment'] },
          note: { type: 'STRING' },
          date: { type: 'STRING' },
        },
        required: ['customer', 'amount', 'type'],
      },
    },
  },
  required: ['entries'],
};

async function parseWithGemini({ text, image }) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
  const input = image ? { inlineData: { mimeType: 'image/jpeg', data: image } } : { text: `Shopkeeper note: ${text}` };
  const signal = AbortSignal.timeout(25_000);
  const call = () => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: `${PROMPT}\nToday is ${today}.` }, input] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA },
    }),
  });
  let res = await call();
  if (res.status === 503) res = await call(); // Gemini is briefly overloaded now and then
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const out = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') || '{}';
  return normalizeEntries(JSON.parse(out));
}

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

async function readBody(req, limit = 3_000_000) {
  req.setEncoding('utf8'); // keeps Urdu letters whole across chunks
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > limit) throw new Error('too large');
  }
  return body;
}

// shortcut: per-instance, in-memory limit per IP; use a shared store or API gateway if this runs on many instances.
const MAX_PER_MINUTE = 20;
const hits = new Map();
setInterval(() => hits.clear(), 60_000).unref();

function rateLimited(req) {
  // Vercel sends only the real client IP; Cloud Run appends it last; earlier values can be forged by the client.
  const ip = req.headers['x-forwarded-for']?.split(',').at(-1).trim() || req.socket.remoteAddress;
  const n = (hits.get(ip) ?? 0) + 1;
  hits.set(ip, n);
  return n > MAX_PER_MINUTE;
}

export async function handler(req, res) {
  try {
    if (req.method === 'POST' && req.url === '/api/parse') {
      if (!KEY) return send(res, 500, { error: 'Server is missing GEMINI_API_KEY' });
      if (rateLimited(req)) return send(res, 429, { error: 'Too many requests. Wait a minute.' });
      const { text, image } = JSON.parse(await readBody(req));
      if (image !== undefined) {
        if (typeof image !== 'string' || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(image)) return send(res, 400, { error: 'Send a JPEG photo' });
        return send(res, 200, { entries: await parseWithGemini({ image }) });
      }
      if (typeof text !== 'string' || !text.trim() || text.length > 500)
        return send(res, 400, { error: 'Send 1-500 characters of text' });
      return send(res, 200, { entries: await parseWithGemini({ text: text.trim() }) });
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });

    const path = normPath(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = join(PUBLIC, path === sep ? 'index.html' : path);
    if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden', 'text/plain');
    const content = await readFile(file).catch(() => null);
    if (!content) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, content, TYPES[extname(file)] || 'application/octet-stream');
  } catch (err) {
    console.error(err);
    send(res, 502, { error: 'Could not read that. Try again or add the entry manually.' });
  }
}

// Vercel calls handler() through api/parse.js and serves public/ itself.
if (!process.env.VERCEL)
  http.createServer(handler).listen(PORT, () => console.log(`KhataBol on http://localhost:${PORT} (model ${MODEL})`));
