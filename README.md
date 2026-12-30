# The AI Brief

A curated weekly digest of the most important developments in artificial intelligence. Static site hosted on GitHub Pages.

## Weekly Workflow

To publish a new issue:

1. **Copy the template**
   ```
   cp issues/TEMPLATE.html issues/YYYY-MM-DD.html
   ```

2. **Edit the new issue file**
   - Update the issue number, date, and title
   - Write the editorial section (2–4 paragraphs)
   - Add curated links with source badges and category tags
   - Give every piece (each story, Org briefing, tool callout) a topic tag: `id="short-slug" data-topic="TOPIC"` (see below)
   - Give every piece its role and theme tags: `data-tags="cfo ai-economics"` (see Browse by Role and Theme)
   - Optional: `data-share-image="images/my-hero.png"` on a piece uses that 1200x630 PNG as its social preview instead of the text card
   - Update previous/next navigation links

3. **Update `index.html`**
   - Add a new `<li>` issue card at the top of the issue list
   - Include `data-search` keywords for search filtering
   - Leave out the pieces list and tag chips: the build adds them to the card (between `nav:card` markers)

4. **Update `feed.xml`**
   - Add a new `<item>` entry at the top of the channel

5. **Rebuild the generated pages** (optional locally; Vercel runs this on every deploy)
   ```
   npm run build
   ```
   Keep the issue's `<title>` to about 60 characters (search engines cut it off there); the full headline belongs in the `<h1>`.

6. **Commit and push**
   ```
   git add -A && git commit -m "Publish Issue #N" && git push
   ```

## Subscriber emails

Sign-up is double opt-in via Resend (`api/subscribe.js` sends a confirmation link, `confirm.html` + `api/confirm.js` add the contact to the Newsletter segment).

When a push to `master` **adds** a new `issues/YYYY-MM-DD.html`, `.github/workflows/notify-new-issue.yml` runs `scripts/notify-new-issue.js`, which schedules a Resend Broadcast to the Newsletter segment **1 day later** (headline, card summary, standalone articles, link to the issue). Edits to existing issues never re-send, and each broadcast is named `issue-YYYY-MM-DD` so an issue is only emailed once.

- Skip the email: put `[skip notify]` in the commit message (or PR title for squash merges).
- Cancel or edit a scheduled email: Resend → Broadcasts, before it sends.
- Preview locally: `DRY_RUN=1 node scripts/notify-new-issue.js issues/YYYY-MM-DD.html`
- Needs GitHub repo secrets `RESEND_API_KEY` and `RESEND_SEGMENT_ID`.

## Browse by Topic

Besides the by-date issue list, Insights has four section views generated from the issues themselves: `topics/ai-news.html`, `topics/change-management.html`, `topics/workplace-trends.html`, `topics/misc-tools.html`.

`scripts/build-topics.js` scans `issues/YYYY-MM-DD.html` for elements with `data-topic` and lists each one, newest issue first, linking back to `issues/<date>.html#<id>`. Nothing is copied or rewritten. The issue pages stay the source of truth, and the generated `topics/*.html` files should not be edited by hand.

| `data-topic` | Topic page |
|---|---|
| `ai-news` | AI News |
| `change-management` | AI Change Management |
| `workplace-trends` | AI Trends in the Workplace |
| `misc-tools` | Misc. & AI Tools |

