#!/usr/bin/env node
// Share-preview images, 1200x630. build-seo.js points each page's og:image at its own card.
//   images/og/YYYY-MM-DD.png       one per issue: number, date and headline
//   images/og/articles/<id>.png    one per standalone article: a short hook set very large
//
// Feeds shrink these to a few hundred pixels, so an article card says one thing: the title up to its
// first colon, dash or full stop is the hook, the rest is the supporting line, and a leading number
// ("70% of...") becomes the picture. When a title does not split well, set data-share-hook="..."
// and data-share-sub="..." on the piece.
//
// For a designed picture instead of the text card, set data-share-image="images/<file>.png"
// (1200x630, path from the repo root) on the piece. An issue with a single piece uses it too.
//
// Rendering uses the Chrome already installed on this machine (set CHROME_PATH if it lives
// elsewhere). Vercel has no Chrome, so there this script does nothing and the committed PNGs are
// used: run `npm run build` locally and commit images/og/ with each new issue.
//
// Only new or changed cards are rendered; images/og/manifest.json remembers what each one showed.
//   node scripts/build-og.js --force   redraws all of them

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { ROOT, TOPICS, decode, escape, parseIssue, issueFiles } = require('./issues');

const OUT = path.join(ROOT, 'images', 'og');
const MANIFEST = path.join(OUT, 'manifest.json');
const CHROME = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => p && fs.existsSync(p));

const LOGO = 'M1319.0,660.0 A659.5,659.5 0 1 1 0.0,660.0 A659.5,659.5 0 1 1 1319.0,660.0 Z M1137.2,404.9 A541.5,541.5 0 1 1 791.9,134.9 L659.5,660 Z';

// The page <title> holds a shorter headline than the <h1> on most issues ("Issue #24: ...").
function headline(file, issue) {
  const html = fs.readFileSync(path.join(ROOT, 'issues', file), 'utf8');
  const m = /<title>\s*(?:Special )?Issue #\d+:\s*([\s\S]*?)\s*<\/title>/i.exec(html);
  return m ? decode(m[1]) : issue.title;
}

// Keep hyphenated terms (GPT-5) on one line, and never start a line with a dash.
function headlineHtml(title) {
  return escape(title)
    .replace(/\s+([\u2013\u2014])/g, '\u00a0$1')
    .replace(/[^\s\u00a0]+-[^\s\u00a0]+/g, '<span style="white-space:nowrap">$&</span>');
}

