// Shared helpers for the API routes (files starting with "_" are not exposed as routes by Vercel).
const crypto = require('crypto');

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const KEYS = { holidays: 'lms:holidays', collective: 'lms:collective', requests: 'lms:requests' };
const PERIOD_START = '2026-12-01';
const PERIOD_END = '2027-12-31';

async function redis(...cmd) {
  if (!REDIS_URL || !REDIS_TOKEN) throw new Error('Database belum dikonfigurasi.');
  const r = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || 'Redis error');
  return j.result;
}

const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };

async function loadState() {
  const [h, c, r] = await Promise.all([
    redis('HGETALL', KEYS.holidays),
    redis('HGETALL', KEYS.collective),
    redis('LRANGE', KEYS.requests, 0, -1),
  ]);
  // HGETALL returns a flat [field, value, field, value, ...] array.
  const fromHash = (flat) => {
    const out = [];
    for (let i = 1; i < (flat || []).length; i += 2) { const v = parse(flat[i]); if (v) out.push(v); }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  };
  return { holidays: fromHash(h), collective: fromHash(c), requests: (r || []).map(parse).filter(Boolean) };
}

const isValidDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
  && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const inPeriod = (s) => isValidDate(s) && s >= PERIOD_START && s <= PERIOD_END;
const isWeekend = (s) => [0, 6].includes(new Date(s + 'T00:00:00Z').getUTCDay());
const todayJakarta = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return parse(req.body) || {};
  return {};
}

function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

// Returns true when the request carries the correct admin password; otherwise responds 401/503 and returns false.
function requireAdmin(req, res) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) { res.status(503).json({ error: 'ADMIN_PASSWORD belum diatur di server.' }); return false; }
  if (!safeEqual(req.headers['x-admin-password'] || '', expected)) { res.status(401).json({ error: 'Password admin salah.' }); return false; }
  return true;
}

module.exports = { redis, KEYS, loadState, isValidDate, inPeriod, isWeekend, todayJakarta, body, requireAdmin };
