// Newsletter signup, step 1 of double opt-in: email a confirmation link.
// The reader is added to Resend only when they confirm (see api/confirm.js).
// Env vars (Vercel project "the-ai-brief"):
//   RESEND_API_KEY       required — full-access Resend key
//   RESEND_SEGMENT_ID    optional — segment confirmed subscribers join
//   NEWSLETTER_FROM      optional — default "AI & Org, Curated <newsletters@news.purplepai.com>"
//   NEWSLETTER_REPLY_TO  optional — default will@purplepai.com
//   SITE_URL             optional — default https://www.purplepai.com/insights
//   SUBSCRIBE_SECRET     optional — link-signing secret (derived from the Resend key if unset)
const { config, normalizeEmail, readBody, makeToken, resend } = require('./_newsletter');

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function confirmationEmail(link) {
  const safe = escapeHtml(link);
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f8f9fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1a1a2e;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:28px;">
    <h1 style="font-size:20px;margin:0 0 12px;">Confirm your subscription</h1>
    <p style="font-size:15px;line-height:1.55;margin:0 0 20px;">Thanks for signing up for <strong>AI &amp; Org, Curated</strong>, a weekly digest on AI and organizational design. Please confirm your email address to start receiving it.</p>
    <p style="margin:0 0 24px;"><a href="${safe}" style="display:inline-block;background:#4E2A84;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px;">Confirm subscription</a></p>
    <p style="font-size:13px;line-height:1.5;color:#6b7280;margin:0 0 8px;">Or paste this link into your browser:<br><a href="${safe}" style="color:#4E2A84;word-break:break-all;">${safe}</a></p>
    <p style="font-size:13px;line-height:1.5;color:#6b7280;margin:0;">The link expires in 7 days. If you didn't sign up, ignore this email and you won't be subscribed.</p>
  </div>
</body></html>`;
  const text = `Confirm your subscription to AI & Org, Curated\n\nThanks for signing up. Confirm your email address to start receiving the newsletter:\n${link}\n\nThe link expires in 7 days. If you didn't sign up, ignore this email and you won't be subscribed.\n`;
  return { html, text };
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = readBody(req);
  // Honeypot: bots fill hidden fields; pretend success.
  if (body.company) return res.status(200).json({ ok: true, pending: true });

  const email = normalizeEmail(body.email);
  if (!email) return res.status(400).json({ error: 'Please enter a valid email address.' });

  const cfg = config();
  if (!cfg.apiKey) {
    console.error('RESEND_API_KEY is not set');
    return res.status(500).json({ error: 'Signup is temporarily unavailable.' });
  }

  const token = makeToken(cfg.secret, email);
  const link = `${cfg.siteUrl}/confirm.html?token=${encodeURIComponent(token)}`;
  const { html, text } = confirmationEmail(link);

  try {
    // Same token all day → identical payload → Resend dedupes repeat sign-ups for 24h.
    const r = await resend(cfg.apiKey, '/emails', {
      from: cfg.from,
      to: [email],
      reply_to: cfg.replyTo,
      subject: 'Confirm your subscription to AI & Org, Curated',
      html,
      text,
    }, { 'Idempotency-Key': 'newsletter-confirm/' + token.split('.').slice(0, 2).join('.') });

    if (r.ok || r.status === 409) return res.status(200).json({ ok: true, pending: true });
    console.error('Resend send error', r.status, r.text);
    return res.status(502).json({ error: 'Could not send the confirmation email. Please try again.' });
  } catch (err) {
    console.error('Resend request failed', err);
    return res.status(502).json({ error: 'Could not send the confirmation email. Please try again.' });
  }
};
