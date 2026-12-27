#!/usr/bin/env node
// Search and AI-engine plumbing, generated from the issues on every deploy (npm run build):
//
//   articles/<id>.html   one standalone page per tagged piece, so each topic has its own URL
//   <head> block         canonical URL, Open Graph / Twitter tags and JSON-LD on every page
//   issue pages          a list of that issue's standalone articles, above the issue nav
//   share buttons        under the headline and at the end of every issue and article
//   sitemap.xml          every indexable page
//
// Everything this script writes into an existing file sits between seo:* comment markers and
// is replaced on the next run, so it is safe to run repeatedly. Do not edit inside the markers.

const fs = require('fs');
const path = require('path');
const { ROOT, TOPICS, TAGS, decode, escape, text, truncate, parseIssue, issueFiles, closeIndex } = require('./issues');

const ORIGIN = 'https://purplepai.com';
const SITE = ORIGIN + '/insights';
const SITE_NAME = 'AI & Org, Curated';
const OG_IMAGE = SITE + '/images/og-insights.png';

const AUTHOR = {
  '@type': 'Person',
  '@id': ORIGIN + '/about/#will-zheng',
  name: 'Will Zheng',
  url: ORIGIN + '/about/',
  sameAs: ['https://www.linkedin.com/in/weihuazheng/'],
};
const PUBLISHER = {
  '@type': 'Organization',
  '@id': ORIGIN + '/#organization',
  name: 'PurplePAI',
  url: ORIGIN + '/',
  logo: { '@type': 'ImageObject', url: ORIGIN + '/apple-touch-icon.png' },
};
const BLOG = { '@type': 'Blog', '@id': SITE + '/#blog', name: SITE_NAME, url: SITE + '/' };

const topicByKey = Object.fromEntries(TOPICS.map((t) => [t.key, t]));

function jsonLd(data) {
  const json = JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c');
  return `<script type="application/ld+json">${json}</script>`;
}

function breadcrumbs(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
  };
}

// A page's own preview card (drawn by build-og.js), or undefined to use the generic image.
function ownImage(page, png) {
  const rel = `images/og/${png}`;
  if (fs.existsSync(path.join(ROOT, rel))) return `${SITE}/${rel}`;
  console.warn(`warn: ${page}: no preview image — using the generic one`);
}

function articleLd({ url, headline, description, iso, section, image = OG_IMAGE }) {
  return {
    '@type': 'Article',
    headline: truncate(headline, 110),
    description,
    datePublished: iso,
    dateModified: iso,
    author: AUTHOR,
    publisher: PUBLISHER,
    image,
    mainEntityOfPage: url,
    isPartOf: BLOG,
    ...(section ? { articleSection: section } : {}),
  };
}

