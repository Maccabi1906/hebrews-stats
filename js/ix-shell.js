/*
 * Hebrews Intelligence app shell: the site is a set of views switched instantly from the rail (desktop) or the bottom
 * tab bar (phone). Navigation never depends on scrolling: every view starts at its top.
 *
 *   Routes      #home (default, also an empty hash), #matches, #awards, #daily, #coach, #squad (squad cards and the players table; #stats still lands there), #personal-records ("שיאים", with the leaders tab)
 *               (single-match personal records, js/ix-records.js; in the rail after the squad, in the phone's "עוד" sheet),
 *               #standings.
 *   Old links   any #<id> of an element inside a view opens that view (#table -> stats, #records -> squad, #overview -> standings),
 *               and scrolls to it when it isn't the view's first section. #match-<id> opens the matches view first, then
 *               render-matches.js opens the match. #player=<tag> keeps the current view (home on a fresh load) and
 *               player-panel.js opens the profile over it.
 *   History     menu tabs replace the entry; steps into a match, a player or a card's screen push one.
 *   Events      document 'ix:view' {detail: {view, prev}} after a view is shown (also once for the first view, on
 *               DOMContentLoaded, after app.js has rendered), and a window 'resize' so size-measuring renderers redraw.
 *               document 'ix:navigate' {detail: {view}} asks the shell to switch view. window.IXShell = {go, current}.
 *
 * Runs before app.js, so the right view is displayed before the renderers act on a deep link.
 */
