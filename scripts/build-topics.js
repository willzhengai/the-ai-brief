#!/usr/bin/env node
// Builds the browse views of the newsletter and the side rail that links them.
//
//   topics/<key>.html  one page per section (data-topic), e.g. AI News
//   tags/<key>.html    one page per role or theme tag (data-tags), e.g. CFO, Org Design
//   index.html         the side rail (nav:rail) and each issue card's pieces and tags (nav:card)
//   issues/*.html      the issue's tag chips (nav:tags), which main.js moves into the issue rail
//
// Source of truth is the issues themselves: any element in issues/YYYY-MM-DD.html carrying
// data-topic="<key>" is one piece (a story, a briefing, a tool callout), and its
// data-tags="cfo org-design" says who it is for and what it is about. Its title is data-title,
// else its own text if it is a heading, else the first <h3>/<h4> inside it. Its summary is
// data-summary, else the first <p> after the title. A list page links to the piece's standalone
// article (articles/<id>.html, written by build-seo.js), or to its anchor in the issue when the
// piece is too short to stand alone.
//
// Everything written into an existing file sits between nav:* comment markers and is replaced on
// the next run. Runs on every Vercel deploy (npm run build), so tagging a new issue is enough.

const fs = require('fs');
const path = require('path');
const { ROOT, TOPICS, TAGS, TAG_GROUPS, escape, parseIssue, issueFiles } = require('./issues');

const tagByKey = Object.fromEntries(TAGS.map((t) => [t.key, t]));
const KIND = { 'ai-news': 'News', 'change-management': 'Change', 'workplace-trends': 'Workplace', 'misc-tools': 'Tools' };

function replaceBlock(html, name, block, insertAt) {
  const re = new RegExp(`[ \\t]*<!-- ${name}:start -->[\\s\\S]*?<!-- ${name}:end -->\\n?`);
  if (re.test(html)) return html.replace(re, block);
  const i = insertAt(html);
  return i < 0 ? null : html.slice(0, i) + block + html.slice(i);
}

function tagChips(keys, prefix, link) {
  const ordered = TAGS.filter((t) => keys.includes(t.key));
  if (!ordered.length) return '';
  const chips = ordered
    .map((t) => (link ? `<a class="tag-chip ${t.group}" href="${prefix}tags/${t.key}.html">${escape(t.label)}</a>` : `<span class="tag-chip ${t.group}">${escape(t.label)}</span>`))
    .join('');
  return `<div class="card-tags">${chips}</div>`;
}

// The side rail: a drawer on phones, opened from the browse bar above the list.
function rail(prefix, active, counts) {
  const link = (href, key, label, dot, count) => {
    const on = key === active;
    return `<li><a href="${href}" class="rail-link${on ? ' active' : ''}"${on ? ' aria-current="page"' : ''}><span class="rail-dot ${dot}"></span><span class="rail-text">${escape(label)}</span><span class="rail-count">${count}</span></a></li>`;
  };
  const chip = (href, key, label, cls) => `<a href="${href}" class="browse-chip ${cls}${key === active ? ' active' : ''}"${key === active ? ' aria-current="page"' : ''}>${escape(label)}</a>`;

  const browse = [
    link(`${prefix}index.html`, 'all', 'All issues', 'dot-all', counts.all),
    ...TOPICS.map((t) => link(`${prefix}topics/${t.key}.html`, t.key, t.short || t.label, `dot-${t.key}`, counts[t.key])),
  ];
  const groups = TAG_GROUPS.map((g) => {
    const items = TAGS.filter((t) => t.group === g.key && counts[t.key]).map((t) => link(`${prefix}tags/${t.key}.html`, t.key, t.label, `dot-${g.key}`, counts[t.key]));
    return `
        <div class="rail-group">
          <p class="rail-label">${escape(g.label)}</p>
          <ul>
            ${items.join('\n            ')}
          </ul>
        </div>`;
  }).join('');
  const chips = [
    chip(`${prefix}index.html`, 'all', 'All', 'all'),
    ...TOPICS.map((t) => chip(`${prefix}topics/${t.key}.html`, t.key, t.short || t.label, 'section')),
    ...TAGS.filter((t) => counts[t.key]).map((t) => chip(`${prefix}tags/${t.key}.html`, t.key, t.label, t.group)),
  ];

  return `      <!-- nav:rail:start -->
      <div class="browse-bar">
        <button type="button" class="browse-toggle" aria-controls="browse-rail" aria-expanded="false">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>
          Browse
        </button>
        <nav class="browse-chips" aria-label="Quick browse">
          ${chips.join('\n          ')}
        </nav>
      </div>
      <aside class="browse-rail" id="browse-rail" aria-label="Browse insights">
        <div class="rail-head">
          <span>Browse</span>
          <button type="button" class="rail-close" aria-label="Close menu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <div class="rail-group">
          <p class="rail-label">Browse</p>
          <ul>
            ${browse.join('\n            ')}
          </ul>
        </div>${groups}
      </aside>
      <div class="rail-backdrop" hidden></div>
      <!-- nav:rail:end -->
`;
}

