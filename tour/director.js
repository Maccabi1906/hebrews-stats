// director.js: scroll director for the Hebrews data museum (demo2).
// Native scroll drives everything: no scroll-jacking, passive listeners, one rAF loop.
// Camera progress (museum:progress) is lerped; overlay state (.is-active, map rail) follows the real scroll.
// Works with or without scene.js / exhibits.js: every external hook is optional.

const HALL_NAMES = ['כניסה', 'יום המשחקים', 'הסגל', 'חדר הגביעים', 'חדר המאמן'];
const SQUAD_HALL = 2;
const VEIL_MIN_MS = 400;
const VEIL_MAX_MS = 4000;
const VEIL_IDLE_MS = 1200; // no museum:loading at all by then: assume no loader and lift the veil
const CARD_DELAYS = [0, 50, 90, 120, 150, 175, 200, 220]; // non-uniform stagger (ms)
const LERP_RATE = 8; // per second; time constant ~125ms

const root = document.documentElement;
const reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const reduced = () => !!(reduceMQ && reduceMQ.matches);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const emit = (name, detail) => {
  try { document.dispatchEvent(new CustomEvent(name, { detail })); } catch (_) { /* never throw */ }
};

const state = {
  halls: [],
  tops: [],
  spans: [],
  maxScroll: 1,
  vh: window.innerHeight || 1,
  targetY: 0,
  smoothY: 0,
  lastT: 0,
  raf: 0,
  active: -1,
  lastEmit: '',
  scrolled: false,
  currentTag: null,
};

/* ---------- halls and measurement ---------- */

function collectHalls() {
  const list = Array.from(document.querySelectorAll('.hall[data-hall]'));
  list.sort((a, b) => Number(a.dataset.hall) - Number(b.dataset.hall));
  state.halls = list;
  list.forEach((hall, i) => {
    if (!hall.hasAttribute('tabindex')) hall.setAttribute('tabindex', '-1');
    if (!hall.hasAttribute('aria-label') && !hall.hasAttribute('aria-labelledby')) {
      hall.setAttribute('aria-label', hallName(i));
    }
    prepareCards(hall);
  });
}

function hallName(i) {
  const hall = state.halls[i];
  return (hall && hall.dataset.hallName) || HALL_NAMES[i] || `אולם ${i + 1}`;
}

// Cards to stagger: [data-reveal] if the page marks them, otherwise the children of the hall's
// first wrapper (the sticky panel). Only transform/opacity are animated (director.css).
function prepareCards(hall) {
  let cards = Array.from(hall.querySelectorAll('[data-reveal]'));
  if (!cards.length) {
    const wrap = hall.firstElementChild;
    cards = wrap ? Array.from(wrap.children) : [];
  }
  cards.slice(0, 12).forEach((el, i) => {
    el.classList.add('dr-card');
    el.style.setProperty('--dr-d', `${CARD_DELAYS[Math.min(i, CARD_DELAYS.length - 1)]}ms`);
  });
}

function measure() {
  if (!state.halls.length || !state.halls[0].isConnected) collectHalls();
  state.vh = window.innerHeight || 1;
  const sy = window.scrollY || 0;
  const docH = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
  state.maxScroll = Math.max(1, docH - state.vh);
  state.tops = state.halls.map((h) => h.getBoundingClientRect().top + sy);
  state.spans = state.tops.map((top, i) => {
    const next = i < state.tops.length - 1 ? state.tops[i + 1] : state.maxScroll;
    return Math.max(1, next - top);
  });
  state.targetY = sy;
  updateOverlay(sy);
  measureSheets();
  kick();
}

/* ---------- progress ---------- */

// Camera coordinate for a scroll value: hall by its top reaching the viewport top,
// local 0..1 across the distance to the next hall (last hall: to the end of the page).
function progressAt(y) {
  const p = clamp(y / state.maxScroll, 0, 1);
  const n = state.tops.length;
  if (!n) return { p, hall: Math.min(4, Math.floor(p * 5)), local: (p * 5) % 1 };
  let hall = 0;
  for (let i = 0; i < n; i++) if (y >= state.tops[i] - 0.5) hall = i;
  const local = clamp((y - state.tops[hall]) / state.spans[hall], 0, 1);
  return { p, hall, local };
}

