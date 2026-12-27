// ===== Google Analytics (production only) =====
// The script lives in the PurplePAI-Website repo and is served at purplepai.com/js/analytics.js.
(function () {
  if (!/^(www\.)?purplepai\.com$/.test(location.hostname)) return;
  var s = document.createElement('script');
  s.src = '/js/analytics.js';
  document.head.appendChild(s);
})();

// ===== Search Filter =====
(function () {
  const searchInput = document.getElementById('search-input');
  const issueList = document.getElementById('issue-list');
  const noResults = document.getElementById('no-results');

  if (!searchInput || !issueList) return;

  searchInput.addEventListener('input', function () {
    const query = this.value.toLowerCase().trim();
    const cards = issueList.querySelectorAll('.issue-card');
    let visibleCount = 0;

    cards.forEach(function (card) {
      const text = card.textContent.toLowerCase();
      const keywords = (card.getAttribute('data-search') || '').toLowerCase();
      const match = !query || text.includes(query) || keywords.includes(query);
      card.style.display = match ? '' : 'none';
      if (match) visibleCount++;
    });

    if (noResults) {
      noResults.style.display = visibleCount === 0 && query ? 'block' : 'none';
    }
  });
})();

// ===== Mobile Nav Toggle =====
(function () {
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.querySelector('.site-nav');

  if (!toggle || !nav) return;

  toggle.addEventListener('click', function () {
    nav.classList.toggle('open');
    const expanded = nav.classList.contains('open');
    toggle.setAttribute('aria-expanded', expanded);
  });

  // Close nav when clicking a link
  nav.querySelectorAll('a').forEach(function (link) {
    link.addEventListener('click', function () {
      nav.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });
})();

// ===== Newsletter signup (Resend via /api/subscribe) =====
(function () {
  // On purplepai.com this site is proxied under /insights/; elsewhere it sits at the root.
  var endpoint = location.pathname.indexOf('/insights') === 0 ? '/insights/api/subscribe' : '/api/subscribe';

  document.querySelectorAll('form[data-subscribe]').forEach(function (form) {
    var msg = form.parentNode.querySelector('.subscribe-msg');
    var button = form.querySelector('button');
    var input = form.querySelector('input[type="email"]');

    function show(text, kind) {
      if (!msg) return;
      msg.textContent = text;
      msg.className = 'subscribe-msg ' + kind;
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = input.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        show('Please enter a valid email address.', 'err');
        input.focus();
        return;
      }
      var isBot = !!(form.company && form.company.value); // honeypot: the server accepts it but sends nothing
      button.disabled = true;
      show('Subscribing…', '');
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, company: form.company ? form.company.value : '' })
      })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (res.ok) {
            form.reset();
            if (!isBot) document.dispatchEvent(new CustomEvent('purplepai:newsletter-subscribed'));
            show('Almost done: check your inbox and click the link to confirm your subscription.', 'ok');
          } else {
            show(res.d.error || 'Something went wrong. Please try again.', 'err');
          }
        })
        .catch(function () { show('Network error. Please try again.', 'err'); })
        .then(function () { button.disabled = false; });
    });
  });
})();

// ===== Slide-in panels: the browse drawer and the issue TOC sheet (phones and tablets) =====
function makePanel(panel, openers) {
  var backdrop = document.createElement('div');
  backdrop.className = 'rail-backdrop';
  backdrop.hidden = true;
  document.body.appendChild(backdrop);
  var lastFocus = null;

  function setOpen(open) {
    panel.classList.toggle('open', open);
    backdrop.hidden = !open;
    document.body.style.overflow = open ? 'hidden' : '';
    openers.forEach(function (b) { b.setAttribute('aria-expanded', String(open)); });
    if (open) {
      lastFocus = document.activeElement;
      var first = panel.querySelector('a.active, a, button');
      if (first) first.focus({ preventScroll: true });
    } else if (lastFocus) {
      lastFocus.focus({ preventScroll: true });
    }
  }

  openers.forEach(function (b) { b.addEventListener('click', function () { setOpen(!panel.classList.contains('open')); }); });
  backdrop.addEventListener('click', function () { setOpen(false); });
  panel.querySelectorAll('.rail-close').forEach(function (b) { b.addEventListener('click', function () { setOpen(false); }); });
  panel.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel.classList.contains('open')) setOpen(false); });
  // Leaving phone width with the panel open: drop the open state so the desktop rail is plain.
  window.matchMedia('(min-width: 961px)').addEventListener('change', function (m) { if (m.matches) setOpen(false); });
}

