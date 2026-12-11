// Newsletter signup → Resend Contacts.
// Env vars (set in the Vercel project "the-ai-brief"):
//   RESEND_API_KEY     required — a Resend API key with full access
//   RESEND_SEGMENT_ID  optional — segment to add new subscribers to
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let body = req.body || {};
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }

  // Honeypot: bots fill hidden fields; pretend success.
  if (body.company) return res.status(200).json({ ok: true });

  const email = String(body.email || '').trim().toLowerCase();
  if (!email || email.length > 320 || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('RESEND_API_KEY is not set');
    return res.status(500).json({ error: 'Signup is temporarily unavailable.' });
  }

  const payload = { email, unsubscribed: false };
  if (process.env.RESEND_SEGMENT_ID) {
    payload.segments = [{ id: process.env.RESEND_SEGMENT_ID }];
  }

  try {
    const r = await fetch('https://api.resend.com/contacts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (r.ok) return res.status(200).json({ ok: true });

    const text = await r.text();
    // An existing contact is still a successful signup from the reader's view.
    if (r.status === 409 || /already exists/i.test(text)) {
      return res.status(200).json({ ok: true });
    }
    console.error('Resend error', r.status, text);
    return res.status(502).json({ error: 'Could not subscribe right now. Please try again.' });
  } catch (err) {
    console.error('Resend request failed', err);
    return res.status(502).json({ error: 'Could not subscribe right now. Please try again.' });
  }
};