function emitProgress(y, force) {
  const d = progressAt(y);
  const key = `${d.p.toFixed(4)}|${d.hall}|${d.local.toFixed(4)}`;
  if (!force && key === state.lastEmit) return;
  state.lastEmit = key;
  emit('museum:progress', d);
}

// Overlay: active hall is the one under the middle of the viewport (real scroll, no lerp).
function updateOverlay(y) {
  const probe = y + state.vh * 0.5;
  let active = 0;
  for (let i = 0; i < state.tops.length; i++) if (probe >= state.tops[i]) active = i;
  if (active !== state.active) setActive(active);
  if (rail.fill) {
    const p = clamp(y / state.maxScroll, 0, 1);
    rail.fill.style.setProperty('--dr-p', String(p));
  }
  if (!state.scrolled && y > 40) {
    state.scrolled = true;
    hint.hide();
  }
}

function setActive(i) {
  state.active = i;
  state.halls.forEach((h, k) => h.classList.toggle('is-active', k === i));
  rail.buttons.forEach((b, k) => {
    if (k === i) b.setAttribute('aria-current', 'location');
    else b.removeAttribute('aria-current');
  });
  if (rail.label) rail.label.textContent = hallName(i);
  root.dataset.hall = String(i);
  closeSheets(); // a new hall starts with its sheet closed, so the exhibit is in view
}

/* ---------- the loop ---------- */

function onScroll() {
  state.targetY = window.scrollY || 0;
  updateOverlay(state.targetY);
  kick();
}

function kick() {
  if (!state.raf) {
    state.lastT = 0;
    state.raf = requestAnimationFrame(tick);
  }
}

function tick(t) {
  state.raf = 0;
  const dt = state.lastT ? Math.min(0.1, (t - state.lastT) / 1000) : 1 / 60;
  state.lastT = t;
  const diff = state.targetY - state.smoothY;
  if (reduced() || Math.abs(diff) < 0.5 || document.hidden) state.smoothY = state.targetY;
  else state.smoothY += diff * (1 - Math.exp(-LERP_RATE * dt));
  emitProgress(state.smoothY, false);
  if (state.smoothY !== state.targetY) state.raf = requestAnimationFrame(tick);
}

/* ---------- jump ---------- */

function jumpTo(i, focusHall) {
  const hall = state.halls[i];
  const top = hall ? state.tops[i] : (state.maxScroll * i) / 4;
  window.scrollTo({ top: i === 0 ? 0 : Math.ceil(top), behavior: reduced() ? 'auto' : 'smooth' });
  if (focusHall && hall) {
    try { hall.focus({ preventScroll: true }); } catch (_) { /* old browsers */ }
  }
}

/* ---------- map rail ---------- */

const rail = { el: null, buttons: [], fill: null, label: null };

