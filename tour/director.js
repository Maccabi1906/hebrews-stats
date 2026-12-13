// director.js: scroll director for the Hebrews data museum (tour/), "Hebrews Intelligence" chrome.
// Native scroll drives everything: no scroll-jacking, passive listeners, one rAF loop.
// Camera progress (museum:progress) is lerped; overlay state (.is-active, map rail) follows the real scroll.
// Works with or without scene.js / exhibits.js: every external hook is optional.

const HALL_NAMES = ['כניסה', 'יום המשחקים', 'הסגל', 'חדר הגביעים', 'חדר המאמן'];
const HALL_SHORT = ['כניסה', 'משחקים', 'סגל', 'גביע', 'מאמן']; // phone dock
const SQUAD_HALL = 2;
const VEIL_MIN_MS = 400;
const VEIL_MAX_MS = 4000;
const VEIL_IDLE_MS = 1200; // no museum:loading at all by then: assume no loader and lift the veil
const CARD_DELAYS = [0, 50, 90, 120, 150, 175, 200, 220]; // non-uniform stagger (ms)
const LERP_RATE = 8; // per second; time constant ~125ms
const HOLD = 0.78; // share of a hall's scroll the camera holds its exhibit (scene.js HOLD); the rest flies onward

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
  measureFrames();
  kick();
}

/* ---------- free area per hall (museum:frames) ---------- */

// For each hall: the largest rectangle of the screen that the overlay leaves free (header, card or sheet, next
// button, top bar, rail or dock), in NDC. scene.js frames the hall's exhibit inside it, so it fills the space
// between the header and the card instead of floating small behind them.
const framesPx = [];
function measureFrames() {
  const vw = window.innerWidth || 1;
  const vh = state.vh;
  const pad = vw < 721 ? 8 : 16;
  const bar = document.querySelector('.topbar');
  const out = [];
  state.halls.forEach((hall, i) => {
    const stage = hall.querySelector('.hall__stage');
    if (!stage) { out.push(null); return; }
    const sr = stage.getBoundingClientRect();
    const rel = (r) => ({ l: r.left - sr.left, r: r.right - sr.left, t: r.top - sr.top, b: r.bottom - sr.top });
    let rect = { l: pad, r: vw - pad, t: (bar ? bar.getBoundingClientRect().bottom : 56) + pad, b: vh - pad };
    const obs = [];
    if (rail.el) {
      const rr = rail.el.getBoundingClientRect();
      if (vw < 721) rect.b = Math.min(rect.b, rr.top - pad);
      else obs.push({ l: rr.left, r: rr.right, t: rr.top, b: rr.bottom });
    }
    stage.querySelectorAll(':scope > .hall__head, :scope > .hall__panel, :scope > .hall__next, :scope > .exit').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const o = rel(r);
      if (el.classList.contains('is-sheet')) { // phone sheet: only its visible head counts
        const peek = parseFloat(getComputedStyle(el).getPropertyValue('--peek')) || 150;
        o.t = el.classList.contains('is-open') ? o.b - peek : o.t;
      }
      if (el.classList.contains('hall__panel')) stage.style.setProperty('--sheet-top', `${Math.round(o.t)}px`);
      obs.push(o);
    });
    obs.sort((a, b) => (b.r - b.l) * (b.b - b.t) - (a.r - a.l) * (a.b - a.t));
    obs.forEach((o0) => {
      const o = { l: o0.l - pad, r: o0.r + pad, t: o0.t - pad, b: o0.b + pad };
      if (o.r <= rect.l || o.l >= rect.r || o.b <= rect.t || o.t >= rect.b) return;
      const cands = [
        { ...rect, t: Math.max(rect.t, o.b) }, { ...rect, b: Math.min(rect.b, o.t) },
        { ...rect, l: Math.max(rect.l, o.r) }, { ...rect, r: Math.min(rect.r, o.l) },
      ].filter((c) => c.r - c.l > 60 && c.b - c.t > 60);
      if (!cands.length) return;
      // prefer the cut that keeps the most area, weighted toward a usable shape (not a thin strip)
      // and toward the middle of the screen, where the eye goes first
      const score = (c) => (c.r - c.l) * (c.b - c.t) * Math.min(1, (c.b - c.t) / (0.2 * (c.r - c.l) + 1)) *
        (1 - 0.5 * Math.abs((c.l + c.r) / vw - 1));
      rect = cands.reduce((a, b) => (score(b) > score(a) ? b : a));
    });
    framesPx[i] = rect;
    out.push({ l: (rect.l / vw) * 2 - 1, r: (rect.r / vw) * 2 - 1, t: 1 - (rect.t / vh) * 2, b: 1 - (rect.b / vh) * 2 });
  });
  const key = JSON.stringify(out.map((f) => f && [f.l, f.r, f.t, f.b].map((v) => v.toFixed(3))));
  if (key === state.framesKey) return;
  state.framesKey = key;
  emit('museum:frames', { frames: out });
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