function cardHtml({ number, date, title }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=block" rel="stylesheet">
<style>
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; padding: 60px 80px 0; background: #fff; border-bottom: 14px solid #4E2A84; font-family: Inter; color: #1a1a1a; display: flex; flex-direction: column; overflow: hidden; }
.top { display: flex; align-items: center; font-size: 34px; font-weight: 500; }
.top svg { width: 50px; height: 50px; margin-right: 16px; }
.top b { font-weight: 500; color: #4E2A84; }
.mid { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; }
.meta { font-size: 28px; font-weight: 600; color: #4E2A84; margin-bottom: 18px; }
.meta span { font-weight: 400; color: #666; margin-left: 18px; }
h1 { font-weight: 600; letter-spacing: -0.025em; line-height: 1.13; text-wrap: balance; }
.foot { font-size: 26px; color: #666; padding-bottom: 40px; }
</style></head><body>
<div class="top"><svg viewBox="0 0 1320 1320"><path fill="#4E2A84" fill-rule="evenodd" d="${LOGO}"/></svg>Purple<b>PAI</b></div>
<div class="mid"><p class="meta">${escape(number)}<span>${escape(date)}</span></p><h1>${headlineHtml(title)}</h1></div>
<p class="foot">AI &amp; Org, Curated &nbsp;&middot;&nbsp; purplepai.com/insights</p>
</body></html>`;
}

const TOPIC_LABEL = { ...Object.fromEntries(TOPICS.map((t) => [t.key, t.label])), 'misc-tools': 'Tools & Ideas' };

function splitTitle(piece) {
  if (piece.share.hook) return { hook: piece.share.hook, sub: piece.share.sub };
  const title = piece.title.replace(/\p{Extended_Pictographic}\uFE0F?/gu, '').trim();
  // Three letters before a full stop, so "vs." and "U.S." do not end the hook.
  const m = /:\s+|\s+[\u2013\u2014]\s+|(?<=[a-z]{3})[.?!]\s+/.exec(title);
  if (!m) return { hook: title.replace(/\.$/, ''), sub: piece.share.sub };
  const rest = title.slice(m.index + m[0].length);
  return { hook: title.slice(0, m.index) + (/^[?!]/.test(m[0]) ? m[0][0] : ''), sub: piece.share.sub || rest[0].toUpperCase() + rest.slice(1) };
}

function articleHtml(piece) {
  let { hook, sub } = splitTitle(piece);
  let stat = '';
  const n = /^(\$?\d[\d.,]*(?:%|[BMKx]\b)|\d{1,2}(?= ))\s+(.+)$/.exec(hook);
  if (n) [, stat, hook] = n;
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;800&display=block" rel="stylesheet">
<style>
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; padding: 60px 72px 0; background: #3B1C6B; font-family: Inter; color: #fff; display: flex; flex-direction: column; overflow: hidden; position: relative; }
.mark { position: absolute; width: 640px; height: 640px; right: -210px; bottom: -250px; opacity: 0.55; }
.meta { font-size: 32px; font-weight: 600; color: #FFC94D; position: relative; }
.mid { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; position: relative; }
.stat { font-size: 200px; line-height: 0.95; font-weight: 800; letter-spacing: -0.05em; color: #FFC94D; margin-bottom: 14px; }
h1 { font-weight: 800; letter-spacing: -0.03em; line-height: 1.06; text-wrap: balance; }
.sub { font-size: 40px; line-height: 1.25; font-weight: 500; color: #E4D9F5; margin-top: 24px; max-width: 940px; text-wrap: balance; }
.foot { display: flex; align-items: center; font-size: 32px; font-weight: 500; padding-bottom: 52px; position: relative; }
.foot svg { width: 44px; height: 44px; margin-right: 14px; }
</style></head><body>
<svg class="mark" viewBox="0 0 1320 1320"><path fill="#6B43AE" fill-rule="evenodd" d="${LOGO}"/></svg>
<p class="meta">${escape(TOPIC_LABEL[piece.topic])}</p>
<div class="mid">${stat ? `<p class="stat">${escape(stat)}</p>` : ''}<h1 data-max="${stat ? 72 : 116}" data-min="52" data-lines="${stat ? 2 : 3}">${headlineHtml(hook)}</h1>${sub ? `<p class="sub">${headlineHtml(sub)}</p>` : ''}</div>
<p class="foot"><svg viewBox="0 0 1320 1320"><path fill="#fff" fill-rule="evenodd" d="${LOGO}"/></svg>PurplePAI</p>
</body></html>`;
}

// Runs in the page: wait for Inter, then use the largest headline size that fits.
const FIT = `(async () => {
  for (let i = 0; !document.fonts.size && i < 200; i++) await new Promise((r) => setTimeout(r, 50));
  const loaded = await Promise.all([...document.fonts].map((f) => f.weight).filter((w, i, all) => all.indexOf(w) === i).map((w) => document.fonts.load(w + ' 40px Inter')));
  if (!loaded.length || loaded.some((l) => !l.length)) throw new Error('Inter font did not load');
  const h1 = document.querySelector('h1'), mid = document.querySelector('.mid');
  const { max = 84, min = 40, lines: most = 4 } = h1.dataset;
  const box = (el) => el.getBoundingClientRect();
  for (let size = +max; size >= +min; size -= 2) {
    h1.style.fontSize = size + 'px';
    const lines = Math.round(h1.offsetHeight / parseFloat(getComputedStyle(h1).lineHeight));
    if (lines <= +most && h1.scrollWidth <= h1.clientWidth && box(mid.lastElementChild).bottom <= box(mid).bottom - 26 && box(mid.firstElementChild).top >= box(mid).top + 26) return size;
  }
  throw new Error('headline does not fit');
})()`;

async function openChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'og-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const close = async () => {
    const gone = new Promise((r) => proc.once('exit', r));
    if (proc.exitCode === null && proc.kill()) await gone;
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  try {
    const port = await new Promise((resolve, reject) => {
      let log = '';
      const timer = setTimeout(() => reject(new Error('Chrome did not start')), 20000);
      proc.once('error', reject);
      proc.stderr.on('data', (d) => {
        log += d;
        const m = /ws:\/\/[^:]+:(\d+)\//.exec(log);
        if (m) { clearTimeout(timer); resolve(m[1]); }
      });
    });
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('cannot reach Chrome')); });
    const waiting = new Map();
    let id = 0;
    ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      const w = waiting.get(msg.id);
      if (!w) return;
      waiting.delete(msg.id);
      clearTimeout(w.timer);
      if (msg.error) w.reject(new Error(msg.error.message)); else w.resolve(msg.result);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 20000);
      waiting.set(++id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, method, params }));
    });
    return { send, close };
  } catch (err) {
    await close();
    throw err;
  }
}

