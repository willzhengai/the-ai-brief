// Shared helpers for the double opt-in newsletter flow.
// Files starting with "_" in /api are not exposed as routes by Vercel.
const crypto = require('crypto');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY = 86400000;
const LINK_TTL_DAYS = 7;

function config() {
  const apiKey = process.env.RESEND_API_KEY;
  return {
    apiKey,
    segmentId: process.env.RESEND_SEGMENT_ID || '',
    from: process.env.NEWSLETTER_FROM || 'AI & Org, Curated <newsletters@news.purplepai.com>',
    replyTo: process.env.NEWSLETTER_REPLY_TO || 'will@purplepai.com',
    siteUrl: (process.env.SITE_URL || 'https://www.purplepai.com/insights').replace(/\/$/, ''),
    // Signing secret: SUBSCRIBE_SECRET if set, otherwise derived from the Resend key,
    // so no extra setup is needed. Rotating the Resend key voids pending links.
    secret: process.env.SUBSCRIBE_SECRET ||
      (apiKey ? crypto.createHash('sha256').update('newsletter-confirm:' + apiKey).digest('hex') : ''),
  };
}

function normalizeEmail(v) {
  const email = String(v || '').trim().toLowerCase();
  return email && email.length <= 320 && EMAIL_RE.test(email) ? email : null;
}

function readBody(req) {
  let body = req.body || {};
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  return body;
}

function sign(secret, data) {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

// Token = base64url(email) . day-number . signature. Day granularity keeps the
// confirmation email identical within a day, so repeat sign-ups don't resend it.
function makeToken(secret, email, now = Date.now()) {
  const data = Buffer.from(email).toString('base64url') + '.' + Math.floor(now / DAY);
  return data + '.' + sign(secret, data);
}

function readToken(secret, token, now = Date.now()) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return { error: 'invalid' };
  const [e, day, sig] = parts;
  const expected = sign(secret, e + '.' + day);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { error: 'invalid' };
  if (Math.floor(now / DAY) - Number(day) > LINK_TTL_DAYS) return { error: 'expired' };
  const email = normalizeEmail(Buffer.from(e, 'base64url').toString());
  return email ? { email } : { error: 'invalid' };
}

async function resend(apiKey, path, payload, extraHeaders = {}) {
  const r = await fetch('https://api.resend.com' + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify(payload),
  });
  return { ok: r.ok, status: r.status, text: await r.text() };
}

module.exports = { config, normalizeEmail, readBody, makeToken, readToken, resend };
