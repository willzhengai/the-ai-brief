// Newsletter signup, step 2 of double opt-in: the reader clicked "Confirm" on
// confirm.html, which POSTs the signed token here. Only then is the contact added.
// POST (not GET) so link scanners that prefetch email links can't confirm on their own.
const { config, readBody, readToken, resend } = require('./_newsletter');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const cfg = config();
  if (!cfg.apiKey) {
    console.error('RESEND_API_KEY is not set');
    return res.status(500).json({ error: 'Confirmation is temporarily unavailable.' });
  }

  const { email, error } = readToken(cfg.secret, readBody(req).token);
  if (error === 'expired') {
    return res.status(410).json({ error: 'This confirmation link has expired. Please sign up again.' });
  }
  if (!email) return res.status(400).json({ error: 'This confirmation link is invalid.' });

  const payload = { email, unsubscribed: false };
  if (cfg.segmentId) payload.segments = [{ id: cfg.segmentId }];

  try {
    const r = await resend(cfg.apiKey, '/contacts', payload);
    // An existing contact means they're already on the list: still a success.
    if (r.ok || r.status === 409 || /already exists/i.test(r.text)) {
      return res.status(200).json({ ok: true });
    }
    console.error('Resend contact error', r.status, r.text);
    return res.status(502).json({ error: 'Could not confirm right now. Please try again.' });
  } catch (err) {
    console.error('Resend request failed', err);
    return res.status(502).json({ error: 'Could not confirm right now. Please try again.' });
  }
};