function buildRail() {
  if (document.querySelector('.dr-map')) return;
  const nav = document.createElement('nav');
  nav.className = 'dr-map';
  nav.setAttribute('aria-label', 'מפת המוזיאון');

  const track = document.createElement('span');
  track.className = 'dr-map__track';
  track.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('span');
  fill.className = 'dr-map__fill';
  track.appendChild(fill);

  const ol = document.createElement('ol');
  ol.className = 'dr-map__list';
  HALL_NAMES.forEach((name, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dr-map__stop';
    b.dataset.stop = String(i);
    b.innerHTML = '<span class="dr-map__dot" aria-hidden="true"></span><span class="dr-map__name"></span>';
    b.querySelector('.dr-map__name').textContent = name;
    b.addEventListener('click', () => jumpTo(i, true));
    li.appendChild(b);
    ol.appendChild(li);
  });

  // Phone: the active hall's name, shown above the dots.
  const label = document.createElement('span');
  label.className = 'dr-map__label';
  label.setAttribute('aria-hidden', 'true');

  // Arrow keys move between stops (roving within the rail), Home/End jump to the ends.
  ol.addEventListener('keydown', (e) => {
    const idx = rail.buttons.indexOf(document.activeElement);
    if (idx < 0) return;
    let next = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = Math.min(4, idx + 1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = Math.max(0, idx - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 4;
    if (next < 0) return;
    e.preventDefault();
    rail.buttons[next].focus();
  });

  nav.append(track, ol, label);
  document.body.appendChild(nav);
  rail.el = nav;
  rail.buttons = Array.from(ol.querySelectorAll('button'));
  rail.fill = fill;
  rail.label = label;
}

/* ---------- loading veil ---------- */

const veil = {
  el: null, bar: null, shownAt: 0, done: false, seen: false, timer: 0,
  build() {
    if (document.querySelector('.dr-veil')) return;
    const el = document.createElement('div');
    el.className = 'dr-veil';
    el.setAttribute('role', 'status');
    el.innerHTML =
      '<div class="dr-veil__inner">' +
      '<span class="dr-veil__title">The Hebrews</span>' +
      '<span class="dr-veil__text">פותחים את דלתות המוזיאון</span>' +
      '<span class="dr-veil__bar" aria-hidden="true"><span class="dr-veil__fill"></span></span>' +
      '</div>';
    document.body.appendChild(el);
    this.el = el;
    this.bar = el.querySelector('.dr-veil__fill');
    this.shownAt = performance.now();
    setTimeout(() => this.hide(), VEIL_MAX_MS);
    setTimeout(() => { if (!this.seen) this.hide(); }, VEIL_IDLE_MS);
    if (root.classList.contains('no-webgl')) this.hide();
  },
  progress(p) {
    this.seen = true;
    const v = clamp(Number(p) || 0, 0, 1);
    if (this.bar) this.bar.style.transform = `scaleX(${v})`;
    if (v >= 1) this.hide();
  },
  hide() {
    if (this.done || !this.el) return;
    const wait = Math.max(0, VEIL_MIN_MS - (performance.now() - this.shownAt));
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.done) return;
      this.done = true;
      this.el.classList.add('is-done');
      root.classList.add('dr-loaded');
      const remove = () => { if (this.el && this.el.parentNode) this.el.remove(); };
      this.el.addEventListener('transitionend', remove, { once: true });
      setTimeout(remove, 800); // in case transitionend never fires
      emitProgress(state.smoothY, true);
    }, wait);
  },
};

/* ---------- entrance hint ---------- */

const hint = {
  el: null,
  build() {
    let el = document.querySelector('[data-scroll-hint]');
    if (!el) {
      el = document.createElement('div');
      el.className = 'dr-hint';
      el.innerHTML = '<span class="dr-hint__text">גללו כדי להיכנס</span><span class="dr-hint__chev" aria-hidden="true"></span>';
      document.body.appendChild(el);
    } else {
      el.classList.add('dr-hint--page');
    }
    this.el = el;
    if ((window.scrollY || 0) > 40) { state.scrolled = true; this.hide(); }
  },
  hide() {
    if (this.el) this.el.classList.add('is-hidden');
  },
};

/* ---------- phone: hall cards as compact bottom sheets ---------- */

// On phones the card would cover the 3D view. Each card becomes a sheet that peeks its head
// (the part that names the exhibit) and opens on a tap or an upward flick of its grip.
// Only `translate` moves (GPU), the reveal keeps using opacity/transform on the same element.
const phoneMQ = window.matchMedia ? window.matchMedia('(max-width: 720px)') : null;
const PEEK_SEL = '.roster, .dossier__head, .day-tally, .coach__headline, .coach__head, .readouts';
const sheets = [];