// ===== Browse rail (index, topics/, tags/) =====
(function () {
  var rail = document.getElementById('browse-rail');
  if (!rail) return;
  // The build leaves a static backdrop for no-JS pages; makePanel adds its own.
  document.querySelectorAll('.page-layout > .rail-backdrop').forEach(function (b) { b.remove(); });
  makePanel(rail, Array.prototype.slice.call(document.querySelectorAll('.browse-toggle')));
  var active = document.querySelector('.browse-chip.active');
  if (active) {
    var row = active.parentNode, a = active.getBoundingClientRect(), r = row.getBoundingClientRect();
    if (a.right > r.right) row.scrollLeft += a.left - r.left - 16;
  }
})();

// ===== Issue page: "In this issue" rail, built from the page's own sections =====
(function () {
  var main = document.querySelector('main.container');
  if (!main || !main.querySelector('.issue-header')) return;

  var KIND = { 'ai-news': 'AI News', 'change-management': 'AI Change Management', 'workplace-trends': 'Workplace Trends', 'misc-tools': 'AI Tools' };

  function clean(s) { return (s || '').replace(/\s+/g, ' ').trim(); }
  function ensureId(el, text) {
    if (el.id) return el.id;
    var base = clean(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'section';
    var id = base, i = 2;
    while (document.getElementById(id)) id = base + '-' + i++;
    el.id = id;
    return id;
  }
  function pieceTitle(el) {
    if (el.getAttribute('data-title')) return clean(el.getAttribute('data-title'));
    if (/^H[1-6]$/.test(el.tagName)) return clean(el.textContent);
    var h = el.querySelector('h3, h4');
    return h ? clean(h.textContent) : '';
  }

  var entries = [];
  var lastTopic = null;
  var inPiece = false;
  var nodes = main.querySelectorAll('.editorial > h2, [data-topic], .org-article h3, .essay-section > h2, .bottom-line > h2, .issue-articles');
  Array.prototype.forEach.call(nodes, function (el) {
    if (el.hasAttribute('data-topic')) {
      var topic = el.getAttribute('data-topic');
      if (topic !== lastTopic) entries.push({ group: KIND[topic] || topic, kind: topic });
      lastTopic = topic;
      inPiece = true;
      var t = pieceTitle(el);
      if (t) entries.push({ text: t.replace(/^\d+\s*·\s*/, ''), target: el, sub: false });
    } else if (el.classList.contains('issue-articles')) {
      entries.push({ text: 'Standalone articles', target: el, sub: false, last: true });
    } else {
      var text = clean(el.textContent);
      if (!text || /^sources$/i.test(text)) return;
      var isEditorial = el.parentNode.classList.contains('editorial');
      if (isEditorial && el.closest('[data-topic]')) return; // an essay whose intro is the piece itself
      entries.push({ text: isEditorial ? "Editor's take" : text, target: el, sub: inPiece && !isEditorial });
    }
  });
  var links = entries.filter(function (e) { return e.target; });
  if (links.length < 2) return;

  // Layout: rail + body.
  var body = document.createElement('div');
  body.className = 'issue-body';
  while (main.firstChild) body.appendChild(main.firstChild);
  main.classList.add('issue-layout');
  document.body.classList.add('has-rail');

  var aside = document.createElement('aside');
  aside.className = 'issue-rail';
  aside.id = 'issue-toc';
  aside.setAttribute('aria-label', 'In this issue');
  aside.innerHTML =
    '<div class="toc-sheet-head"><span>In this issue</span><button type="button" class="rail-close" aria-label="Close contents">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>' +
    '<a class="toc-back" href="../index.html">&larr; All issues</a>' +
    '<nav><p class="rail-label toc-heading" style="padding-left:0">In this issue</p><ol class="toc-list"></ol></nav>';
  var list = aside.querySelector('.toc-list');

  entries.forEach(function (e) {
    var li = document.createElement('li');
    if (e.group) {
      li.className = 'toc-group kind-' + e.kind;
      li.textContent = e.group;
    } else {
      if (e.sub) li.className = 'toc-sub';
      var a = document.createElement('a');
      a.href = '#' + ensureId(e.target, e.text);
      a.textContent = e.text;
      e.link = a;
      li.appendChild(a);
    }
    list.appendChild(li);
  });

  var tags = body.querySelector('.issue-tags');
  if (tags) aside.appendChild(tags);

  // Phone bar: current section, opens the sheet.
  var bar = document.createElement('button');
  bar.type = 'button';
  bar.className = 'toc-bar';
  bar.setAttribute('aria-controls', 'issue-toc');
  bar.setAttribute('aria-expanded', 'false');
  bar.innerHTML = '<span class="toc-bar-step"></span><span class="toc-bar-title"></span>' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' +
    '<span class="toc-progress"></span>';
  var header = body.querySelector('.issue-header');
  header.parentNode.insertBefore(bar, header.nextSibling);

  main.appendChild(aside);
  main.appendChild(body);
  makePanel(aside, [bar]);

  // Scroll spy.
  var step = bar.querySelector('.toc-bar-step');
  var title = bar.querySelector('.toc-bar-title');
  var progress = bar.querySelector('.toc-progress');
  var current = -1;
  function update() {
    var line = document.querySelector('.site-header').offsetHeight + 80;
    var idx = 0;
    for (var i = 0; i < links.length; i++) {
      if (links[i].target.getBoundingClientRect().top <= line) idx = i;
    }
    if (idx !== current) {
      if (current >= 0) links[current].link.classList.remove('active');
      links[idx].link.classList.add('active');
      links[idx].link.setAttribute('aria-current', 'true');
      if (current >= 0) links[current].link.removeAttribute('aria-current');
      current = idx;
      step.textContent = (idx + 1) + ' / ' + links.length;
      title.textContent = links[idx].text;
      var r = links[idx].link.getBoundingClientRect(), ar = aside.getBoundingClientRect();
      if (window.innerWidth > 960 && (r.top < ar.top || r.bottom > ar.bottom)) aside.scrollTop += r.top - ar.top - 80;
    }
    var max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.width = (max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0) + '%';
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { ticking = false; update(); });
  }, { passive: true });
  window.addEventListener('resize', update);
  // The layout moved after the browser jumped to #piece-id; jump again.
  if (location.hash.length > 1) {
    var target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) target.scrollIntoView();
  }
  update();
})();