async function main() {
  const force = process.argv.includes('--force');
  let old = {};
  try { old = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch { /* first run */ }

  const next = {};
  const todo = [];
  for (const file of issueFiles()) {
    const { issue, pieces } = parseIssue(file);
    const cards = [{ png: file.replace(/\.html$/, '.png'), html: cardHtml({ number: issue.number, date: issue.date, title: headline(file, issue) }) }];
    for (const piece of pieces) if (piece.standalone) cards.push({ png: `articles/${piece.id}.png`, html: articleHtml(piece), image: piece.share.image });
    if (pieces.length === 1) cards[0].image = pieces[0].share.image;
    for (const { png, html, image } of cards) {
      if (image) {
        const art = fs.readFileSync(path.join(ROOT, image));
        next[png] = crypto.createHash('sha256').update(art).digest('hex').slice(0, 16);
        fs.mkdirSync(path.dirname(path.join(OUT, png)), { recursive: true });
        fs.writeFileSync(path.join(OUT, png), art);
        continue;
      }
      next[png] = crypto.createHash('sha256').update(html + FIT).digest('hex').slice(0, 16);
      if (force || old[png] !== next[png] || !fs.existsSync(path.join(OUT, png))) todo.push({ png, html });
    }
  }
  if (!todo.length) {
    if (JSON.stringify(old) !== JSON.stringify(next)) fs.writeFileSync(MANIFEST, JSON.stringify(next, null, 2) + '\n');
    return console.log(`images/og/ — ${Object.keys(next).length} up to date`);
  }
  if (!CHROME || typeof WebSocket === 'undefined') {
    return console.warn(`warn: images/og/: ${todo.length} to draw (${todo.map((t) => t.png).join(', ')}) but Chrome or Node 22+ is missing — run npm run build locally and commit them`);
  }

  fs.mkdirSync(path.join(OUT, 'articles'), { recursive: true });
  const { send, close } = await openChrome();
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
    const { frameTree } = await send('Page.getFrameTree');
    for (const { png, html } of todo) {
      await send('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
      const fit = await send('Runtime.evaluate', { expression: FIT, awaitPromise: true, returnByValue: true });
      if (fit.exceptionDetails) throw new Error(`${png}: ${fit.exceptionDetails.exception.description}`);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(OUT, png);
      fs.writeFileSync(file + '.tmp', Buffer.from(data, 'base64'));
      fs.renameSync(file + '.tmp', file);
      console.log(`  ${png}  ${fit.result.value}px`);
    }
  } finally {
    await close();
  }
  for (const png of Object.keys(old)) if (!next[png]) fs.rmSync(path.join(OUT, png), { force: true });
  fs.writeFileSync(MANIFEST, JSON.stringify(next, null, 2) + '\n');
  console.log(`images/og/ — drew ${todo.length} of ${Object.keys(next).length}`);
}

// A missing card falls back to the generic image, so a drawing problem never blocks a deploy.
main().catch((err) => console.warn(`warn: images/og/: ${err.message}`)).finally(() => process.exit(0));