function sheetPeek(panel) {
  // the sheet shows everything down to its last "head" element
  const top = panel.getBoundingClientRect().top - panel.scrollTop;
  let bottom = 0;
  panel.querySelectorAll(PEEK_SEL).forEach((el) => {
    if (el.closest('.bars, .quote')) return;
    const b = el.getBoundingClientRect().bottom - top;
    if (b > bottom && b < 340) bottom = b;
  });
  return Math.round(bottom ? bottom + 14 : 150);
}

function setSheet(panel, open, focusInside) {
  const btn = panel.querySelector(':scope > .sheet-toggle');
  panel.classList.toggle('is-open', !!open);
  if (!open) panel.scrollTop = 0;
  if (btn) {
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    const t = btn.querySelector('.sheet-toggle__text');
    if (t) t.textContent = open ? 'פחות פרטים' : 'עוד פרטים';
  }
  if (focusInside && open) panel.focus({ preventScroll: true });
}

function measureSheets() {
  if (!phoneMQ || !phoneMQ.matches) return;
  const entrance = document.querySelector('.panel--readouts');
  if (entrance) root.style.setProperty('--entrance-card', `${Math.round(entrance.offsetHeight)}px`);
  sheets.forEach((panel) => panel.style.setProperty('--peek', `${sheetPeek(panel)}px`));
}

function buildSheets() {
  document.querySelectorAll('.hall__panel').forEach((panel, i) => {
    if (panel.classList.contains('panel--readouts')) return; // the entrance card is short: always open
    if (panel.querySelector(':scope > .sheet-toggle')) return;
    if (!panel.id) panel.id = `hall-card-${i}`;
    if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sheet-toggle';
    btn.setAttribute('aria-controls', panel.id);
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<span class="sheet-toggle__grip" aria-hidden="true"></span><span class="sheet-toggle__text">עוד פרטים</span>';
    panel.prepend(btn);
    panel.classList.add('is-sheet');
    sheets.push(panel);

    let start = null;
    btn.addEventListener('pointerdown', (e) => { start = { y: e.clientY, t: performance.now() }; });
    btn.addEventListener('pointerup', (e) => {
      if (!start) return;
      const dy = e.clientY - start.y;
      const v = Math.abs(dy) / Math.max(1, performance.now() - start.t);
      start = null;
      if (Math.abs(dy) > 24 || v > 0.11) { btn.dataset.flick = '1'; setSheet(panel, dy < 0); }
    });
    btn.addEventListener('click', () => {
      if (btn.dataset.flick) { delete btn.dataset.flick; return; }
      setSheet(panel, !panel.classList.contains('is-open'));
    });
    // keyboard users tabbing into a closed sheet: open it so the focused control is visible
    panel.addEventListener('focusin', (e) => {
      if (phoneMQ && phoneMQ.matches && e.target !== btn && e.target !== panel && !panel.classList.contains('is-open')) setSheet(panel, true);
    });
  });
  requestAnimationFrame(measureSheets);
}

function closeSheets(except) {
  sheets.forEach((panel) => { if (panel !== except && panel.classList.contains('is-open')) setSheet(panel, false); });
}

/* ---------- squad dossier ---------- */

function squadTags() {
  const squad = window.MUSEUM && Array.isArray(window.MUSEUM.squad) ? window.MUSEUM.squad : [];
  return squad.map((p) => p && p.tag).filter(Boolean);
}

function selectPlayer(tag, opts) {
  if (!tag) return;
  const fromScene = opts && opts.fromScene;
  state.currentTag = tag;
  try {
    const ui = window.MUSEUM_UI;
    if (ui && typeof ui.renderDossier === 'function') ui.renderDossier(tag);
    measureSheets();
  } catch (err) {
    // A broken renderer must not break the tour; keep the console clean.
  }
  document.querySelectorAll('[data-select]').forEach((el) => {
    if (el.dataset.select === tag) el.setAttribute('aria-pressed', 'true');
    else if (el.hasAttribute('aria-pressed')) el.setAttribute('aria-pressed', 'false');
  });
  emit('museum:focus', { tag });
  // A panel picked by keyboard/button outside the squad hall: bring the hall into view.
  if (!fromScene && opts && opts.reveal && state.active !== SQUAD_HALL) jumpTo(SQUAD_HALL, false);
}