function headBlock({ url, title, description, type, ld, image = OG_IMAGE, imageAlt }) {
  const lines = [
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:site_name" content="${escape(SITE_NAME)}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:title" content="${escape(title)}">`,
    `<meta property="og:description" content="${escape(description)}">`,
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    ...(imageAlt ? [`<meta property="og:image:alt" content="${escape(imageAlt)}">`] : []),
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="author" content="Will Zheng">`,
    ...ld.map(jsonLd),
  ];
  return `  <!-- seo:start -->\n${lines.map((l) => '  ' + l).join('\n')}\n  <!-- seo:end -->\n`;
}

function replaceBlock(html, name, block, insertAt) {
  const re = new RegExp(`[ \\t]*<!-- ${name}:start -->[\\s\\S]*?<!-- ${name}:end -->\\n{0,2}`);
  html = html.replace(re, '');
  const i = insertAt(html);
  return i < 0 ? null : html.slice(0, i) + block + html.slice(i);
}

function injectHead(rel, build) {
  const file = path.join(ROOT, rel);
  const html = fs.readFileSync(file, 'utf8');
  const title = html.match(/<title>([\s\S]*?)<\/title>/i);
  const desc = html.match(/<meta name="description" content="([^"]*)"/);
  const page = {
    url: SITE + '/' + (rel === 'index.html' ? '' : rel),
    title: title ? text(title[1]) : SITE_NAME,
    description: desc ? decode(desc[1]) : '',
  };
  if (!page.description) page.description = page.title;
  const out = replaceBlock(html, 'seo', headBlock({ ...page, ...build(page) }), (h) => h.search(/[ \t]*<\/head>/i));
  if (out === null) return console.warn(`warn: ${rel}: no </head> — skipped`);
  if (out !== html) fs.writeFileSync(file, out);
}

const ICONS = {
  linkedin: '<path fill="currentColor" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452z"/>',
  x: '<path fill="currentColor" d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/>',
  facebook: '<path fill="currentColor" d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z"/>',
  email: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm-1 2 9 6 9-6"/>',
  link: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  share: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 15V3M8 7l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
};

// Plain links, so no third-party script loads. main.js runs Copy link and the phone share menu,
// which stay hidden without JavaScript. Instagram has no web share link; the phone menu covers it.
//
// Links to a named network carry UTM tags so Google Analytics can credit the visit. Copy link and
// the phone menu use the clean address: there is no telling where those end up. main.js sends GA a
// `share` event for every button, using data-share-method, data-share-type and data-share-id.
function shareBar({ url, title, label, end, type, id }) {
  const u = (source, medium) => encodeURIComponent(`${url}?${new URLSearchParams({
    utm_source: source, utm_medium: medium, utm_campaign: id, utm_content: 'share_button',
  })}`);
  const t = encodeURIComponent(title);
  const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  const link = (name, text, href) => `<a class="share-btn" data-share-method="${name}" href="${escape(href)}" target="_blank" rel="noopener" aria-label="${text}" title="${text}">${icon(name)}</a>`;
  return `<div class="share-bar${end ? ' share-end' : ''}" role="group" aria-label="${escape(label)}" data-share-url="${escape(url)}" data-share-title="${escape(title)}" data-share-type="${type}" data-share-id="${escape(id)}">
      <span class="share-label">${escape(label)}</span>
      ${link('linkedin', 'Share on LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${u('linkedin', 'social')}`)}
      ${link('x', 'Share on X', `https://twitter.com/intent/tweet?url=${u('x', 'social')}&text=${t}`)}
      ${link('facebook', 'Share on Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u('facebook', 'social')}`)}
      <a class="share-btn" data-share-method="email" href="mailto:?subject=${t}&amp;body=${u('share_email', 'email')}" aria-label="Share by email" title="Share by email">${icon('email')}</a>
      <button type="button" class="share-btn" data-share-copy hidden aria-label="Copy link" title="Copy link">${icon('link')}</button>
      <button type="button" class="share-btn" data-share-native hidden aria-label="More ways to share" title="More ways to share">${icon('share')}</button>
      <span class="share-status" role="status" aria-live="polite"></span>
    </div>`;
}

function articlePage({ issue, piece }, related) {
  const topic = topicByKey[piece.topic];
  const url = `${SITE}/articles/${piece.id}.html`;
  const description = truncate(piece.summary, 155);
  const image = ownImage(`articles/${piece.id}.html`, `articles/${piece.id}.png`);
  const head = headBlock({
    url,
    title: piece.title,
    description,
    type: 'article',
    image,
    imageAlt: image && piece.title,
    ld: [
      articleLd({ url, headline: piece.title, description, iso: issue.iso, section: topic.label, image }),
      breadcrumbs([
        ['Insights', SITE + '/'],
        [topic.label, `${SITE}/topics/${topic.key}.html`],
        [piece.title, url],
      ]),
    ],
  });

  const more = related
    .map((r) => `        <li><a href="${r.piece.id}.html">${escape(r.piece.title)}</a> <span>${escape(r.issue.date)}</span></li>`)
    .join('\n');

  return `<!DOCTYPE html>
<!-- Generated by scripts/build-seo.js from issues/${issue.file}. Do not edit by hand. -->
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="icon" href="../favicon.ico" sizes="32x32">
  <link rel="icon" href="../favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="../apple-touch-icon.png">
  <title>${escape(piece.title.length <= 48 ? piece.title + ' | PurplePAI' : piece.title)}</title>
  <meta name="description" content="${escape(description)}">
  <link rel="alternate" type="application/rss+xml" title="AI &amp; Org, Curated RSS" href="../feed.xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="../css/style.css">
${issue.styles ? issue.styles + '\n' : ''}${head}</head>
<body>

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

  <main class="container">

    <div class="issue-header article-header">
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="../index.html">Insights</a> <span aria-hidden="true">&rsaquo;</span> <a href="../topics/${topic.key}.html">${escape(topic.label)}</a>
      </nav>
      <h1>${escape(piece.title)}</h1>
      <p class="article-meta">By <a href="/about/" rel="author">Will Zheng</a> &middot; <time datetime="${issue.iso}">${escape(issue.date)}</time> &middot; From <a href="../issues/${issue.file}">${escape(issue.number)}</a></p>
    ${shareBar({ url, title: piece.title, label: 'Share', type: 'article', id: piece.id })}
    </div>

    ${piece.body}

    ${shareBar({ url, title: piece.title, label: 'Share this article', end: true, type: 'article', id: piece.id })}

    <section class="issue-articles">
      <h2>More on ${escape(topic.label)}</h2>
      <ul>
${more}
      </ul>
      <p><a href="../issues/${issue.file}">Read the full issue (${escape(issue.number)}, ${escape(issue.date)}) &rarr;</a></p>
    </section>

    <section class="subscribe compact" id="subscribe">
      <h2>Get the newsletter in your inbox</h2>
      <p>A weekly, curated digest on AI and organizational design.</p>
      <form class="subscribe-form" data-subscribe novalidate>
        <input type="email" name="email" required placeholder="you@company.com" aria-label="Email address" autocomplete="email">
        <input type="text" name="company" class="subscribe-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
        <button type="submit">Subscribe</button>
      </form>
      <p class="subscribe-msg" role="status" aria-live="polite"></p>
    </section>

  </main>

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

function issueToc(pieces) {
  const items = pieces
    .map((p) => `        <li><a href="../articles/${p.id}.html">${escape(p.title)}</a></li>`)
    .join('\n');
  return `    <!-- seo:toc:start -->
    <section class="issue-articles">
      <h2>Standalone articles from this issue</h2>
      <ul>
${items}
      </ul>
      <p>Written by <a href="/about/" rel="author">Will Zheng</a>.</p>
    </section>
    <!-- seo:toc:end -->

`;
}

// Share buttons on an issue page: last thing in the header, and just above the issue nav.
function injectShare(file, rel, issue) {
  const html = fs.readFileSync(file, 'utf8');
  const id = issue.number.toLowerCase().replace(/[^a-z0-9]+/g, '-'); // "Issue #24" -> issue-24
  const share = { url: `${SITE}/${rel}`, title: `${issue.number}: ${issue.title}`, type: 'issue', id };
  const block = (name, bar) => `    <!-- ${name}:start -->\n    ${bar}\n    <!-- ${name}:end -->\n`;
  const top = replaceBlock(html, 'seo:share', block('seo:share', shareBar({ ...share, label: 'Share' })), (h) => {
    const m = /<div class="issue-header[^"]*"[^>]*>/.exec(h);
    const close = m ? closeIndex(h, 'div', m.index + m[0].length) : -1;
    return close < 0 ? -1 : h.lastIndexOf('\n', close) + 1;
  });
  const out = top && replaceBlock(top, 'seo:share-end', block('seo:share-end', shareBar({ ...share, label: 'Share this issue', end: true })), (h) => {
    const m = /[ \t]*(?:<!-- nav:tags:start -->|<!-- seo:toc:start -->|(?:<!-- Issue Navigation -->\s*)?<nav class="issue-nav">)/.exec(h);
    return m ? m.index : -1;
  });
  if (!out) console.warn(`warn: ${rel}: no issue header or nav — share buttons skipped`);
  else if (out !== html) fs.writeFileSync(file, out);
}

function main() {
  const entries = [];
  const issues = issueFiles().map((file) => {
    const parsed = parseIssue(file);
    parsed.pieces = parsed.pieces.filter((p) => p.standalone);
    for (const piece of parsed.pieces) entries.push({ issue: parsed.issue, piece });
    return parsed;
  });

  // Standalone articles.
  const outDir = path.join(ROOT, 'articles');
  // Replace files one by one. Deleting the folder makes OneDrive restore its older cloud copies.
  fs.mkdirSync(outDir, { recursive: true });
  const live = new Set(entries.map((e) => `${e.piece.id}.html`));
  for (const f of fs.readdirSync(outDir)) if (f.endsWith('.html') && !live.has(f)) fs.rmSync(path.join(outDir, f));
  for (const entry of entries) {
    const related = entries.filter((e) => e.piece.topic === entry.piece.topic && e !== entry).slice(0, 4);
    const file = path.join(outDir, `${entry.piece.id}.html`);
    fs.writeFileSync(file + '.tmp', articlePage(entry, related));
    fs.renameSync(file + '.tmp', file);
  }
  console.log(`articles/ — ${entries.length} pages`);

  // Issue pages: head block plus the list of standalone articles.
  for (const { issue, pieces } of issues) {
    const rel = `issues/${issue.file}`;
    const image = ownImage(rel, issue.file.replace(/\.html$/, '.png'));
    injectHead(rel, (page) => ({
      type: 'article',
      image,
      imageAlt: image && `${issue.number}: ${issue.title}`,
      ld: [
        articleLd({ url: page.url, headline: `${issue.number}: ${issue.title}`, description: truncate(page.description, 300), iso: issue.iso, image }),
        breadcrumbs([['Insights', SITE + '/'], [issue.number, page.url]]),
      ],
    }));
    const file = path.join(ROOT, rel);
    injectShare(file, rel, issue);
    if (!pieces.length) continue;
    const html = fs.readFileSync(file, 'utf8');
    const out = replaceBlock(html, 'seo:toc', issueToc(pieces), (h) => {
      const m = /[ \t]*(?:<!-- Issue Navigation -->\s*)?<nav class="issue-nav">/.exec(h);
      return m ? m.index : -1;
    });
    if (out === null) console.warn(`warn: ${rel}: no issue nav — article list skipped`);
    else if (out !== html) fs.writeFileSync(file, out);
  }

  // Everything else.
  injectHead('index.html', () => ({ type: 'website', ld: [{ ...BLOG, description: 'A weekly, curated digest on AI and organizational design.', author: AUTHOR, publisher: PUBLISHER }] }));
  injectHead('about.html', (page) => ({ type: 'website', ld: [{ '@type': 'AboutPage', url: page.url, name: page.title, about: BLOG, author: AUTHOR }] }));
  for (const topic of TOPICS) {
    injectHead(`topics/${topic.key}.html`, (page) => ({
      type: 'website',
      ld: [{ '@type': 'CollectionPage', url: page.url, name: topic.label, description: topic.blurb, isPartOf: BLOG }],
    }));
  }
  const tagPages = TAGS.filter((t) => fs.existsSync(path.join(ROOT, 'tags', `${t.key}.html`)));
  for (const tag of tagPages) {
    injectHead(`tags/${tag.key}.html`, (page) => ({
      type: 'website',
      ld: [{ '@type': 'CollectionPage', url: page.url, name: tag.label, description: tag.blurb, isPartOf: BLOG }],
    }));
  }
  const dashboards = fs.readdirSync(path.join(ROOT, 'dashboards')).filter((f) => f.endsWith('.html')).sort();
  for (const f of dashboards) injectHead(`dashboards/${f}`, () => ({ type: 'website', ld: [] }));

  // Sitemap.
  const latest = issues[0].issue.iso;
  const urls = [
    ['', latest],
    ['about.html', null],
    ...TOPICS.map((t) => [`topics/${t.key}.html`, latest]),
    ...tagPages.map((t) => [`tags/${t.key}.html`, latest]),
    ...issues.map(({ issue }) => [`issues/${issue.file}`, issue.iso]),
    ...entries.map(({ issue, piece }) => [`articles/${piece.id}.html`, issue.iso]),
    ...dashboards.map((f) => [`dashboards/${f}`, null]),
  ];
  const xml = urls
    .map(([rel, lastmod]) => `  <url><loc>${SITE}/${rel}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`)
    .join('\n');
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xml}\n</urlset>\n`);
  console.log(`sitemap.xml — ${urls.length} URLs`);
}

main();
