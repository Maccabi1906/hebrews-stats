/*
 * Overview dashboard ("סקירה"): renders the whole home dashboard into #ix-dashboard. Classic script.
 * Scoped to what the landing screen (js/ix-landing.js) does not show: the intelligence layer ("תמונת מצב
 * מקצועית": strength, weakness, rising player, tactical trend) and the player ranking with a FLIP re-sort.
 * Data: window.IXHomeData.compute() (js/ix-home-data.js). All data text goes through HB.esc.
 * Events: listens for 'ix:view' {detail:{view}} from the shell (home shown: start motion, run the crest;
 * other view: pause the crest), visibilitychange.
 * Links: a player opens the full profile through #player=<gamertag> (js/player-panel.js).
 * 3D: js/ix-crest3d.js is imported only with WebGL, without reduced motion or Save-Data, once the hero is on screen.
 */
(function () {
  'use strict';

  const ROOT_ID = 'ix-dashboard';
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  const esc = (v) => window.HB.esc(v);
  const mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => !!(mqReduce && mqReduce.matches);
  const dec1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
  const playerHref = (tag) => `#player=${encodeURIComponent(tag)}`;

  let root = null;  /* #ix-dashboard */
  let I = null;     /* the dashboard model */

  /* Colours come from the design tokens, with fallbacks. */
  const css = (name, fallback) => (getComputedStyle(document.documentElement).getPropertyValue(name) || '').trim() || fallback;

  const monogram = (name) => {
    const parts = String(name).replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    const first = (w) => [...w][0];
    return (parts.length > 1 ? first(parts[0]) + first(parts[parts.length - 1]) : [...(parts[0] || '?')].slice(0, 2).join('')).toUpperCase();
  };
  const avatar = (url, name, cls) => (url
    ? `<img class="${cls}" src="${esc(url)}" width="64" height="64" alt="" loading="lazy" decoding="async" data-name="${esc(name)}">`
    : `<span class="${cls} is-mono" aria-hidden="true" lang="en">${esc(monogram(name))}</span>`);

  /** Tiny inline SVG sparkline. */
  function spark(values, label, cls = 'ix-kpi__spark') {
    const v = values.filter((x) => typeof x === 'number');
    if (v.length < 2) return '';
    const w = 100; const h = 28; const pad = 3;
    const lo = Math.min(...v); const hi = Math.max(...v); const span = hi - lo || 1;
    const pts = v.map((x, i) => [pad + (i / (v.length - 1)) * (w - pad * 2), h - pad - ((x - lo) / span) * (h - pad * 2)]);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    const area = `${d} L${pts[pts.length - 1][0].toFixed(1)} ${h} L${pts[0][0].toFixed(1)} ${h} Z`;
    return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}" dir="ltr">
      <path class="is-area" d="${area}"/><path d="${d}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>`;
  }
  const widget = (id) => $(`[data-widget="${id}"]`, root);
  const body = (id) => { const w = widget(id); return w && $('.ix-widget__body', w); };
  const tools = (id) => { const w = widget(id); return w && $('.ix-widget__tools', w); };
  function setMeta(id, text) {
    const w = widget(id);
    const m = w && $('.ix-widget__meta', w);
    if (m && text) m.textContent = text;
  }

  /* ---------------- skeleton: the hero and the empty widget cards ---------------- */
  const card = (id, title, code, slot = 'meta') => `<section class="ix-widget" data-widget="${id}" aria-labelledby="ixh-w-${id}">
      <div class="ix-widget__head">
        <div class="ix-widget__titles"><h3 class="ix-widget__title" id="ixh-w-${id}">${esc(title)}</h3><span class="ix-widget__code" lang="en">${esc(code)}</span></div>
        ${slot === 'tools' ? '<div class="ix-widget__tools"></div>' : '<span class="ix-widget__meta"></span>'}
      </div>
      <div class="ix-widget__body"></div>
    </section>`;
  /* Under the landing screen (js/ix-landing.js) only what it does not show (owner, 2026-12-14: no repeats).
     The club strip, team status, trend, coach insight, recent matches and day standout are on the landing,
     in "משחקים", "הסיכום היומי" and "מצטיינים". */
  function skeleton() {
    return `<div class="ixh__wrap wrap"><div class="ixh__grid">
      ${card('intel', 'תמונת מצב מקצועית', 'PERFORMANCE INTELLIGENCE')}
      ${card('players', 'ביצועי שחקנים', 'PLAYER PERFORMANCE', 'tools')}
    </div></div>`;
  }

  /* Signed number with a real minus sign; one decimal when it has one. */
  const signed = (v, decimals = null) => {
    const abs = Math.abs(v);
    const txt = decimals === null ? (abs % 1 ? abs.toFixed(1) : String(abs)) : abs.toFixed(decimals);
    return `${v > 0 ? '+' : v < 0 ? '−' : ''}${txt}`;
  };
  const TREND_STEP = ((window.HB && window.HB.RATING_LINES) || {}).trendStep || 0.4; /* a smaller change in our rating is shown as steady, as in the coach's memory */
  const dirCls = (v, goodWhenUp = true, flatBelow = 0) => (!v || Math.abs(v) < flatBelow ? 'is-flat' : (v > 0) === goodWhenUp ? 'is-up' : 'is-down');

  function delta(value, unit, goodWhenUp = true, flatBelow = 0) {
    if (value === null || value === undefined) return '';
    const flat = value === 0 || Math.abs(value) < flatBelow;
    const cls = flat ? 'is-flat' : (value > 0) === goodWhenUp ? 'is-up' : 'is-down';
    const arrow = value > 0 ? '▲' : value < 0 ? '▼' : '■';
    return `<span class="ix-kpi__delta ${cls}"><span class="ixh-arrow" aria-hidden="true">${arrow}</span>${esc(signed(value))} <span dir="rtl">${esc(unit)}</span></span>`;
  }

  /* ---------------- intelligence layer ("תמונת מצב מקצועית") ---------------- */
  const INTEL_META = {
    strength: { title: 'החוזקה המרכזית', code: 'KEY STRENGTH', cls: 'is-good', icon: '▲' },
    weakness: { title: 'החולשה המרכזית', code: 'KEY WEAKNESS', cls: 'is-warn', icon: '▼' },
    improving: { title: 'שחקן במגמת עלייה', code: 'RISING', cls: 'is-good', icon: '↗' },
    attention: { title: 'שחקן שצריך תשומת לב', code: 'NEEDS ATTENTION', cls: 'is-warn', icon: '!' },
    tactical: { title: 'המגמה הטקטית האחרונה', code: 'TACTICAL TREND', cls: 'is-info', icon: '≈' },
  };
  const fmtNum = (v) => (Math.abs(v) % 1 ? Number(v).toFixed(1) : String(v));
  /* Two bars side by side, scaled to the larger of the two. */
  function pairBars(a, b) {
    const max = Math.max(a.value, b.value, 0.0001);
    const bar = (x) => `<div class="ixi-bar ${x.cls}"><span class="ixi-bar__k">${esc(x.label)}</span>
        <span class="ixi-bar__track" aria-hidden="true"><span class="ixi-bar__fill" style="--v:${(x.value / max).toFixed(3)}"></span></span>
        <b class="ixi-bar__v" dir="ltr">${esc(fmtNum(x.value))}${esc(x.unit || '')}</b></div>`;
    return `<div class="ixi-bars">${bar(a)}${bar(b)}</div>`;
  }
  function intelTeamCard(it) {
    if (it.empty) return `<p class="ixi__empty">${esc(it.text)}</p>`;
    const ev = it.evidence;
    const strong = it.kind === 'strength';
    const evHtml = ev ? `<div class="ixi__ev"><p class="ixi__evk">${esc(ev.label)}${ev.perMatch ? ', בממוצע למשחק' : ', בממוצע'}: בניצחונות מול בהפסדים</p>
        ${pairBars({ label: 'בניצחונות', value: ev.wins, unit: ev.unit, cls: strong ? 'is-good' : 'is-mute' },
          { label: 'בהפסדים', value: ev.losses, unit: ev.unit, cls: strong ? 'is-mute' : 'is-bad' })}</div>` : '';
    return `<blockquote class="ixi__quote"><p>${esc(it.text)}</p></blockquote>
      ${evHtml}
      <p class="ixi__src">${esc(it.source)}${ev && it.memSource ? `<br>המספרים: ${esc(it.memSource)}` : ''}</p>
      <a class="ixi__link" href="${esc(it.href)}">לדברי המאמן <span aria-hidden="true">←</span></a>`;
  }
  function intelPlayerCard(it, kind) {
    if (it.empty) return `<p class="ixi__empty">${esc(it.text)}</p>`;
    const p = it.player;
    const cls = dirCls(p.delta, true, TREND_STEP);
    const lead = kind === 'improving'
      ? (p.why === 'rise' ? 'הדירוג שלנו עלה ב-5 המשחקים האחרונים שלו מול המשחקים שלפניהם, באותה עמדה.' : 'אין כרגע שחקן בעלייה ברורה (חצי נקודה ומעלה בדירוג שלנו). הכי קרוב:')
      : (p.why === 'drop' ? 'הדירוג שלנו ירד ב-5 המשחקים האחרונים שלו מול המשחקים שלפניהם, באותה עמדה.' : 'אין כרגע שחקן בירידה ברורה. הדירוג הנמוך ביותר ב-5 המשחקים האחרונים, מבין השחקנים עם מספיק משחקים:');
    return `<p class="ixi__lead">${esc(lead)}</p>
      <a class="ixi-who" href="${esc(it.href)}">${avatar(p.avatar, p.name, 'ix-avatar')}
        <span class="ixi-who__t"><bdi class="ixi-who__name">${esc(p.name)}</bdi><span class="ixi-who__role">${esc(p.pos)} · ${esc(p.games)} משחקים בעמדה</span></span>
        <span class="ixi-delta ${cls}" title="השינוי בדירוג שלנו: 5 המשחקים האחרונים מול אלה שלפניהם"><span class="ixh-arrow" aria-hidden="true">${p.delta > 0 ? '▲' : p.delta < 0 ? '▼' : '■'}</span><span dir="ltr">${esc(signed(p.delta, 1))}</span></span></a>
      <div class="ixi__ev">
        ${pairBars({ label: '5 אחרונים', value: p.recent, cls: cls === 'is-down' ? 'is-bad' : cls === 'is-up' ? 'is-good' : 'is-info' }, { label: `${p.earlierN} לפני כן`, value: p.earlier, cls: 'is-mute' })}
        <p class="ixi__evk">הדירוג שלנו (1-10) כ${esc(p.pos)}: ${esc(dec1(p.recent))} בממוצע ב-${esc(p.recentN)} המשחקים האחרונים, מול ${esc(dec1(p.earlier))} ב-${esc(p.earlierN)} שלפניהם.</p>
        ${spark(p.spark, `הדירוג שלנו של ${p.name} בכל משחק כ${p.pos}, מהישן לחדש`, 'ix-kpi__spark ixi__spark')}
      </div>
      ${p.lines && p.lines.length ? `<div class="ixi__mem"><p class="ixi__evk">מזיכרון המאמן (${esc(p.pos)}, 5 אחרונים מול לפני כן):</p><ul>${p.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>` : ''}
      ${p.small ? `<p class="ixi__small">מדגם קטן: רק ${esc(p.earlierN)} משחקים לפני החמישה האחרונים, אז זו התרשמות ולא מגמה מוכחת.</p>` : ''}
      <a class="ixi__link" href="${esc(it.href)}">לפרופיל המלא <span aria-hidden="true">←</span></a>`;
  }
  function intelTacticalCard(it) {
    if (it.empty) return `<p class="ixi__empty">${esc(it.text)}</p>`;
    const m = it.main;
    const pct = /באחוזים/.test(m.label) ? '%' : '';
    const label = m.label.replace(/\s*\([^)]*\)\s*$/, '');
    const cls = m.good ? 'is-up' : 'is-down';
    const row = (x) => {
      const c = x.good ? 'is-up' : 'is-down';
      return `<li class="ixi-tr ${c}"><span class="ixh-arrow" aria-hidden="true">${x.now > x.before ? '▲' : '▼'}</span><span class="ixi-tr__k">${esc(x.label.replace(/\s*\([^)]*\)\s*$/, ''))}</span>
        <span class="ixi-tr__v"><b dir="ltr">${esc(fmtNum(x.now))}</b> מול <span dir="ltr">${esc(fmtNum(x.before))}</span> · ${esc(x.verdict)}</span></li>`;
    };
    return `<div class="ixi-tmain ${cls}">
        <span class="ixi-delta ${cls}"><span class="ixh-arrow" aria-hidden="true">${m.now > m.before ? '▲' : '▼'}</span>${esc(m.verdict)}</span>
        <h5 class="ixi-tmain__k">${esc(label)}</h5>
      </div>
      <div class="ixi__ev">
        ${pairBars({ label: `${it.recentN} אחרונים`, value: m.now, unit: pct, cls: m.good ? 'is-good' : 'is-bad' }, { label: `${it.earlierN} לפני כן`, value: m.before, unit: pct, cls: 'is-mute' })}
        <p class="ixi__evk">בממוצע למשחק: ${esc(fmtNum(m.now))}${pct} ב-${esc(it.recentN)} משחקי הליגה והפלייאוף האחרונים, מול ${esc(fmtNum(m.before))}${pct} ב-${esc(it.earlierN)} שלפניהם. זה השינוי הגדול ביותר, ביחס, מבין הנתונים שזזו.</p>
      </div>
      ${it.more.length ? `<ul class="ixi-trs" aria-label="עוד נתונים שהשתנו, בממוצע למשחק: 10 האחרונים מול לפני כן">${it.more.map(row).join('')}</ul>` : ''}
      <p class="ixi__src">${esc(it.memSource)}</p>
      <a class="ixi__link" href="${esc(it.href)}">לדברי המאמן <span aria-hidden="true">←</span></a>`;
  }
  function renderIntel(X) {
    const b = body('intel');
    if (!b) return;
    if (!X) { b.innerHTML = '<p class="ixi__empty">לא הצלחנו לבנות את תמונת המצב.</p>'; return; }
    /* strength and weakness are on the landing (coach insights, with these numbers): only the player trend and the tactical trend here */
    const cards = X.items.filter((it) => it.kind !== 'strength' && it.kind !== 'weakness').map((it) => {
      const meta = INTEL_META[it.kind];
      const inner = it.kind === 'tactical' ? intelTacticalCard(it) : (it.kind === 'improving' || it.kind === 'attention') ? intelPlayerCard(it, it.kind) : intelTeamCard(it);
      return `<article class="ixi ${meta.cls}${it.empty ? ' is-empty' : ''}" data-intel="${esc(it.kind)}">
          <header class="ixi__head"><span class="ixi__icon" aria-hidden="true">${esc(meta.icon)}</span><h4 class="ixi__title">${esc(meta.title)}</h4><span class="ixi__code" lang="en">${esc(meta.code)}</span></header>
          ${inner}
        </article>`;
    }).join('');
    const behind = X.loaded && X.known !== null && X.known < X.stored ? ` זיכרון הקבוצה מכיר ${X.known} משחקים ושמורים ${X.stored}: הוא מתעדכן בסיכום הבא של המאמן.` : '';
    b.innerHTML = `<div class="ixi-grid">${cards}</div>
      <p class="ix-widget__foot ixi-foot">השחקנים: הדירוג שלנו בגרסה הנוכחית, רק באותה עמדה ורק לשחקנים ששיחקו ב-10 המשחקים האחרונים, עם 5 משחקים אחרונים ולפחות 3 לפניהם.${X.caution ? ` ${esc(X.caution)}` : ''}${esc(behind)}</p>`;
    setMeta('intel', X.loaded ? 'מהנתונים ומהמסקנות של המאמן' : 'זיכרון הקבוצה לא נטען');
  }

  /* ---------------- players ranking ---------------- */
  const SORTS = {
    rating: { label: 'דירוג', key: (p) => p.weighted, value: (p) => p.rating, text: (p) => dec1(p.rating), unit: 'הדירוג שלנו', max: () => 10 },
    goals: { label: 'שערים', key: (p) => p.goals, value: (p) => p.goals, text: (p) => String(p.goals), unit: 'שערים', max: (all) => Math.max(1, ...all.map((p) => p.goals)) },
    assists: { label: 'בישולים', key: (p) => p.assists, value: (p) => p.assists, text: (p) => String(p.assists), unit: 'בישולים', max: (all) => Math.max(1, ...all.map((p) => p.assists)) },
    form: { label: 'כושר', key: (p) => p.form ?? -1, value: (p) => p.form, text: (p) => (p.form === null ? '—' : dec1(p.form)), unit: '5 אחרונים', max: () => 10 },
  };
  let sortKey = 'rating';
  function fillRow(item, p, i, all) {
    const s = SORTS[sortKey];
    const v = s.value(p);
    $('.ix-rank__pos', item).textContent = String(i + 1);
    $('.ix-rank__value', item).innerHTML = `<span class="ix-num">${esc(s.text(p))}</span><small>${esc(s.unit)}</small>`;
    $('.ix-rank__fill', item).style.setProperty('--v', v === null ? '0' : Math.max(0, Math.min(1, v / s.max(all))).toFixed(3));
    const a = $('.ix-rank__row', item);
    a.setAttribute('aria-label', `${p.name}, מקום ${i + 1}: הדירוג שלנו ${dec1(p.rating)} ב-${p.games} משחקים, ${p.goals} שערים, ${p.assists} בישולים${p.form === null ? '' : `, כושר ${dec1(p.form)} ב-${p.formGames} האחרונים`}. לפרופיל המלא`);
  }
  function renderPlayers() {
    const b = body('players');
    const w = widget('players');
    tools('players').innerHTML = `<div class="ix-chips" role="group" aria-label="מיון השחקנים">${Object.entries(SORTS).map(([k, s]) => `<button type="button" class="ix-chip" data-sort="${k}">${esc(s.label)}</button>`).join('')}</div>`;
    const standoutTag = I.standout && !I.standout.none ? I.standout.tag : null;
    b.classList.add('is-flush');
    b.innerHTML = `<ol class="ix-rank">${I.players.map((p) => `<li class="ix-rank__item${p.tag === standoutTag ? ' is-standout' : ''}" data-tag="${esc(p.tag)}">
        <a class="ix-rank__row${p.tag === standoutTag ? ' is-standout' : ''}" href="${esc(playerHref(p.tag))}">
        <span class="ix-rank__pos"></span>
        ${avatar(p.avatar, p.name, 'ix-avatar')}
        <span class="ix-rank__who"><bdi class="ix-rank__name">${esc(p.name)}</bdi><span class="ix-rank__role">${esc(p.pos)} · ${esc(p.games)} משחקים${p.tag === standoutTag ? ' · <span class="ix-rank__badge">מצטיין היום</span>' : ''}</span></span>
        <span class="ix-rank__bar" aria-hidden="true"><span class="ix-rank__fill"></span></span>
        <span class="ix-rank__value"></span>
      </a></li>`).join('')}</ol>
      <p class="ix-widget__foot ix-rank__note">הדירוג שלנו (1-10): ממוצע השחקן במשחקי הליגה והפלייאוף. במיון לפי דירוג שחקן עם מעט משחקים נמשך לממוצע הקבוצה, כדי שלא יוביל במקרה. כושר: ממוצע הדירוג שלנו ב-5 המשחקים האחרונים שלו.</p>`;
    const list = $('.ix-rank', b);
    const itemOf = (tag) => $$('.ix-rank__item', list).find((r) => r.dataset.tag === tag);
    I.players.forEach((p, i) => fillRow(itemOf(p.tag), p, i, I.players));
    const sync = () => $$('.ix-chip[data-sort]', w).forEach((x) => { const on = x.dataset.sort === sortKey; x.setAttribute('aria-pressed', String(on)); x.classList.toggle('is-active', on); });
    sync();
    setMeta('players', `${I.players.length} שחקנים · ליגה ופלייאוף`);
    w.addEventListener('click', (e) => {
      const chip = e.target.closest('.ix-chip[data-sort]');
      if (!chip || chip.dataset.sort === sortKey) return;
      sortKey = chip.dataset.sort;
      sync();
      const s = SORTS[sortKey];
      const order = [...I.players].sort((a, c) => s.key(c) - s.key(a) || c.games - a.games);
      const first = Motion.measure(list);
      order.forEach((p, i) => {
        const item = itemOf(p.tag);
        if (!item) return;
        fillRow(item, p, i, I.players);
        list.appendChild(item);
      });
      Motion.flip(list, first);
    });
  }

  /* Images that fail leave a monogram, not a broken icon (CSP forbids inline onerror). */
  function watchImages() {
    const swap = (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.dataset.name) return;
      if (!root.contains(img)) return;
      const span = document.createElement('span');
      span.className = `${img.className} is-mono`;
      span.setAttribute('aria-hidden', 'true');
      span.lang = 'en';
      span.textContent = monogram(img.dataset.name);
      img.replaceWith(span);
    };
    document.addEventListener('error', swap, true);
  }

  /* ================= motion (demo3/motion.js, scoped to the dashboard) ================= */
  const Motion = (function () {
    const can = typeof Element !== 'undefined' && !!Element.prototype.animate;
    let EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
    let EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
    const readTokens = () => { EASE_OUT = css('--ix-ease-out', EASE_OUT); EASE_IN_OUT = css('--ix-ease-in-out', EASE_IN_OUT); };
    /* A real spring (0.5s, bounce 0.15) sampled into CSS linear(), for the FLIP re-order. */
    const SPRING = (function () {
      const fallback = { easing: EASE_IN_OUT, duration: 520 };
      try {
        if (!(window.CSS && CSS.supports && CSS.supports('animation-timing-function', 'linear(0, 1)'))) return fallback;
        const k = Math.pow((2 * Math.PI) / 0.5, 2); const zeta = 0.85; const w0 = Math.sqrt(k); const wd = w0 * Math.sqrt(1 - zeta * zeta);
        const x = (t) => 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + (zeta * w0 / wd) * Math.sin(wd * t));
        let end = 0.2;
        while (end < 2 && (Math.abs(1 - x(end)) > 0.002 || Math.abs(1 - x(end + 0.02)) > 0.002)) end += 0.02;
        const pts = [];
        for (let i = 0; i <= 40; i++) pts.push((i === 40 ? 1 : x((end * i) / 40)).toFixed(4));
        return { easing: `linear(${pts.join(', ')})`, duration: Math.round(end * 1000) };
      } catch (e) { return fallback; }
    })();

    /* Everything we start is tracked, so it can hold still while the tab is hidden or the view is away. */
    const live = new Set();
    let paused = false;
    function animate(el, frames, opts) {
      if (!can || !el) return null;
      try {
        const a = el.animate(frames, opts);
        live.add(a);
        const drop = () => live.delete(a);
        a.addEventListener('finish', drop);
        a.addEventListener('cancel', drop);
        if (paused) a.pause();
        return a;
      } catch (e) { return null; }
    }
    const timers = new Set();
    function later(fn, ms) {
      const t = { left: ms, start: 0, id: 0 };
      const arm = () => { t.start = performance.now(); t.id = setTimeout(() => { timers.delete(t); fn(); }, Math.max(0, t.left)); };
      t.pause = () => { clearTimeout(t.id); t.left -= performance.now() - t.start; };
      t.resume = arm;
      timers.add(t);
      if (!paused) arm();
      return t;
    }
    const wait = (ms) => new Promise((res) => { later(res, ms); });
    function setPaused(p) {
      if (p === paused) return;
      paused = p;
      if (root) root.classList.toggle('ixh-paused', p);
      live.forEach((a) => { try { if (p) a.pause(); else a.play(); } catch (e) { /* ignore */ } });
      timers.forEach((t) => { if (p) t.pause(); else t.resume(); });
    }
    /* Non-uniform stagger, tightening as the list grows. */
    const stagger = (i) => Math.round(300 * (1 - Math.pow(0.84, i)));

    function enterWidgets() {
      const r = reduced();
      $$('.ixh-hero, [data-widget]', root).forEach((w, i) => {
        const target = w.classList.contains('ixh-hero') ? w : ($('.ix-widget__body', w) || w);
        animate(target, r ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
          { duration: r ? 200 : 300 + Math.min(i, 6) * 25, delay: r ? 0 : stagger(i), easing: EASE_OUT, fill: 'backwards' });
      });
    }

    /* Count a number up to its data-value, keeping the text's own format; the exact text returns at rest. */
    const NUM_RE = /[-−]?\d[\d,]*(?:\.\d+)?/;
    function firstNumberNode(el) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
      let n;
      while ((n = walker.nextNode())) if (NUM_RE.test(n.nodeValue)) return n;
      return null;
    }
    function countUp(el, delay) {
      const target = parseFloat(el.getAttribute('data-value'));
      const node = firstNumberNode(el);
      if (!node || !isFinite(target)) return;
      const finalText = node.nodeValue;
      const m = finalText.match(NUM_RE);
      const dot = m[0].indexOf('.');
      const decimals = dot < 0 ? 0 : m[0].length - dot - 1;
      const before = finalText.slice(0, m.index);
      const after = finalText.slice(m.index + m[0].length);
      const fmt = (v) => (target < 0 ? '−' : '') + Math.abs(v).toFixed(decimals);
      node.nodeValue = before + fmt(0) + after;
      later(() => {
        let t0 = 0;
        const frame = (now) => {
          if (!node.isConnected) return;
          if (paused) { node.nodeValue = finalText; return; }
          if (!t0) t0 = now;
          const p = Math.min(1, (now - t0) / 900);
          const e = 1 - Math.pow(1 - p, 4);
          if (p < 1) { node.nodeValue = before + fmt(Math.abs(target) * e) + after; requestAnimationFrame(frame); } else node.nodeValue = finalText;
        };
        requestAnimationFrame(frame);
      }, delay);
    }
    function countUps() {
      if (reduced()) return;
      $$('.ix-kpi__value[data-value], .ixh-ring__val[data-value], .ixh-form__sum b[data-value], .ixh-hero__fact dd[data-value]', root).forEach((el, i) => countUp(el, stagger(i) + 120));
    }

    function drawSparks(scope, base = 0) {
      const r = reduced();
      $$('.ix-kpi__spark', scope || root).forEach((svg, i) => {
        const delay = base + stagger(i) + 160;
        $$('path', svg).forEach((p) => {
          if (r) { animate(p, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay, fill: 'backwards' }); return; }
          if (p.classList.contains('is-area')) {
            animate(p, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: delay + 450, easing: EASE_OUT, fill: 'backwards' });
            return;
          }
          let len = 0;
          try { len = p.getTotalLength(); } catch (e) { len = 0; }
          if (!len) return;
          const box = p.getBoundingClientRect();
          len = Math.ceil(Math.max(len, box.width + box.height) * 1.05);
          const dash = `${len} ${len}`;
          animate(p, [{ strokeDasharray: dash, strokeDashoffset: len }, { strokeDasharray: dash, strokeDashoffset: 0 }],
            { duration: 900, delay, easing: EASE_OUT, fill: 'backwards' });
        });
        $$('rect', svg).forEach((q, j) => {
          animate(q, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: delay + (r ? 0 : j * 40), easing: EASE_OUT, fill: 'backwards' });
        });
      });
    }
    function growBars() {
      const r = reduced();
      $$('.ix-rank__fill', root).forEach((bar, i) => {
        animate(bar, r ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: 'scaleX(0.04)', opacity: 0.4 }, { transform: 'none', opacity: 1 }],
          { duration: r ? 200 : 600, delay: r ? 0 : 200 + Math.min(i, 10) * 35, easing: EASE_OUT, fill: 'backwards' });
      });
    }

    /* The control center: the win-rate arc turns into place, the form squares land oldest to newest. */
    function enterControl() {
      const r = reduced();
      $$('.ixh-ring__arcg', root).forEach((g) => {
        animate(g, r ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'rotate(-50deg)' }, { opacity: 1, transform: 'none' }],
          { duration: r ? 200 : 800, delay: r ? 0 : 220, easing: EASE_OUT, fill: 'backwards' });
      });
      $$('.ixh-ring__prev', root).forEach((t) => animate(t, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: r ? 0 : 900, easing: EASE_OUT, fill: 'backwards' }));
      $$('.ixh-form__cell', root).forEach((c, j) => {
        animate(c, r ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(4px) scale(0.94)' }, { opacity: 1, transform: 'none' }],
          { duration: r ? 160 : 260, delay: r ? 0 : 260 + j * 45, easing: EASE_OUT, fill: 'backwards' });
      });
    }
    /* Bars grow from their start edge (transform only). */
    function growPairBars(scope, base = 0) {
      const r = reduced();
      $$('.ixi-bar__fill', scope).forEach((bar, i) => {
        animate(bar, r ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: 'scaleX(0.02)' }, { transform: `scaleX(${bar.style.getPropertyValue('--v') || 1})` }],
          { duration: r ? 200 : 700, delay: r ? 0 : base + 120 + Math.min(i, 10) * 50, easing: EASE_OUT, fill: 'backwards' });
      });
    }
    /* The intelligence cards: they arrive after the team memory loads, one after another. */
    function enterIntel() {
      const b = body('intel');
      if (!b || !can) return;
      const r = reduced();
      $$('.ixi', b).forEach((c, i) => {
        animate(c, r ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
          { duration: r ? 200 : 320, delay: r ? 0 : stagger(i), easing: EASE_OUT, fill: 'backwards' });
      });
      growPairBars(b, 0);
      drawSparks(b, 120);
    }

    /* The coach's conclusions appear in stages, behind a short "המאמן מנתח" indicator. */
    function makeTyping() {
      const t = document.createElement('div');
      t.className = 'ixm-typing';
      t.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = 'המאמן מנתח';
      const dots = document.createElement('span');
      dots.className = 'ixm-typing__dots';
      for (let i = 0; i < 3; i++) dots.appendChild(document.createElement('i'));
      t.append(label, dots);
      return t;
    }
    function stageInsight(startDelay) {
      const steps = $$('.ix-insight__step', root);
      if (!steps.length) return;
      const r = reduced();
      steps.forEach((s) => s.classList.add('ixm-pending'));
      const reveal = (step) => {
        step.classList.remove('ixm-pending');
        animate(step, r ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
          { duration: r ? 220 : 380, easing: EASE_OUT });
      };
      later(() => steps.forEach((s) => s.classList.remove('ixm-pending')), startDelay + 8000); /* nothing stays hidden */
      const typing = r ? null : makeTyping();
      let chain = wait(startDelay);
      steps.forEach((step, i) => {
        chain = chain.then(() => {
          if (!step.isConnected) return null;
          if (r) return wait(i ? 160 : 0).then(() => reveal(step));
          const parent = step.parentElement;
          parent.classList.add('ixm-anchor');
          typing.style.top = `${step.offsetTop + 10}px`;
          typing.style.insetInlineStart = '12px';
          if (typing.parentNode !== parent) parent.appendChild(typing);
          animate(typing, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: EASE_OUT });
          return wait(i === 0 ? 700 : 420).then(() => { reveal(step); return wait(260); });
        });
      });
      chain.then(() => {
        if (!typing || !typing.parentNode) return;
        const a = animate(typing, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: EASE_OUT, fill: 'forwards' });
        const done = () => typing.remove();
        if (a) a.addEventListener('finish', done); else done();
      }).catch(() => steps.forEach((s) => s.classList.remove('ixm-pending')));
    }

    function sweepStandout(delay) {
      const w = widget('standout');
      if (!w || reduced() || !w.classList.contains('is-standout')) return;
      later(() => {
        const band = document.createElement('span');
        band.className = 'ixm-sweep';
        band.setAttribute('aria-hidden', 'true');
        w.classList.add('ixm-sweep-host');
        w.appendChild(band);
        const a = animate(band, [
          { transform: 'translateX(100%)', opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.75 }, { transform: 'translateX(-100%)', opacity: 0 },
        ], { duration: 1400, easing: EASE_IN_OUT });
        const done = () => { band.remove(); w.classList.remove('ixm-sweep-host'); };
        if (a) { a.addEventListener('finish', done); a.addEventListener('cancel', done); } else done();
      }, delay);
    }

    /* FLIP: measure before the DOM moves, animate from there after. */
    function measure(list) {
      const first = new Map();
      $$('.ix-rank__item', list).forEach((row) => {
        first.set(row.dataset.tag, row.getBoundingClientRect());
        row.getAnimations().forEach((a) => { if (a.id === 'ixh-flip') a.cancel(); });
      });
      return first;
    }
    function flip(list, first) {
      if (!can) return;
      const r = reduced();
      $$('.ix-rank__item', list).forEach((row, i) => {
        const f = first.get(row.dataset.tag);
        if (!f) return;
        const l = row.getBoundingClientRect();
        const dx = f.left - l.left; const dy = f.top - l.top;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
        if (r) { animate(row, [{ opacity: 0.35 }, { opacity: 1 }], { duration: 220, easing: EASE_OUT }); return; }
        const a = animate(row, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
          { duration: SPRING.duration, easing: SPRING.easing, delay: Math.min(i, 8) * 12 });
        if (a) {
          a.id = 'ixh-flip';
          row.classList.add('is-moving');
          const settle = () => row.classList.remove('is-moving');
          a.addEventListener('finish', settle);
          a.addEventListener('cancel', settle);
        }
      });
    }

    let played = false;
    /* The entrance plays once, the first time the dashboard is actually on screen. */
    function play() {
      if (played || !can) return;
      played = true;
      readTokens();
      root.classList.add('ixh-motion');
      try {
        enterWidgets();
        countUps();
        drawSparks();
        enterControl();
        if (intelReady) enterIntel();
        growBars();
        const idx = $$('.ixh-hero, [data-widget]', root).indexOf(widget('insight'));
        stageInsight(stagger(Math.max(0, idx)) + 250);
        sweepStandout(1300);
      } catch (err) {
        $$('.ixm-pending', root).forEach((s) => s.classList.remove('ixm-pending'));
        if (window.console) console.warn('ix-home motion:', err);
      }
    }
    let intelReady = false;
    /* Intel content landed: animate it now if the entrance already played, else with the entrance. */
    function intelLoaded() {
      intelReady = true;
      if (played) enterIntel();
    }
    return { play, setPaused, measure, flip, intelLoaded };
  })();

  /* ================= 3D crest ================= */
  const Crest = (function () {
    let state = 'idle'; /* idle | loading | ready | off */
    let ctl = null;
    let onScreen = false;
    let viewActive = true;
    function allowed() {
      if (reduced()) return false;
      const conn = navigator.connection;
      if (conn && conn.saveData) return false;
      try {
        const c = document.createElement('canvas');
        return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
      } catch (e) { return false; }
    }
    const shouldRun = () => onScreen && viewActive && !document.hidden;
    function sync() {
      if (state === 'ready' && ctl) ctl.setActive(shouldRun());
      if (state === 'idle' && shouldRun()) load();
    }
    function load() {
      const host = document.querySelector('#ix-landing .ixh-crest') || $('.ixh-crest', root);
      if (!host) return;
      if (!allowed()) { state = 'off'; return; }
      state = 'loading';
      import('./ix-crest3d.js')
        .then((mod) => mod.mountCrest(host, { maxDpr: 1.5 }))
        .then((c) => {
          ctl = c;
          state = 'ready';
          host.classList.add('is-3d');
          sync();
        })
        .catch((err) => {
          state = 'off'; /* the static crest stays */
          host.classList.remove('is-3d');
          if (window.console) console.info('ix-home: 3D crest skipped', err && err.message ? err.message : err);
        });
    }
    function init() {
      const host = document.querySelector('#ix-landing .ixh-crest') || $('.ixh-crest', root);
      if (!host) return;
      if ('IntersectionObserver' in window) {
        new IntersectionObserver((entries) => {
          onScreen = entries.some((e) => e.isIntersecting);
          sync();
        }, { rootMargin: '80px' }).observe(host);
      } else { onScreen = true; sync(); }
    }
    function setView(active) { viewActive = active; sync(); }
    return { init, sync, setView };
  })();

  /* ================= wiring ================= */
  const isShown = () => !!root && root.getClientRects().length > 0 && root.offsetWidth > 0;
  function onShown() {
    Motion.play();
  }
  function init() {
    root = document.getElementById(ROOT_ID);
    if (!root || root.dataset.ixhReady) return;
    root.dataset.ixhReady = '1';
    root.classList.add('ixh');
    if (!window.HB || !window.IXHomeData) { root.textContent = 'אין נתונים להצגה.'; return; }
    I = window.IXHomeData.compute();
    if (!I || I.empty) { root.textContent = 'אין נתונים להצגה.'; return; }
    root.innerHTML = skeleton();
    watchImages();
    [renderPlayers].forEach((fn) => {
      try { fn(); } catch (err) { if (window.console) console.warn(`ix-home: ${fn.name} failed`, err); }
    });
    /* the 3D crest lives in the landing hero, which renders right after this script */
    requestAnimationFrame(() => Crest.init());
    /* The intelligence layer waits for the team and coach memory (data/*.json); without them it shows what it can. */
    const ib = body('intel');
    if (ib) ib.innerHTML = '<p class="ixi__empty">טוען את זיכרון הקבוצה…</p>';
    window.IXHomeData.loadMemory().then((mem) => {
      try { renderIntel(window.IXHomeData.intel(I, mem)); } catch (err) { if (window.console) console.warn('ix-home: renderIntel failed', err); }
      Motion.intelLoaded();
    });

    /* The shell switches views: home shown = measure and play; another view = hold the crest still. */
    window.addEventListener('ix:view', (e) => {
      const view = e.detail && e.detail.view;
      const home = view === 'home';
      Crest.setView(home);
      if (home) requestAnimationFrame(() => { if (isShown()) onShown(); });
    }, true);
    document.addEventListener('visibilitychange', () => {
      Motion.setPaused(document.hidden);
      Crest.sync();
    });
    Motion.setPaused(document.hidden);
    /* Shown on load (home is the default view)? Wait a frame so the shell can hide the other views first. */
    requestAnimationFrame(() => requestAnimationFrame(() => { if (isShown()) onShown(); }));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