function stepPlayer(dir) {
  const tags = squadTags();
  if (!tags.length) return;
  const idx = Math.max(0, tags.indexOf(state.currentTag));
  const next = tags[(idx + dir + tags.length) % tags.length];
  selectPlayer(next);
}

function bindSquad() {
  document.addEventListener('museum:select', (e) => {
    const tag = e && e.detail && e.detail.tag;
    if (tag && tag !== state.currentTag) selectPlayer(tag, { fromScene: true });
    else if (tag) emit('museum:focus', { tag });
  });

  document.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (t.closest('[data-dossier-prev]')) { stepPlayer(-1); return; }
    if (t.closest('[data-dossier-next]')) { stepPlayer(1); return; }
    const pick = t.closest('[data-select]');
    if (pick && pick.dataset.select) selectPlayer(pick.dataset.select, { reveal: true });
  });

  // Swipe on the dossier: distance OR velocity, horizontal only; vertical stays native scroll.
  let start = null;
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    const box = e.target instanceof Element ? e.target.closest('[data-dossier]') : null;
    start = box ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  }, { passive: true });
  document.addEventListener('pointerup', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const ms = Math.max(1, performance.now() - start.t);
    start = null;
    if (Math.abs(dx) < Math.abs(dy) * 1.3) return;
    if (Math.abs(dx) >= 56 || (Math.abs(dx) >= 24 && Math.abs(dx) / ms > 0.11)) {
      const rtl = (document.dir || root.dir || 'rtl').toLowerCase() === 'rtl';
      // RTL: the next player comes from the left, so the finger moves right to reveal it.
      stepPlayer((dx > 0) === rtl ? 1 : -1);
    }
  }, { passive: true });
  document.addEventListener('pointercancel', () => { start = null; }, { passive: true });

  document.querySelectorAll('[data-dossier]').forEach((el) => {
    if (!el.hasAttribute('aria-live')) el.setAttribute('aria-live', 'polite');
  });
}

function onData() {
  buildSheets();
  collectHalls();
  measure();
  if (!state.currentTag) {
    const tags = squadTags();
    if (tags.length) state.currentTag = tags[0];
  }
  document.querySelectorAll('[data-dossier]').forEach((el) => {
    if (!el.hasAttribute('aria-live')) el.setAttribute('aria-live', 'polite');
  });
  emitProgress(state.smoothY, true);
}

/* ---------- boot ---------- */

function boot() {
  root.classList.add('dr-ready');
  if (reduced()) root.classList.add('dr-reduced');
  if (reduceMQ && reduceMQ.addEventListener) {
    reduceMQ.addEventListener('change', () => root.classList.toggle('dr-reduced', reduced()));
  }
  veil.build();
  buildRail();
  hint.build();
  collectHalls();
  state.smoothY = state.targetY = window.scrollY || 0;
  measure();
  emitProgress(state.smoothY, true);
  bindSquad();

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  window.addEventListener('load', () => { measure(); emitProgress(state.smoothY, true); });
  document.addEventListener('museum:data', onData);
  document.addEventListener('museum:loading', (e) => veil.progress(e && e.detail ? e.detail.p : 1));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { state.smoothY = state.targetY; emitProgress(state.smoothY, true); } });

  if ('ResizeObserver' in window) {
    let pending = 0;
    const ro = new ResizeObserver(() => {
      if (pending) return;
      pending = requestAnimationFrame(() => { pending = 0; measure(); });
    });
    ro.observe(document.body);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure).catch(() => {});
  if (window.MUSEUM) onData();

  window.MUSEUM_DIRECTOR = {
    jump: (i) => jumpTo(clamp(Number(i) || 0, 0, 4), true),
    select: (tag) => selectPlayer(tag, { reveal: true }),
    next: () => stepPlayer(1),
    prev: () => stepPlayer(-1),
  };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
else boot();