// ===== Share buttons: copy link, the phone's own share menu, and a GA `share` event for each =====
(function () {
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var field = document.createElement('textarea');
      field.value = text;
      field.style.cssText = 'position:fixed;top:0;opacity:0';
      document.body.appendChild(field);
      field.select();
      var ok = document.execCommand('copy');
      field.remove();
      if (ok) resolve(); else reject(new Error('copy failed'));
    });
  }

  document.querySelectorAll('.share-bar').forEach(function (bar) {
    var url = bar.getAttribute('data-share-url');
    var title = bar.getAttribute('data-share-title');
    var status = bar.querySelector('.share-status');
    var copyBtn = bar.querySelector('[data-share-copy]');
    var nativeBtn = bar.querySelector('[data-share-native]');
    var timer;

    // Only once /js/analytics.js has started GA, so nothing is recorded on localhost or previews.
    function track(method) {
      if (!window.__purplepaiAnalytics || !window.dataLayer) return;
      (function () { window.dataLayer.push(arguments); })('event', 'share', {
        method: method,
        content_type: bar.getAttribute('data-share-type'),
        item_id: bar.getAttribute('data-share-id')
      });
    }

    function onLink(e) {
      if (e.type === 'auxclick' && e.button !== 1) return;
      var link = e.target.closest('[data-share-method]');
      if (link) track(link.getAttribute('data-share-method'));
    }
    bar.addEventListener('click', onLink);
    bar.addEventListener('auxclick', onLink);

    copyBtn.hidden = false;
    copyBtn.addEventListener('click', function () {
      copy(url).then(function () { track('copy_link'); return 'Link copied'; }, function () { return 'Copy failed. Use the address bar instead.'; })
        .then(function (message) {
          status.textContent = message;
          clearTimeout(timer);
          timer = setTimeout(function () { status.textContent = ''; }, 3000);
        });
    });

    // Touch devices only: this is the route to Instagram, Messages, WhatsApp and the rest.
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      nativeBtn.hidden = false;
      nativeBtn.addEventListener('click', function () {
        navigator.share({ title: title, url: url }).then(function () { track('phone_menu'); }, function () { /* closed without sharing */ });
      });
    }
  });
})();
