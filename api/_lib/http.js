import { RateLimit } from './models.js';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

export async function readRaw(req) {
  if (typeof req.rawBody === 'string') return req.rawBody;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) throw new HttpError(413, 'Request too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function readJson(req) {
  const raw = await readRaw(req);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw new HttpError(400, 'Invalid JSON'); }
}

export function query(req) {
  return new URL(req.url, 'http://x').searchParams;
}

export function clientIp(req) {
  return (req.headers['cf-connecting-ip'] || req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || '').trim();
}

export function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

// Fixed-window rate limit stored in MongoDB (works across serverless instances).
export async function rateLimit(key, max, windowSec) {
  const now = new Date();
  const doc = await RateLimit.findOneAndUpdate(
    { key, expiresAt: { $gt: now } },
    { $inc: { count: 1 } },
    { returnDocument: 'after' },
  );
  if (doc) {
    if (doc.count > max) throw new HttpError(429, 'Too many attempts. Please wait a bit and try again.');
    return;
  }
  await RateLimit.findOneAndUpdate(
    { key },
    { $set: { count: 1, expiresAt: new Date(now.getTime() + windowSec * 1000) } },
    { upsert: true },
  );
}

// Missing configuration (env vars). Shown to the user so setup problems are obvious during the demo.
export function configError(what) {
  return new HttpError(503, `${what} isn't set up yet on this site. (Admin: check the env vars in Vercel.)`);
}

export function handler(routes) {
  return async (req, res) => {
    try {
      const action = query(req).get('action') || '';
      const fn = routes[`${req.method} ${action}`] || routes[req.method];
      if (!fn) throw new HttpError(405, 'Not allowed');
      await fn(req, res);
    } catch (err) {
      const status = err.status || 500;
      if (status >= 500) console.error(err);
      send(res, status, { error: status >= 500 ? 'Something went wrong on our side. Please try again.' : err.message });
    }
  };
}

export const isEmail = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const clean = (s, max = 200) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
