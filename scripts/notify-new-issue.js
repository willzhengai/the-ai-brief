#!/usr/bin/env node
// Schedules a Resend Broadcast to the newsletter segment for each newly published issue.
// Run by .github/workflows/notify-new-issue.yml with the issue files added in a push:
//   node scripts/notify-new-issue.js issues/2026-12-20.html [...]
// Env: RESEND_API_KEY, RESEND_SEGMENT_ID (required to send)
//      NOTIFY_DELAY   default "in 1 day" (Resend accepts natural language or ISO 8601)
//      DRY_RUN=1      print the email instead of calling Resend
// Each broadcast is named "issue-YYYY-MM-DD"; an issue that already has one is skipped,
// so re-runs never email subscribers twice.
const fs = require('fs');
const path = require('path');
const { ROOT, decode, escape } = require('./issues');

const SITE = 'https://www.purplepai.com/insights';
const FROM = process.env.NEWSLETTER_FROM || 'AI & Org, Curated <newsletters@news.purplepai.com>';
const REPLY_TO = process.env.NEWSLETTER_REPLY_TO || 'will@purplepai.com';
const DELAY = process.env.NOTIFY_DELAY || 'in 1 day';
const DRY = !!process.env.DRY_RUN;

const strip = (s) => decode(String(s || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const grab = (html, re) => { const m = html.match(re); return m ? strip(m[1]) : ''; };

function parse(file) {
  const date = path.basename(file, '.html');
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  // Prefer the summary on the issue's card on the index page; fall back to og:description.
  const card = (index.split(`href="issues/${date}.html"`)[1] || '').split('</a>')[0];
  const toc = (html.split('<!-- seo:toc:start -->')[1] || '').split('<!-- seo:toc:end -->')[0];
  const articles = [...toc.matchAll(/<a href="\.\.\/articles\/([^"]+)">([\s\S]*?)<\/a>/g)]
    .map((m) => ({ url: `${SITE}/articles/${m[1]}`, title: strip(m[2]) }));
  return {
    date,
    number: grab(html, /class="issue-number">([\s\S]*?)<\/span>/),
    headline: grab(html, /<h1[^>]*>([\s\S]*?)<\/h1>/),
    summary: grab(card, /class="issue-summary">([\s\S]*?)<\/p>/) || grab(html, /property="og:description" content="([^"]*)"/),
    url: `${SITE}/issues/${date}.html`,
    articles,
  };
}

function render(i) {
  const label = i.number || 'New issue';
  const subject = `${label}: ${i.headline}`.slice(0, 150);
  const list = i.articles.length
    ? `<p style="font-size:14px;font-weight:600;margin:0 0 6px;">In this issue</p><ul style="margin:0 0 22px;padding-left:20px;font-size:15px;line-height:1.55;">${
        i.articles.map((a) => `<li><a href="${escape(a.url)}" style="color:#4E2A84;">${escape(a.title)}</a></li>`).join('')}</ul>`
    : '';
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f8f9fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1a1a2e;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:28px;">
    <p style="font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#6b7280;margin:0 0 8px;">AI &amp; Org, Curated &middot; ${escape(label)}</p>
    <h1 style="font-size:21px;line-height:1.3;margin:0 0 14px;">${escape(i.headline)}</h1>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;">${escape(i.summary)}</p>
    ${list}
    <p style="margin:0 0 8px;"><a href="${escape(i.url)}" style="display:inline-block;background:#4E2A84;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px;">Read the full issue</a></p>
  </div>
  <p style="max-width:560px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#6b7280;text-align:center;">You're receiving this because you subscribed at purplepai.com. Reply to reach Will directly.<br><a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#6b7280;">Unsubscribe</a></p>
</body></html>`;
  const text = [
    `AI & Org, Curated · ${label}`, '', i.headline, '', i.summary, '',
    ...(i.articles.length ? ['In this issue:', ...i.articles.map((a) => `- ${a.title}: ${a.url}`), ''] : []),
    `Read the full issue: ${i.url}`, '', 'Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}', '',
  ].join('\n');
  return { subject, html, text };
}

async function api(method, p, body) {
  const r = await fetch('https://api.resend.com' + p, {
    method,
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`Resend ${method} ${p} → ${r.status}: ${t}`);
  return t ? JSON.parse(t) : {};
}

async function existingNames() {
  const names = new Set();
  let after = '';
  for (let page = 0; page < 20; page++) {
    const res = await api('GET', `/broadcasts?limit=100${after ? '&after=' + after : ''}`);
    (res.data || []).forEach((b) => names.add(b.name));
    if (!res.has_more || !res.data || !res.data.length) break;
    after = res.data[res.data.length - 1].id;
  }
  return names;
}

(async () => {
  const files = process.argv.slice(2).filter((f) => /issues\/\d{4}-\d{2}-\d{2}\.html$/.test(f));
  if (!files.length) return console.log('No new issue files; nothing to send.');
  if (!DRY && (!process.env.RESEND_API_KEY || !process.env.RESEND_SEGMENT_ID)) {
    throw new Error('RESEND_API_KEY and RESEND_SEGMENT_ID must be set.');
  }
  const sent = DRY ? new Set() : await existingNames();

  for (const file of files) {
    const issue = parse(file);
    if (!issue.headline) throw new Error(`${file}: no <h1> headline found`);
    const name = `issue-${issue.date}`;
    if (sent.has(name)) { console.log(`${name}: broadcast already exists, skipping.`); continue; }
    const email = render(issue);
    if (DRY) {
      console.log(`--- ${name} (${DELAY})\nSubject: ${email.subject}\n\n${email.text}`);
      continue;
    }
    const res = await api('POST', '/broadcasts', {
      name,
      segment_id: process.env.RESEND_SEGMENT_ID,
      from: FROM,
      reply_to: REPLY_TO,
      subject: email.subject,
      html: email.html,
      text: email.text,
      send: true,
      scheduled_at: DELAY,
    });
    console.log(`${name}: scheduled "${email.subject}" (${DELAY}), broadcast ${res.id}`);
  }
})().catch((err) => { console.error(err.message); process.exit(1); });