function listPage({ prefix, active, eyebrow, label, blurb, entries, counts }) {
  const items = entries
    .map(({ issue, piece }) => {
      const href = piece.standalone ? `../articles/${piece.id}.html` : `../issues/${issue.file}${piece.id ? '#' + piece.id : ''}`;
      return `      <li>
        <a href="${href}" class="issue-card">
          <div class="issue-meta">
            <span class="issue-number">${escape(issue.number)}</span>
            <span>${escape(issue.date)}</span>
            <span class="part-kind kind-${piece.topic}">${KIND[piece.topic]}</span>
          </div>
          <h2>${escape(piece.title)}</h2>
          <p class="issue-summary">${escape(piece.summary)}</p>
          ${tagChips(piece.tags, prefix, false)}
        </a>
      </li>`;
    })
    .join('\n\n');

  return `<!DOCTYPE html>
<!-- Generated by scripts/build-topics.js from the data-topic and data-tags attributes in issues/*.html. Do not edit by hand. -->
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="icon" href="../favicon.ico" sizes="32x32">
  <link rel="icon" href="../favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="../apple-touch-icon.png">
  <title>${escape(label)} — AI &amp; Org, Curated</title>
  <meta name="description" content="${escape(blurb)}">
  <link rel="alternate" type="application/rss+xml" title="AI &amp; Org, Curated RSS" href="../feed.xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="../css/style.css">
</head>
<body>

  <!-- Header -->
  <header class="site-header">
    <div class="container">
      <a href="../index.html" class="site-logo">
        <svg viewBox="0 0 1320 1320" xmlns="http://www.w3.org/2000/svg">
          <path fill="#4E2A84" fill-rule="evenodd" d="M1319.0,660.0 A659.5,659.5 0 1 1 0.0,660.0 A659.5,659.5 0 1 1 1319.0,660.0 Z M1137.2,404.9 A541.5,541.5 0 1 1 791.9,134.9 L659.5,660 Z"></path>
        </svg>
        AI &amp; Org, Curated
      </a>
      <button class="nav-toggle" aria-label="Toggle navigation" aria-expanded="false">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M3 6h18M3 12h18M3 18h18"/>
        </svg>
      </button>
      <nav class="site-nav">
        <a href="/">&larr; PurplePAI</a>
        <a href="../index.html">Issues</a>
        <a href="../about.html">About</a>
        <a href="#subscribe">Subscribe</a>
      </nav>
    </div>
  </header>

  <main class="container page-layout">

${rail(prefix, active, counts)}
    <div class="page-content">

      <section class="list-hero">
        <p class="list-eyebrow">${escape(eyebrow)}</p>
        <h1>${escape(label)}</h1>
        <p class="tagline">${escape(blurb)}</p>
      </section>

      <div class="search-bar">
        <input type="text" id="search-input" class="search-input" placeholder="Search ${escape(label)}…" aria-label="Search ${escape(label)}">
      </div>

      <ul class="issue-list" id="issue-list">

${items}

      </ul>

      <p class="no-results" id="no-results">Nothing found matching your search.</p>

      <!-- Subscribe -->
      <section class="subscribe" id="subscribe">
        <h2>Get the newsletter in your inbox</h2>
        <p>A weekly, curated digest on AI and organizational design — where invention meets innovation meets real impact.</p>
        <form class="subscribe-form" data-subscribe novalidate>
          <input type="email" name="email" required placeholder="you@company.com" aria-label="Email address" autocomplete="email">
          <input type="text" name="company" class="subscribe-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
          <button type="submit">Subscribe</button>
        </form>
        <p class="subscribe-msg" role="status" aria-live="polite"></p>
      </section>

    </div>
  </main>

  <!-- Footer -->
  <footer class="site-footer">
    <div class="container">
      &copy; 2026 AI &amp; Org, Curated. All rights reserved. &middot; <a href="../privacy.html">Privacy</a>
    </div>
  </footer>

  <script src="../js/main.js"></script>
</body>
</html>
`;
}