(function () {
  'use strict';

  const VIEWS = ['me', 'home', 'matches', 'awards', 'daily', 'coach', 'squad', 'personal-records', 'standings'];
  const TITLE = 'The Hebrews';
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const views = new Map([...document.querySelectorAll('[data-ix-view]')].map((v) => [v.dataset.ixView, v]));
  if (!views.size) return;
  let current = null;

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  const toTop = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

  /* Back to the same place (owner, 2026-12-14): a step into something from a card or link (a match, a player, a card's
     full screen in another view) adds a history entry, and the entry we leave keeps its scroll position. Switching tabs
     in the menu adds none (owner, same day: back must not walk through every tab). Back, in the browser or with the "חזרה"
     button, returns to that view at that point. */
  let depth = (history.state && history.state.ixIdx) || 0;
  function remember() {
    history.replaceState({ ...(history.state || {}), ixView: current, ixIdx: depth, ixY: Math.round(window.scrollY) }, '', location.href);
  }
  function pushEntry(state, hash, saved = false) {
    if (!saved) remember();
    depth += 1;
    history.pushState({ ...state, ixIdx: depth }, '', hash);
    paintBack();
  }
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'ix-back';
  backBtn.hidden = true;
  backBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 6l6 6-6 6"/></svg><span>חזרה</span>';
  backBtn.addEventListener('click', () => history.back());
  document.body.append(backBtn);
  function paintBack() { backBtn.hidden = depth <= 0; }

  /** What a hash means: { view, target } where target is an element to bring into view (an old section anchor). */
  const mine = () => { try { const t = localStorage.getItem('hb-me'); return !!t && t !== 'guest'; } catch (e) { return false; } };
  function parse(hash) {
    const h = decodeURIComponent(String(hash || '').replace(/^#/, ''));
    /* "המקום שלי" (owner, 2026-12-14): a visitor who picked a player opens on his own page; #home is still the overview */
    if (!h || h === 'top') return { view: mine() ? 'me' : 'home' };
    if (h === 'home') return { view: 'home' };
    if (VIEWS.includes(h)) return { view: h };
    /* the players table moved into the squad view (owner, 2026-12-14): old #stats links land on it */
    if (h === 'stats') return { view: 'squad', target: document.getElementById('table') };
    if (h.startsWith('player=')) return { view: current || 'home', keep: true };
    if (h.startsWith('match-')) return { view: 'matches', target: document.getElementById(h) };
    const el = document.getElementById(h);
    const host = el?.closest('[data-ix-view]');
    if (host) return { view: host.dataset.ixView, target: host.querySelector('.section') === el ? null : el };
    return null;
  }

  function focusHeading(view) {
    const head = view.querySelector('h1, h2');
    const target = head || view;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }

  function markNav(name) {
    document.querySelectorAll('[data-ix-go]').forEach((a) => {
      if (a.dataset.ixGo === name && !a.closest('.ix-brand, .ix-nav__logo')) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    /* The phone's "עוד" tab lights up for the views that live in its sheet. */
    const inSheet = !!document.querySelector(`.ix-sheet [data-ix-go="${name}"]`);
    document.getElementById('ix-more-btn')?.classList.toggle('is-current', inSheet);
  }

  /**
   * Shows one view. opts: push (add a history entry), replace (rewrite the URL without an entry), focus (move focus to
   * the view's heading), target (an element to scroll to after showing), announce (dispatch ix:view now).
   */
  function show(name, opts = {}) {
    const view = views.get(name);
    if (!view) return;
    const prev = current;
    const changed = prev !== name;
    if (opts.push) remember(); /* before the views switch, while the page still has its height */
    if (changed) {
      views.forEach((v, key) => { v.hidden = key !== name; });
      current = name;
      document.documentElement.dataset.ixCurrent = name;
      document.title = name === 'home' ? `${TITLE} · Intelligence` : `${view.dataset.ixLabel} · ${TITLE}`;
      markNav(name);
      if (prev && !still.matches) {
        view.classList.remove('ix-view--enter');
        void view.offsetWidth; /* restart the enter animation */
        view.classList.add('ix-view--enter');
      }
    }
    if (opts.push) pushEntry({ ixView: name }, `#${name}`, true);
    else if (opts.replace) history.replaceState({ ...(history.state || {}), ixView: name }, '', `#${name}`);
    if (Number.isFinite(opts.restoreY)) {
      /* twice: once now, once after lazy parts (charts, images) settle */
      const y = opts.restoreY;
      requestAnimationFrame(() => { window.scrollTo({ top: y, left: 0, behavior: 'instant' }); setTimeout(() => window.scrollTo({ top: y, left: 0, behavior: 'instant' }), 120); });
    } else if (opts.target) {
      const t = opts.target;
      requestAnimationFrame(() => t.scrollIntoView({ block: 'start', behavior: 'instant' }));
    } else if (changed || opts.top) {
      toTop();
    }
    if (opts.focus) focusHeading(view);
    if (changed && opts.announce !== false) announce(name, prev);
  }

  function announce(view, prev) {
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      document.dispatchEvent(new CustomEvent('ix:view', { detail: { view, prev } }));
    });
  }

  function go(name, { push = false, focus = true } = {}) {
    if (!views.has(name)) return;
    closeSheet();
    if (name === current) {
      /* Same tab again: back to the top of the view, the way app tab bars work. */
      toTop();
      if (focus) focusHeading(views.get(name));
      return;
    }
    if (push) { show(name, { push: true, focus }); return; }
    /* A tab (owner, 2026-12-14): switching sections is not a step into something, so it adds no history entry and
       clears the "חזרה" button. Only opening a match, a player or a card's full screen is a step that back undoes. */
    show(name, { focus });
    depth = 0;
    history.replaceState({ ixView: name, ixIdx: 0 }, '', `#${name}`);
    paintBack();
  }

  /* ---------- links and buttons ---------- */
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    /* A match opened from anywhere (today's list, the form strip, the dashboard): show the matches view first, then
       render-matches.js opens it and writes #match-<id> over this entry. */
    const openMatch = e.target.closest('[data-open-match]');
    if (openMatch) {
      if (current !== 'matches') show('matches', { push: true });
      return;
    }
    const nav = e.target.closest('[data-ix-go]');
    if (nav) {
      e.preventDefault();
      go(nav.dataset.ixGo);
      return;
    }
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (href === '#main' || href.startsWith('#player=') || href.startsWith('#match-')) return;
    const r = parse(href);
    if (!r || r.keep) return;
    e.preventDefault();
    /* Other handlers on this link (the day summary's "to the full day" link) still run after this. */
    if (r.view !== current) show(r.view, { push: true, focus: !r.target, target: r.target });
    else if (r.target) r.target.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, true);

  /* Old in-page jumps that call scrollIntoView on a section in another view (render-awards.js: day link -> #daily). */
  document.addEventListener('ix:navigate', (e) => go(e.detail?.view, { push: true, focus: e.detail?.focus !== false }));

  /* Back and forward. */
  window.addEventListener('popstate', () => {
    const st = history.state || {};
    depth = st.ixIdx || 0;
    paintBack();
    const r = parse(location.hash);
    const panel = document.getElementById('player-panel');
    if (panel?.open && !location.hash.startsWith('#player=')) panel.close();
    if (!r) return;
    if (r.keep) return;
    if (Number.isFinite(st.ixY)) {
      /* an entry we left: back to its view at the same scroll point */
      show(r.view, { restoreY: st.ixY });
      return;
    }
    const match = location.hash.match(/^#match-(.+)$/);
    if (match) {
      /* A #match-<id> reached in the same page (back/forward, a pasted link): render-matches.js opens matches only on
         load or on a [data-open-match] click, so hand it one. */
      show('matches', {});
      openMatchById(decodeURIComponent(match[1]));
      return;
    }
    show(r.view, { target: r.target, focus: true });
    /* A typed or pasted view hash: the browser's own jump to the section can land after this. */
    if (!r.target) requestAnimationFrame(toTop);
  });

  function openMatchById(id) {
    const host = views.get('matches');
    if (!host) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.hidden = true;
    b.dataset.openMatch = id;
    host.append(b);
    b.click();
    b.remove();
  }

  /* Closing a player profile: player-panel.js clears the hash; put the current view back in the URL. */
  document.getElementById('player-panel')?.addEventListener('close', () => {
    setTimeout(() => {
      if (!location.hash && current && current !== 'home') history.replaceState({ ixView: current }, '', `#${current}`);
    }, 0);
  });

  /* ---------- phone "עוד" sheet ---------- */
  const sheet = document.getElementById('ix-sheet');
  const moreBtn = document.getElementById('ix-more-btn');
  function closeSheet() {
    if (!sheet?.open) return;
    sheet.close();
  }
  if (sheet && moreBtn) {
    moreBtn.addEventListener('click', () => {
      if (sheet.open) { closeSheet(); return; }
      sheet.showModal();
      moreBtn.setAttribute('aria-expanded', 'true');
    });
    sheet.addEventListener('close', () => moreBtn.setAttribute('aria-expanded', 'false'));
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet || e.target.closest('[data-ix-sheet-close]')) closeSheet();
    });
  }

  /* ---------- top bar: last EA sync and a live clock (Israel time) ---------- */
  const clockFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Asia/Jerusalem' });
  const hmFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jerusalem' });
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' });
  const dmFmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });
  const clock = document.getElementById('ix-clock');
  const sync = document.getElementById('ix-sync');
  const status = document.getElementById('ix-status');
  const statusLabel = document.getElementById('ix-status-label');
  const fetched = Date.parse(window.HEBREWS_DATA?.fetchedAt || '');

  function tickClock() {
    if (!clock) return;
    const now = new Date();
    clock.textContent = clockFmt.format(now);
    clock.dateTime = now.toISOString();
  }
  function paintSync() {
    if (!sync) return;
    if (!Number.isFinite(fetched)) { sync.textContent = '--'; return; }
    const d = new Date(fetched);
    const sameDay = dayFmt.format(d) === dayFmt.format(new Date());
    sync.textContent = sameDay ? hmFmt.format(d) : `${dmFmt.format(d)} ${hmFmt.format(d)}`;
    const ago = window.HB?.timeAgo ? window.HB.timeAgo(fetched / 1000) : '';
    sync.title = ago ? `נמשך מ-EA ${ago}` : '';
    /* The data refreshes every 10 minutes; two hours without a pull means the sync is behind. */
    const stale = Date.now() - fetched > 2 * 3600 * 1000;
    status?.classList.toggle('is-stale', stale);
    /* A pull where some EA sources did not answer is shown as partial, not as a full sync (the old files stay in use). */
    const failed = window.HEBREWS_DATA?.sync?.failed || [];
    status?.classList.toggle('is-stale', stale || failed.length > 0);
    if (statusLabel) statusLabel.textContent = stale ? 'העדכון מתעכב' : failed.length ? 'עדכון חלקי' : 'מחובר';
    if (failed.length) sync.title = `${sync.title ? `${sync.title}. ` : ''}במשיכה האחרונה ${failed.length} מקורות של EA לא ענו, ולכן חלק מהנתונים ישנים יותר`;
  }
  tickClock();
  paintSync();
  let clockTimer = setInterval(tickClock, 1000);
  setInterval(paintSync, 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    clearInterval(clockTimer);
    if (document.visibilityState === 'visible') { tickClock(); paintSync(); clockTimer = setInterval(tickClock, 1000); }
  });

  /* ---------- first view ---------- */
  const first = parse(location.hash) || { view: 'home' };
  show(first.view, { announce: false, target: first.target });
  if (!first.target) {
    toTop();
    /* A view hash is also its first section's id, so the browser may still jump a few pixels to it after load. */
    const pinned = !/^#(match-|player=)/.test(location.hash);
    if (pinned) window.addEventListener('load', () => { if (window.scrollY < 160) toTop(); }, { once: true });
  }
  document.addEventListener('DOMContentLoaded', () => {
    document.dispatchEvent(new CustomEvent('ix:view', { detail: { view: current, prev: null, initial: true } }));
  });

  paintBack();
  window.IXShell = { go, current: () => current, views: VIEWS.slice(), pushEntry, depth: () => depth };
})();