Title comes from the first `<h3>`/`<h4>` in the piece (or the tag itself if it's a heading); summary is the first `<p>` after the title. Override either with `data-title="..."` / `data-summary="..."`.

## Browse by Role and Theme

Every page that lists issues or pieces (home, `topics/`, `tags/`) has a side rail with three groups: **Browse** (all issues and the four sections), **By role** and **By theme**. On phones the rail becomes a drawer opened from the Browse bar, with a row of quick chips beside it.

Tags are set per piece with `data-tags`, space-separated. The list, labels and blurbs live in `TAGS` in `scripts/issues.js`; add a tag there and it gets a page, a rail entry and a chip.

| `data-tags` | Label | Group |
|---|---|---|
| `ceo` | CEO & Board | role |
| `chro` | CHRO | role |
| `cfo` | CFO | role |
| `cto` | CTO / CIO | role |
| `cmo` | CMO | role |
| `legal-risk` | Legal & Risk | role |
| `future-of-work` | AI & Future of Work | theme |
| `org-design` | Org Design | theme |
| `tools-hacks` | AI Tools & Hacks | theme |
| `agents` | Agents | theme |
| `ai-economics` | AI Economics | theme |
| `financial-services` | Financial Services | theme |

`scripts/build-topics.js` writes `tags/<key>.html` (a tag with no pieces gets no page), the rail in `index.html` (`nav:rail` markers), each home-page card's pieces and tag chips (`nav:card`), and each issue's tag chips (`nav:tags`). Do not edit inside the `nav:` markers or in `tags/`.

Issue pages get an "In this issue" rail built in the browser by `js/main.js` from the page's own sections: Editor's Take, each `data-topic` piece grouped by section, the Org briefing's `<h3>` sub-sections, essay `<h2>`s, and the standalone-article list. It highlights the section in view; on phones it is a bar under the header that opens as a bottom sheet. No per-issue work is needed.

## Search and AI-engine plumbing

`scripts/build-seo.js` runs after the topic build and needs no per-issue work:

- **Standalone articles.** Every tagged piece of 150 words or more gets its own page at `articles/<id>.html`, with a byline, breadcrumb, and links to related pieces. Shorter link blurbs stay inside their issue. The `id` is the URL, so do not change an `id` after publishing.
- **Head tags.** A canonical URL (always `https://purplepai.com/insights/...`), Open Graph and Twitter tags, and JSON-LD are written into every page between `<!-- seo:start -->` and `<!-- seo:end -->`.
- **Issue pages** get a list of their standalone articles above the issue nav, between `<!-- seo:toc:start -->` and `<!-- seo:toc:end -->`.
- **Preview images** (`images/og/`): the picture LinkedIn, X and others show when a page is shared. Each issue has a card with its number, date and headline; each article has a bold social card built from its title (`images/og/articles/<id>.png`). The title before its first colon, dash or full stop is the big line; override with `data-share-hook` and `data-share-sub` on the piece. `npm run build` draws new or changed ones using the Chrome on your machine. Vercel has no Chrome, so **run the build locally and commit `images/og/` with each new issue** (`git add images/og`); otherwise those pages fall back to the generic image.
- **Share buttons** (LinkedIn, X, Facebook, email, copy link, plus the phone's share menu on touch devices) go under the headline and at the end of every issue and article, between `seo:share` and `seo:share-end` markers on issue pages. They are plain links with no third-party scripts. LinkedIn, X, Facebook and email links carry UTM tags (`utm_campaign=issue-24` or the article id, `utm_content=share_button`); copy link and the phone menu stay clean. Every button sends GA a `share` event with `method`, `content_type` and `item_id`. For your own posts, use the same tags with `utm_content=will_post`. Never put UTM tags on links between our own pages.
- **`sitemap.xml`** lists every indexable page. `robots.txt` lives in the PurplePAI-Website repo, since it has to sit at the domain root, and points here.

Do not edit inside the `seo:` markers or in `articles/`; both are rewritten on every build. The author and publisher details are constants at the top of `scripts/build-seo.js`.

## Category Tags

Available category classes for curated links:

| Class | Label |
|-------|-------|
| `research` | Research |
| `industry` | Industry |
| `policy` | Policy |
| `open-source` | Open Source |
| `opinion` | Opinion |
| `tutorial` | Tutorial |

## Local Preview

Open `index.html` in a browser. No build step required.

## License

Content © 2026 The AI Brief. All rights reserved.