// Hall 1: the match whose pillar the camera is passing lights up in the list and the chart.
let currentMatch = -2;
function markMatch(d) {
  let idx = -1;
  if (d.hall === 1) {
    const n = document.querySelectorAll('#hall-1 .match').length;
    if (n) idx = Math.min(n - 1, Math.floor(clamp(d.local / HOLD, 0, 0.999) * n));
  }
  if (idx === currentMatch) return;
  currentMatch = idx;
  document.querySelectorAll('#hall-1 [data-index]').forEach((el) => el.classList.toggle('is-current', Number(el.dataset.index) === idx));
}

function emitProgress(y, force, jump) {
  const d = progressAt(y);
  if (jump) d.jump = true;
  markMatch(d);
  const key = `${d.p.toFixed(4)}|${d.hall}|${d.local.toFixed(4)}`;
  if (!force && !jump && key === state.lastEmit) return;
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
  const prev = state.active;
  state.active = i;
  if (prev >= 0 && prev !== i) gate.play(i);
  state.halls.forEach((h, k) => h.classList.toggle('is-active', k === i));
  rail.buttons.forEach((b, k) => {
    if (k === i) b.setAttribute('aria-current', 'location');
    else b.removeAttribute('aria-current');
  });
  if (rail.label) rail.label.textContent = hallName(i);
  root.dataset.hall = String(i);
  document.querySelectorAll('[data-hall-index]').forEach((el) => { el.textContent = `${String(i).padStart(2, '0')}/04`; });
  document.querySelectorAll('[data-hall-name]').forEach((el) => { el.textContent = `אולם נוכחי: ${hallName(i)}`; });
  closeSheets(); // a new hall starts with its sheet closed, so the exhibit is in view
  setClear(false);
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

// Navigation is instant: the page jumps, the overlay switches at once, and the camera makes one direct flight
// to the hall (scene.js, < 900 ms) instead of scrolling through the halls in between.
function jumpTo(i, focusHall) {
  const hall = state.halls[i];
  const top = hall ? state.tops[i] : (state.maxScroll * i) / 4;
  const y = clamp(i === 0 ? 0 : Math.ceil(top), 0, state.maxScroll);
  window.scrollTo({ top: y, behavior: 'auto' });
  state.targetY = state.smoothY = window.scrollY || y;
  updateOverlay(state.targetY);
  emitProgress(state.smoothY, true, true);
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
    b.innerHTML = '<span class="dr-map__dot" aria-hidden="true"></span>' +
      `<span class="dr-map__idx" aria-hidden="true">${String(i).padStart(2, '0')}</span>` +
      '<span class="dr-map__name"></span><span class="dr-map__short" aria-hidden="true"></span>';
    b.querySelector('.dr-map__name').textContent = name;
    b.querySelector('.dr-map__short').textContent = HALL_SHORT[i] || name;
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

/* ---------- hall gate: a scan line and an "entering hall N" readout when the active hall changes ---------- */

const gate = {
  el: null, read: null, timer: 0,
  build() {
    if (this.el) return;
    const el = document.createElement('div');
    el.className = 'dr-gate';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<span class="dr-gate__scan"></span><span class="dr-gate__read"><span class="dr-gate__k">נכנסים לאולם</span>' +
      '<span class="dr-gate__idx mono" dir="ltr"></span><span class="dr-gate__name"></span></span>';
    document.body.appendChild(el);
    this.el = el;
    this.read = el.querySelector('.dr-gate__read');
  },
  play(i) {
    if (!this.el || !root.classList.contains('dr-loaded')) return;
    const f = framesPx[i];
    const vw = window.innerWidth || 1;
    this.read.style.setProperty('--gx', `${Math.round(f ? (f.l + f.r) / 2 : vw / 2)}px`);
    this.read.style.setProperty('--gy', `${Math.round(f ? f.t + Math.min(56, (f.b - f.t) * 0.18) : state.vh * 0.3)}px`);
    this.el.querySelector('.dr-gate__idx').textContent = `${String(i).padStart(2, '0')}/04`;
    this.el.querySelector('.dr-gate__name').textContent = hallName(i);
    this.el.classList.remove('is-on');
    void this.el.offsetWidth; // restart the one-shot animation (a hall change, a few times per visit)
    this.el.classList.add('is-on');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.el.classList.remove('is-on'), 1200);
  },
};

function bindNext() {
  document.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target.closest('[data-next]') : null;
    if (!t) return;
    e.preventDefault();
    jumpTo(clamp(Number(t.dataset.next) || 0, 0, 4), true);
  });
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
      '<img class="dr-veil__crest" src="../assets/crest.webp" width="56" height="56" alt="">' +
      '<span class="dr-veil__title" lang="en">HEBREWS <span>/</span> INTELLIGENCE</span>' +
      '<span class="dr-veil__text">טוענים את מוזיאון הנתונים</span>' +
      '<span class="dr-veil__meter" aria-hidden="true"><span class="dr-veil__bar"><span class="dr-veil__fill"></span></span>' +
      '<span class="dr-veil__pct" dir="ltr">0%</span></span>' +
      '<span class="dr-veil__steps" aria-hidden="true"><span class="is-on">נתונים</span><span>מוצגים</span><span>אולמות</span></span>' +
      '</div>';
    document.body.appendChild(el);
    this.el = el;
    this.bar = el.querySelector('.dr-veil__fill');
    this.pct = el.querySelector('.dr-veil__pct');
    this.shownAt = performance.now();
    setTimeout(() => this.hide(), VEIL_MAX_MS);
    setTimeout(() => { if (!this.seen) this.hide(); }, VEIL_IDLE_MS);
    if (root.classList.contains('no-webgl')) this.hide();
  },
  progress(p) {
    this.seen = true;
    const v = clamp(Number(p) || 0, 0, 1);
    if (this.bar) this.bar.style.transform = `scaleX(${v})`;
    if (this.pct) this.pct.textContent = `${Math.round(v * 100)}%`;
    if (this.el) this.el.querySelectorAll('.dr-veil__steps span').forEach((sp, k) => sp.classList.toggle('is-on', k === 0 || v >= k * 0.5));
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
      state.framesKey = '';
      measureFrames(); // the scene is listening by now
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
const PEEK_SEL = '[data-peek], .roster'; // exhibits.js marks the end of what a closed sheet shows
const sheets = [];

function sheetPeek(panel) {
  // the sheet shows everything down to its last "head" element
  const top = panel.getBoundingClientRect().top - panel.scrollTop;
  let bottom = 0;
  panel.querySelectorAll(PEEK_SEL).forEach((el) => {
    const b = el.getBoundingClientRect().bottom - top;
    if (b > bottom && b < 360) bottom = b;
  });
  return Math.round(bottom ? bottom + 12 : 150);
}

function setSheet(panel, open, focusInside) {
  if (open) setClear(false);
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
    btn.innerHTML = '<span class="sheet-toggle__grip" aria-hidden="true"></span>' +
      '<span class="sheet-toggle__row"><span class="sheet-toggle__text">עוד פרטים</span><span class="sheet-toggle__chev" aria-hidden="true"></span></span>';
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
  requestAnimationFrame(() => { measureSheets(); measureFrames(); });
}

// Phone "clear view": a tap on a hologram folds the hall's text away (the header keeps its title, the sheet
// shows only its grip), so the picked image is not under the text. Opening the sheet, a tap on the empty
// 3D view or a new hall brings the text back.
function setClear(on) {
  on = !!on && !!(phoneMQ && phoneMQ.matches);
  if (root.classList.contains('dr-clear') === on) return;
  root.classList.toggle('dr-clear', on);
  requestAnimationFrame(() => { measureFrames(); setTimeout(measureFrames, 460); });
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
    measureFrames();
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
    const fromScene = !(e.detail && e.detail.source === 'overlay');
    if (fromScene) { closeSheets(); setClear(true); }
    if (tag && tag !== state.currentTag) selectPlayer(tag, { fromScene: true });
    else if (tag) emit('museum:focus', { tag });
  });

  // a tap on the empty 3D view (not on a hologram) brings the text back
  document.addEventListener('museum:empty-tap', () => setClear(false));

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
  gate.build();
  bindNext();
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