// Each issue card on the home page: the pieces inside it and the union of their tags.
function cardBlock(pieces) {
  const parts = pieces
    .slice(0, 5)
    .map((p) => `<li><span class="part-kind kind-${p.topic}">${KIND[p.topic]}</span><span>${escape(p.title)}</span></li>`)
    .join('');
  const more = pieces.length > 5 ? `<li class="part-more">+ ${pieces.length - 5} more</li>` : '';
  const tags = [...new Set(pieces.flatMap((p) => p.tags))];
  return `<!-- nav:card:start --><ul class="card-parts">${parts}${more}</ul>${tagChips(tags, '', false)}<!-- nav:card:end -->`;
}

function writeIfChanged(file, out) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === out) return;
  fs.writeFileSync(file, out);
}

function main() {
  const files = issueFiles();
  const parsed = files.map((f) => parseIssue(f));

  const byKey = Object.fromEntries([...TOPICS, ...TAGS].map((t) => [t.key, []]));
  for (const { issue, pieces } of parsed) {
    for (const piece of pieces) {
      byKey[piece.topic].push({ issue, piece });
      for (const t of piece.tags) byKey[t].push({ issue, piece });
    }
  }
  const counts = { all: parsed.length };
  for (const k of Object.keys(byKey)) counts[k] = byKey[k].length;

  // Section pages.
  fs.mkdirSync(path.join(ROOT, 'topics'), { recursive: true });
  for (const t of TOPICS) {
    writeIfChanged(path.join(ROOT, 'topics', `${t.key}.html`), listPage({ prefix: '../', active: t.key, eyebrow: 'Section', label: t.label, blurb: t.blurb, entries: byKey[t.key], counts }));
    console.log(`topics/${t.key}.html — ${byKey[t.key].length} pieces`);
  }

  // Tag pages. A tag with no pieces yet gets no page and no rail entry.
  const tagDir = path.join(ROOT, 'tags');
  fs.mkdirSync(tagDir, { recursive: true });
  const live = new Set(TAGS.filter((t) => byKey[t.key].length).map((t) => `${t.key}.html`));
  for (const f of fs.readdirSync(tagDir)) if (f.endsWith('.html') && !live.has(f)) fs.rmSync(path.join(tagDir, f));
  for (const t of TAGS) {
    if (!byKey[t.key].length) continue;
    const eyebrow = t.group === 'role' ? `For the ${t.label}` : 'Theme';
    writeIfChanged(path.join(tagDir, `${t.key}.html`), listPage({ prefix: '../', active: t.key, eyebrow, label: t.label, blurb: t.blurb, entries: byKey[t.key], counts }));
    console.log(`tags/${t.key}.html — ${byKey[t.key].length} pieces`);
  }

  // Home page: rail plus card extras.
  const indexFile = path.join(ROOT, 'index.html');
  let index = fs.readFileSync(indexFile, 'utf8');
  const withRail = replaceBlock(index, 'nav:rail', rail('', 'all', counts), (h) => h.search(/[ \t]*<div class="page-content">/));
  if (withRail === null) console.warn('warn: index.html: no <div class="page-content"> — rail skipped');
  else index = withRail;
  const byFile = Object.fromEntries(parsed.map((p) => [p.issue.file, p.pieces]));
  index = index.replace(/(<a href="issues\/(\d{4}-\d{2}-\d{2}\.html)" class="issue-card"[^>]*>)([\s\S]*?)(\s*<\/a>)/g, (m, open, file, inner, close) => {
    inner = inner.replace(/<!-- nav:card:start -->[\s\S]*?<!-- nav:card:end -->/, '').replace(/\s+$/, '');
    const pieces = byFile[file];
    if (!pieces || !pieces.length) return open + inner + close;
    return `${open}${inner}\n          ${cardBlock(pieces)}${close}`;
  });
  writeIfChanged(indexFile, index);

  // Issue pages: tag chips that main.js lifts into the issue's side rail.
  for (const { issue, pieces } of parsed) {
    const file = path.join(ROOT, 'issues', issue.file);
    const html = fs.readFileSync(file, 'utf8');
    const tags = [...new Set(pieces.flatMap((p) => p.tags))];
    const block = tags.length
      ? `    <!-- nav:tags:start -->\n    <div class="issue-tags"><p class="rail-label">Tagged</p>${tagChips(tags, '../', true)}</div>\n    <!-- nav:tags:end -->\n`
      : '';
    const out = replaceBlock(html, 'nav:tags', block, (h) => {
      const m = /[ \t]*(?:<!-- seo:toc:start -->|(?:<!-- Issue Navigation -->\s*)?<nav class="issue-nav">)/.exec(h);
      return m ? m.index : -1;
    });
    if (out === null) console.warn(`warn: issues/${issue.file}: no issue nav — tags skipped`);
    else writeIfChanged(file, out);
  }
}

main();
