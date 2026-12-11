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
