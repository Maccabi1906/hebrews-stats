/*
 * Overview dashboard ("סקירה"): renders the whole home dashboard into #ix-dashboard. Classic script.
 * Ported from demo3 (widgets.js + motion.js), scoped to the dashboard: hero with the club, the 3D crest and the team's
 * state at once (win rate ring, our team rating, last-10 form, four small cards), the intelligence layer ("תמונת מצב
 * מקצועית": strength, weakness, rising player, tactical trend), trend chart (10 / 20 / all), live match feed with a detail drawer, coach insight in stages,
 * player ranking with a FLIP re-sort, anomalies and today's standout.
 * Data: window.IXHomeData.compute() (js/ix-home-data.js). All data text goes through HB.esc.
 * Events: listens for 'ix:view' {detail:{view}} from the shell (home shown: start motion, measure the chart, run the crest;
 * other view: pause the crest), resize, visibilitychange.
 * Links: a player opens the full profile through #player=<gamertag> (js/player-panel.js); the drawer links to #match-<id>.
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
  const cut = (text, max) => {
    const t = String(text || '');
    if (t.length <= max) return t;
    const sp = t.lastIndexOf(' ', max);
    return `${t.slice(0, sp > 0 ? sp : max)}…`;
  };
  const playerHref = (tag) => `#player=${encodeURIComponent(tag)}`;
  const RESULT_CLASS = { W: 'is-win', D: 'is-draw', L: 'is-loss' };
  const RESULT_SHORT = { W: 'נ', D: 'ת', L: 'ה' };
  const RES_CLS = { W: 'is-w', D: 'is-d', L: 'is-l' };

  let root = null;  /* #ix-dashboard */
  let I = null;     /* the dashboard model */

  /* Chart colours come from the design tokens, with fallbacks. */
  const css = (name, fallback) => (getComputedStyle(document.documentElement).getPropertyValue(name) || '').trim() || fallback;
  const C = () => ({
    cyan: css('--ix-cyan', '#22d3ee'), cyanGlow: css('--ix-cyan-glow', 'rgba(34,211,238,0.35)'), cyanDim: css('--ix-cyan-dim', 'rgba(34,211,238,0.14)'),
    lime: css('--ix-lime', '#a3e635'), limeGlow: css('--ix-lime-glow', 'rgba(163,230,53,0.32)'),
    neutral: css('--ix-neutral', '#94a3b8'), text: css('--ix-text', '#e6ebf1'), text2: css('--ix-text-2', '#a3adba'), text3: css('--ix-text-3', '#808b99'),
    grid: css('--ix-grid-line', 'rgba(148,163,184,0.08)'), line: css('--ix-line-2', 'rgba(148,163,184,0.18)'),
    surface: css('--ix-surface-2', '#14181e'), mono: css('--ix-mono', 'monospace'), font: css('--ix-font', 'sans-serif'),
  });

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
     in "משחקים", "הסיכום היומי" and "מצטיינים"; their render functions stay for reference. */
  function skeleton() {
    return `<div class="ixh__wrap wrap"><div class="ixh__grid">
      ${card('intel', 'תמונת מצב מקצועית', 'PERFORMANCE INTELLIGENCE')}
      ${card('players', 'ביצועי שחקנים', 'PLAYER PERFORMANCE', 'tools')}
      ${card('alerts', 'חריגים', 'ANOMALIES')}
    </div></div>`;
  }

  /* ---------------- hero: the club, and the team's state at once (control center) ---------------- */
  /* Signed number with a real minus sign; one decimal when it has one. */
  const signed = (v, decimals = null) => {
    const abs = Math.abs(v);
    const txt = decimals === null ? (abs % 1 ? abs.toFixed(1) : String(abs)) : abs.toFixed(decimals);
    return `${v > 0 ? '+' : v < 0 ? '−' : ''}${txt}`;
  };
  const TREND_STEP = 0.5; /* a change in our rating under half a point is shown as steady, as in the coach's memory */
  const dirCls = (v, goodWhenUp = true, flatBelow = 0) => (!v || Math.abs(v) < flatBelow ? 'is-flat' : (v > 0) === goodWhenUp ? 'is-up' : 'is-down');
  const ARROW = { 'is-up': '▲', 'is-down': '▼', 'is-flat': '■' };

  function delta(value, unit, goodWhenUp = true, flatBelow = 0) {
    if (value === null || value === undefined) return '';
    const flat = value === 0 || Math.abs(value) < flatBelow;
    const cls = flat ? 'is-flat' : (value > 0) === goodWhenUp ? 'is-up' : 'is-down';
    const arrow = value > 0 ? '▲' : value < 0 ? '▼' : '■';
    return `<span class="ix-kpi__delta ${cls}"><span class="ixh-arrow" aria-hidden="true">${arrow}</span>${esc(signed(value))} <span dir="rtl">${esc(unit)}</span></span>`;
  }
  const tile = (code, label, valueHtml, deltaHtml, sub, sparkHtml, mod = '') => `<article class="ix-kpi${mod ? ` ${mod}` : ''}" data-kpi="${esc(code)}">
      <p class="ix-kpi__label"><span>${esc(label)}</span><span class="ix-kpi__code" lang="en">${esc(code)}</span></p>
      ${valueHtml}${deltaHtml}
      <p class="ix-kpi__sub">${sub}</p>
      ${sparkHtml}
    </article>`;
  const kpiValue = (value, text, unit = '', decimals = 0) => (value === null || value === undefined
    ? '<p class="ix-kpi__value">—</p>'
    : `<p class="ix-kpi__value" data-value="${esc(value)}"${decimals ? ` data-decimals="${decimals}"` : ''}>${esc(text)}${unit ? `<span class="ix-kpi__unit">${esc(unit)}</span>` : ''}</p>`);

  /* Donut meter for a share (0-100), with a tick where the previous period stood. */
  function ring(value, prev, label) {
    const r = 40; const c = 2 * Math.PI * r; const v = Math.max(0, Math.min(100, value || 0)) / 100;
    const tick = prev === null || prev === undefined ? '' : (() => {
      const a = (Math.max(0, Math.min(100, prev)) / 100) * 2 * Math.PI - Math.PI / 2;
      const p = (rr) => `${(50 + rr * Math.cos(a)).toFixed(2)} ${(50 + rr * Math.sin(a)).toFixed(2)}`;
      return `<path class="ixh-ring__prev" d="M${p(33)} L${p(47)}"/>`;
    })();
    return `<svg class="ixh-ring__svg" viewBox="0 0 100 100" role="img" aria-label="${esc(label)}" dir="ltr">
      <circle class="ixh-ring__track" cx="50" cy="50" r="${r}"/>
      <g class="ixh-ring__arcg"><circle class="ixh-ring__arc" cx="50" cy="50" r="${r}" stroke-dasharray="${(c * v).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 50 50)"/></g>
      ${tick}
    </svg>`;
  }

  function renderHero() {
    const h = $('.ixh-hero', root);
    const ea = I.kpi.ea;
    const change = ea.change === null || ea.change === undefined ? ''
      : `<small class="${ea.change > 0 ? 'is-up' : ea.change < 0 ? 'is-down' : ''}"><span dir="ltr">${ea.change > 0 ? '+' : ea.change < 0 ? '−' : ''}${esc(Math.abs(ea.change))}</span> נקודות מאז ${esc(ea.since)}</small>`;
    h.innerHTML = `<div class="ixh-hero__top"><div class="ixh-hero__text">
        <p class="ixh-hero__eyebrow"><b lang="en">HEBREWS</b><span>מועדון פרו קלאבס ${esc(I.club.clubId)}</span><span class="ixh-hero__live" lang="he">מחובר ומתעדכן</span></p>
        <h2 class="ixh-hero__name" id="ixh-club" lang="en">${esc(I.club.name)}</h2>
        <p class="ixh-hero__meta">${I.club.stadium ? `<span><bdi>${esc(I.club.stadium)}</bdi></span>` : ''}<span>מועדון <bdi>#${esc(I.club.clubId)}</bdi></span><span>PS5 / Xbox Series</span></p>
        ${Number.isFinite(I.club.games) ? `<p class="ixh-hero__record">בקריירה במועדון (נתוני EA): <b>${esc(window.HB.fmt(I.club.wins))}</b> ניצחונות · <b>${esc(window.HB.fmt(I.club.ties))}</b> תיקו · <b>${esc(window.HB.fmt(I.club.losses))}</b> הפסדים · <b>${esc(window.HB.fmt(I.club.games))}</b> משחקים</p>` : ''}
        <dl class="ixh-hero__facts">
          <div class="ixh-hero__fact"><dt>ליגה נוכחית</dt><dd><span class="ixh-hero__heb">${esc(I.club.division)}</span></dd></div>
          <div class="ixh-hero__fact"><dt>דירוג כישורים של EA</dt><dd data-value="${esc(I.club.skillRating)}">${esc(I.club.skillRating)}</dd>${change}</div>
          <div class="ixh-hero__fact"><dt>משחקי ליגה ופלייאוף שמורים</dt><dd data-value="${esc(I.counts.competitive)}">${esc(I.counts.competitive)}</dd><small>ועוד ${esc(I.counts.friendly)} ידידות, לא בדירוג</small></div>
          ${I.fetchedTs ? `<div class="ixh-hero__fact"><dt>עדכון אחרון מ-EA</dt><dd><span class="ixh-hero__heb" data-sync title="${esc(I.fetchedText || '')}">${esc(window.HB.timeAgo(I.fetchedTs))}</span></dd><small>מתעדכן כל 10 דקות</small></div>` : ''}
        </dl>
      </div>
      <div class="ixh-crest"><img class="ixh-crest__img" src="assets/crest.webp" width="256" height="256" alt="הסמל של ${esc(I.club.name)}" decoding="async"></div></div>
      ${controlCenter()}`;
    const sync = $('[data-sync]', h);
    if (sync) setInterval(() => { if (!document.hidden) sync.textContent = window.HB.timeAgo(I.fetchedTs); }, 60000);
    h.addEventListener('click', (e) => {
      const cell = e.target.closest('.ixh-form__cell[data-match-id]');
      if (cell) openMatch(cell.dataset.matchId, cell);
    });
  }

  /* The team's state: three primary readings (win rate, our rating, form) and four small cards. */
  function controlCenter() {
    const k = I.kpi; const n = k.period.n; const pn = k.period.prevN;
    if (!n) return '';
    const pp = 'נק׳ אחוז';
    const vs = (text) => (pn ? ` · לפני כן: ${esc(text)}` : '');
    const last10 = I.matches.filter((m) => m.competitive).slice(0, n).reverse(); /* oldest to newest */

    const win = `<article class="ixh-pm is-ring" data-kpi="WIN RATE">
        <p class="ix-kpi__label"><span>אחוז ניצחונות</span><span class="ix-kpi__code" lang="en">WIN RATE</span></p>
        <div class="ixh-pm__row">
          <div class="ixh-ring">${ring(k.winRate.value, pn ? k.winRate.prev : null, `אחוז ניצחונות: ${k.winRate.value}% ב-${n} המשחקים האחרונים${pn ? `, ${k.winRate.prev}% ב-${pn} שלפניהם` : ''}`)}
            <p class="ixh-ring__val" data-value="${esc(k.winRate.value)}">${esc(k.winRate.value)}<span class="ix-kpi__unit">%</span></p></div>
          <div class="ixh-pm__side">
            ${pn ? delta(k.winRate.delta, pp) : ''}
            <p class="ix-kpi__sub">${esc(k.record.w)} ניצחונות ב-${esc(n)} משחקי הליגה והפלייאוף האחרונים${vs(`${k.winRate.prev}% ב-${pn} הקודמים`)}</p>
            ${pn ? `<p class="ixh-pm__legend"><span class="ixh-pm__tick" aria-hidden="true"></span>הקו הקצר בטבעת: ${esc(k.winRate.prev)}% ב-${esc(pn)} המשחקים שלפניהם</p>` : ''}
          </div>
        </div>
      </article>`;

    const rt = k.rating;
    const rating = `<article class="ixh-pm is-rating" data-kpi="TEAM RATING">
        <p class="ix-kpi__label"><span>הדירוג שלנו לקבוצה</span><span class="ix-kpi__code" lang="en">TEAM RATING</span></p>
        <div class="ixh-pm__row">
          <div class="ixh-pm__main">
            ${rt.value === null ? '<p class="ix-kpi__value">—</p>' : `<p class="ix-kpi__value ixh-pm__big" data-value="${esc(rt.value)}">${esc(dec1(rt.value))}<span class="ix-kpi__unit">/10</span></p>`}
            ${pn ? delta(rt.delta, 'בדירוג', true, TREND_STEP) : ''}
          </div>
          ${spark(rt.spark, `הדירוג שלנו לקבוצה (ממוצע השחקנים) בכל אחד מ-${n} המשחקים האחרונים`, 'ix-kpi__spark ixh-pm__spark')}
        </div>
        <p class="ix-kpi__sub">ממוצע השחקנים שלנו ב-${esc(n)} משחקי הליגה והפלייאוף האחרונים, מ-1 עד 10${vs(`${rt.prev === null ? '—' : dec1(rt.prev)} ב-${pn} הקודמים`)}. שתי התקופות מחושבות באותה גרסת דירוג.</p>
      </article>`;

    const cells = last10.map((m) => `<li><button type="button" class="ixh-form__cell ${RES_CLS[m.result]}" data-match-id="${esc(m.id)}" aria-haspopup="dialog"
        aria-label="${esc(`${m.resultLabel} ${m.gf}–${m.ga} מול ${m.opponent}, ${m.date}. פתיחת פרטי המשחק`)}" title="${esc(`${m.resultLabel} ${m.gf}–${m.ga} מול ${m.opponent} · ${m.date}`)}">${RESULT_SHORT[m.result]}</button></li>`).join('');
    const form = `<article class="ixh-pm is-form" data-kpi="FORM">
        <p class="ix-kpi__label"><span>כושר: ${esc(n)} המשחקים האחרונים</span><span class="ix-kpi__code" lang="en">LAST ${esc(n)}</span></p>
        <div class="ixh-form">
          <ol class="ixh-form__cells" dir="ltr" aria-label="תוצאות ${esc(n)} משחקי הליגה והפלייאוף האחרונים, מהישן לחדש">${cells}</ol>
          <p class="ixh-form__axis" dir="ltr" aria-hidden="true"><span>ישן</span><span>חדש</span></p>
        </div>
        <p class="ixh-form__sum"><span class="is-w"><b data-value="${esc(k.record.w)}">${esc(k.record.w)}</b> ניצחונות</span><span class="is-d"><b>${esc(k.record.d)}</b> תיקו</span><span class="is-l"><b>${esc(k.record.l)}</b> הפסדים</span>${pn ? delta(k.record.w - k.record.prev.w, 'ניצחונות') : ''}</p>
        <p class="ix-kpi__sub">לחיצה על משחק פותחת אותו${vs(`${k.record.prev.w} ניצחונות, ${k.record.prev.d} תיקו, ${k.record.prev.l} הפסדים ב-${pn} הקודמים`)}</p>
      </article>`;

    const mo = k.momentum;
    const moText = { up: 'בעלייה', down: 'בירידה', flat: 'יציב' };
    const moCls = { up: 'is-up', down: 'is-down', flat: 'is-flat' };
    const small = [
      tile('GOALS / MATCH', 'שערים למשחק', kpiValue(k.goals.value, k.goals.value === null ? '' : dec1(k.goals.value), '', 1),
        pn ? delta(k.goals.delta, 'שערים') : '',
        `${esc(k.goals.gf)} שערים שכבשנו ב-${n} המשחקים${vs(`${k.goals.prev === null ? '—' : dec1(k.goals.prev)} למשחק`)}`,
        spark(k.goals.spark, `שערים שכבשנו בכל אחד מ-${n} המשחקים האחרונים`), 'is-lime is-small'),
      tile('CONCEDED / MATCH', 'ספיגות למשחק', kpiValue(k.conceded.value, k.conceded.value === null ? '' : dec1(k.conceded.value), '', 1),
        pn ? delta(k.conceded.delta, 'שערים', false) : '',
        `${esc(k.conceded.ga)} שערים שספגנו ב-${n} המשחקים${vs(`${k.conceded.prev === null ? '—' : dec1(k.conceded.prev)} למשחק`)}`,
        spark(k.conceded.spark, `שערים שספגנו בכל אחד מ-${n} המשחקים האחרונים`), 'is-neutral is-small'),
      tile('CONVERSION', 'ניצול מצבים', kpiValue(k.conversion.value, k.conversion.value, '%'),
        pn ? delta(k.conversion.delta, pp) : '',
        `${esc(k.conversion.goals)} שערים מתוך ${esc(k.conversion.shots)} בעיטות${vs(`${k.conversion.prev}%`)}`,
        spark(k.conversion.spark, `ניצול מצבים באחוזים בכל אחד מ-${n} המשחקים האחרונים`), 'is-small'),
      tile('TREND', 'מגמת ביצוע',
        mo.dir ? `<p class="ix-kpi__value ixh-trend-word ${moCls[mo.dir]}"><span class="ixh-arrow" aria-hidden="true">${ARROW[moCls[mo.dir]]}</span>${esc(moText[mo.dir])}</p>` : '<p class="ix-kpi__value">—</p>',
        mo.dir ? delta(mo.delta, 'בדירוג', true, TREND_STEP) : '',
        mo.dir ? `הדירוג שלנו ${esc(dec1(mo.recent))} ב-5 האחרונים, מול ${esc(dec1(mo.earlier))} ב-5 שלפניהם (${esc(mo.recentW)} מול ${esc(mo.earlierW)} ניצחונות). שינוי של חצי נקודה ומעלה נחשב מגמה.` : 'עדיין מעט משחקים כדי לקבוע מגמה.',
        '', 'is-small'),
    ];
    return `<div class="ixh-cc">
        <div class="ixh-cc__head"><h3 class="ixh-cc__title">מצב הקבוצה עכשיו <span class="ix-widget__code" lang="en">TEAM STATUS</span></h3>
          <span class="ixh-cc__meta">ליגה ופלייאוף · ${esc(n)} המשחקים האחרונים${pn ? ` מול ${esc(pn)} שלפניהם` : ''}</span></div>
        <div class="ixh-cc__primary">${win}${rating}${form}</div>
        <div class="ix-kpis ixh-cc__small">${small.join('')}</div>
      </div>`;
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
  /* ---------------- trend (ECharts) ---------------- */
  let chart = null;
  let period = '10';
  let themed = false;
  function registerTheme() {
    if (themed) return;
    themed = true;
    const c = C();
    window.echarts.registerTheme('ixh', {
      color: [c.cyan, c.lime, c.neutral],
      backgroundColor: 'transparent',
      textStyle: { fontFamily: c.font, color: c.text2 },
      tooltip: {
        backgroundColor: 'rgba(13,16,20,0.94)', borderColor: c.line, borderWidth: 1, padding: [8, 10],
        textStyle: { color: c.text, fontFamily: c.font, fontSize: 12 },
        axisPointer: { lineStyle: { color: c.line, width: 1 }, crossStyle: { color: c.line } },
      },
      categoryAxis: {
        axisLine: { lineStyle: { color: c.line } }, axisTick: { show: false },
        axisLabel: { color: c.text3, fontFamily: c.mono, fontSize: 10 }, splitLine: { show: false },
        nameTextStyle: { color: c.text3, fontFamily: c.font, fontSize: 11 },
      },
      valueAxis: {
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: c.text3, fontFamily: c.mono, fontSize: 10 },
        splitLine: { lineStyle: { color: c.grid, width: 1 } },
        nameTextStyle: { color: c.text3, fontFamily: c.font, fontSize: 11 },
      },
    });
  }
  const trendSlice = () => (period === 'all' ? I.trend : I.trend.slice(-Number(period)));
  function trendOption() {
    const c = C();
    const rows = trendSlice();
    const cats = rows.map((r) => r.label);
    const ratings = rows.map((r) => r.rating).filter((x) => x !== null);
    const mean = ratings.length ? ratings.reduce((s, x) => s + x, 0) / ratings.length : null;
    const narrow = chart ? chart.getWidth() < 560 : true;
    const line = (name, data, color, glow, extra = {}) => ({
      name, type: 'line', data, symbol: 'circle', symbolSize: 8, showSymbol: rows.length <= 20,
      lineStyle: { width: 2, color, shadowColor: glow || 'transparent', shadowBlur: glow ? 8 : 0 },
      itemStyle: { color, borderColor: c.surface, borderWidth: 2 },
      emphasis: { focus: 'series', lineStyle: { width: 2 } },
      ...extra,
    });
    return {
      animation: !reduced(), animationDuration: 900, animationDurationUpdate: 600, animationEasingUpdate: 'cubicOut',
      axisPointer: { link: [{ xAxisIndex: 'all' }] },
      tooltip: {
        trigger: 'axis', confine: true, className: 'ix-chart-tip',
        formatter: (params) => {
          const r = rows[params[0].dataIndex];
          if (!r) return '';
          return `<div dir="rtl"><b>${esc(r.resultLabel)} <span dir="ltr">${esc(r.gf)}–${esc(r.ga)}</span> מול <bdi>${esc(r.opponent)}</bdi></b><br>
            ${esc(r.date)} · ${esc(r.us)} שלנו מול ${esc(r.them)} שלהם<br>
            הדירוג שלנו (ממוצע השחקנים): <b>${r.rating === null ? '—' : esc(dec1(r.rating))}</b> מתוך 10<br>
            שערים: כבשנו <b>${esc(r.gf)}</b>, ספגנו <b>${esc(r.ga)}</b></div>`;
        },
      },
      grid: [
        { left: 34, right: 12, top: 26, height: '40%' },
        { left: 34, right: 12, top: '63%', bottom: narrow ? 22 : 40 },
      ],
      xAxis: [
        { type: 'category', gridIndex: 0, data: cats, boundaryGap: false, axisLabel: { show: false } },
        { type: 'category', gridIndex: 1, data: cats, boundaryGap: false, name: 'משחקי ליגה ופלייאוף, מהישן (שמאל) לחדש (ימין)', nameLocation: 'middle', nameGap: narrow ? 8 : 24,
          axisLabel: { show: !narrow, formatter: (v) => String(v).split(' ')[0], hideOverlap: true } },
      ],
      yAxis: [
        { type: 'value', gridIndex: 0, min: 1, max: 10, interval: 3, name: 'הדירוג שלנו (1-10)', nameLocation: 'end', nameGap: 8, nameTextStyle: { align: 'left' } },
        { type: 'value', gridIndex: 1, min: 0, minInterval: 1, name: 'שערים במשחק', nameLocation: 'end', nameGap: 8, nameTextStyle: { align: 'left' } },
      ],
      series: [
        line('הדירוג שלנו', rows.map((r) => r.rating), c.cyan, c.cyanGlow, {
          xAxisIndex: 0, yAxisIndex: 0,
          areaStyle: { color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: c.cyanDim }, { offset: 1, color: 'rgba(0,0,0,0)' }]) },
          markLine: mean === null ? undefined : {
            silent: true, symbol: 'none', animation: false, lineStyle: { color: c.text3, type: 'dashed', width: 1 },
            label: { formatter: `ממוצע ${dec1(mean)}`, color: c.text3, fontFamily: c.font, fontSize: 10, position: 'insideStartTop' },
            data: [{ yAxis: Math.round(mean * 10) / 10 }],
          },
        }),
        line('שערים שכבשנו', rows.map((r) => r.gf), c.lime, c.limeGlow, { xAxisIndex: 1, yAxisIndex: 1 }),
        line('שערים שספגנו', rows.map((r) => r.ga), c.neutral, null, { xAxisIndex: 1, yAxisIndex: 1, lineStyle: { width: 2, color: c.neutral, type: 'dashed' } }),
      ],
    };
  }
  function trendTable() {
    const rows = trendSlice();
    return `<summary>הנתונים כטבלה (${esc(rows.length)} משחקים)</summary><div class="ix-trend__scroll"><table class="ix-trend__grid">
      <thead><tr><th scope="col">משחק</th><th scope="col">תוצאה</th><th scope="col">הדירוג שלנו</th><th scope="col">שערים</th></tr></thead>
      <tbody>${[...rows].reverse().map((r) => `<tr><td>${esc(r.date)} · <bdi>${esc(r.opponent)}</bdi></td><td>${esc(r.resultLabel)}</td><td>${r.rating === null ? '—' : esc(dec1(r.rating))}</td><td dir="ltr">${esc(r.gf)}–${esc(r.ga)}</td></tr>`).join('')}</tbody>
    </table></div>`;
  }
  function trendCaption() {
    const rows = trendSlice();
    const r = rows.map((x) => x.rating).filter((x) => x !== null);
    const w = rows.filter((x) => x.result === 'W').length;
    const mean = r.length ? dec1(r.reduce((s, x) => s + x, 0) / r.length) : '—';
    return `${rows.length} משחקי ליגה ופלייאוף · ${w} ניצחונות · הדירוג שלנו בממוצע ${mean} מתוך 10`;
  }
  function renderTrend() {
    const b = body('trend');
    const w = widget('trend');
    tools('trend').innerHTML = `<div class="ix-chips" role="group" aria-label="תקופה">
        <button type="button" class="ix-chip" data-period="10">10 אחרונים</button>
        <button type="button" class="ix-chip" data-period="20">20 אחרונים</button>
        <button type="button" class="ix-chip" data-period="all">הכל</button></div>`;
    b.innerHTML = `<div class="ix-legend" aria-hidden="true">
        <span class="ix-legend__item"><span class="ix-legend__swatch"></span>הדירוג שלנו (ממוצע השחקנים במשחק)</span>
        <span class="ix-legend__item"><span class="ix-legend__swatch is-lime"></span>שערים שכבשנו</span>
        <span class="ix-legend__item"><span class="ix-legend__swatch is-dash"></span>שערים שספגנו</span></div>
      <div class="ix-chart" role="img" aria-label="גרף: הדירוג שלנו למעלה, שערים שכבשנו ושספגנו למטה, בכל משחק ליגה ופלייאוף"></div>
      <p class="ix-widget__foot ix-trend__caption">${esc(trendCaption())}</p>
      <details class="ix-widget__foot ix-trend__table">${trendTable()}</details>`;
    const sync = () => $$('.ix-chip[data-period]', w).forEach((x) => { const on = x.dataset.period === period; x.setAttribute('aria-pressed', String(on)); x.classList.toggle('is-active', on); });
    sync();
    w.addEventListener('click', (e) => {
      const chip = e.target.closest('.ix-chip[data-period]');
      if (!chip || chip.dataset.period === period) return;
      period = chip.dataset.period;
      sync();
      /* notMerge false: ECharts morphs the lines to the new period instead of redrawing them. */
      if (chart) chart.setOption(trendOption(), { notMerge: false });
      $('.ix-trend__caption', b).textContent = trendCaption();
      $('.ix-trend__table', b).innerHTML = trendTable();
    });
  }
  /* The chart is created only once it has a size (a hidden view has none, and ECharts would warn). */
  function ensureChart() {
    const el = $('.ix-chart', root);
    if (!el || !el.clientWidth || !el.clientHeight) return;
    if (chart) { chart.resize(); return; }
    if (!window.echarts) { el.textContent = 'הגרף לא נטען.'; return; }
    registerTheme();
    chart = window.echarts.init(el, 'ixh', { renderer: 'canvas' });
    chart.setOption(trendOption());
    let raf = 0;
    if (window.ResizeObserver) {
      new ResizeObserver(() => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => { if (chart && el.clientWidth && el.clientHeight) chart.resize(); });
      }).observe(el);
    }
  }

  /* ---------------- feed + drawer ---------------- */
  const FEED_MAX = 12;
  function renderFeed() {
    const b = body('feed');
    const list = I.matches.slice(0, FEED_MAX);
    setMeta('feed', `${list.length} המשחקים האחרונים`);
    b.classList.add('is-flush');
    b.innerHTML = `<div class="ix-feed__head" aria-hidden="true"><span>שעה</span><span>יריבה</span><span>תוצאה</span><span></span><span>שחקנים</span></div>
      <ol class="ix-feed">${list.map((m) => `<li>
      <button type="button" class="ix-feed__row ${RESULT_CLASS[m.result]}" data-match-id="${esc(m.id)}" aria-haspopup="dialog" aria-label="${esc(`${m.resultLabel} ${m.gf}–${m.ga} מול ${m.opponent}, ${m.date}, ${m.us} שלנו מול ${m.them} שלהם. פתיחת פרטי המשחק`)}">
        <span class="ix-feed__time">${esc(m.time)}<br>${esc(m.short)}</span>
        <span class="ix-feed__opp"><bdi class="ix-feed__name">${esc(m.opponent)}</bdi><span class="ix-feed__kind">${esc(m.typeLabel)}${m.teamRating === null ? ' · לא בדירוג' : ` · הדירוג שלנו ${esc(dec1(m.teamRating))}`}</span></span>
        <b class="ix-feed__score">${esc(m.gf)}–${esc(m.ga)}</b>
        <span class="ix-feed__res"><span class="ix-res ${RES_CLS[m.result]}" title="${esc(m.resultLabel)}">${RESULT_SHORT[m.result]}</span></span>
        <span class="ix-feed__count${m.them - m.us >= 2 ? ' is-short' : ''}" title="${esc(`${m.us} שחקנים שלנו מול ${m.them} שלהם`)}">${esc(m.us)}:${esc(m.them)}</span>
      </button></li>`).join('')}</ol>`;
    b.addEventListener('click', (e) => {
      const row = e.target.closest('.ix-feed__row');
      if (row) openMatch(row.dataset.matchId, row);
    });
  }

  let drawer = null;
  let scrim = null;
  let returnTo = null;
  function ensureDrawer() {
    if (drawer) return drawer;
    scrim = document.createElement('div');
    scrim.className = 'ixh-scrim';
    drawer = document.createElement('aside');
    drawer.className = 'ixh-drawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-hidden', 'true');
    drawer.setAttribute('aria-labelledby', 'ixh-drawer-title');
    drawer.setAttribute('inert', '');
    drawer.innerHTML = `<div class="ixh-drawer__head"><div class="ixh-drawer__titles"><div class="ixh-drawer__code" lang="en">MATCH DETAIL</div><h2 class="ixh-drawer__title" id="ixh-drawer-title">פרטי משחק</h2></div>
      <button type="button" class="ixh-drawer__close" aria-label="סגירה">✕</button></div><div class="ixh-drawer__body"></div>`;
    document.body.append(scrim, drawer);
    scrim.addEventListener('click', () => closeDrawer());
    $('.ixh-drawer__close', drawer).addEventListener('click', () => closeDrawer());
    drawer.addEventListener('click', (e) => {
      /* following a link out of the drawer (the full match, a player) closes it without pulling focus back */
      if (e.target.closest('a[href^="#"]')) closeDrawer(false);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer.classList.contains('is-open')) closeDrawer(); });
    return drawer;
  }
  function closeDrawer(restoreFocus = true) {
    if (!drawer || !drawer.classList.contains('is-open')) return;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    drawer.setAttribute('inert', '');
    scrim.classList.remove('is-open');
    $$('.ix-feed__row.is-selected', root).forEach((r) => { r.classList.remove('is-selected'); r.removeAttribute('aria-current'); });
    const back = returnTo;
    returnTo = null;
    if (restoreFocus && back && back.isConnected) { try { back.focus({ preventScroll: true }); } catch (err) { back.focus(); } }
    else if (drawer.contains(document.activeElement)) document.activeElement.blur();
  }
  function matchDetail(m) {
    const st = m.oppStrength;
    const fact = (k, v) => `<li class="ix-list__row"><span class="ix-list__main">${esc(k)}</span><span>${v}</span></li>`;
    const facts = [
      fact('סוג משחק', esc(m.typeLabel)),
      fact('מתי', esc(m.date)),
      fact('שחקנים', `${esc(m.us)} שלנו מול ${esc(m.them)} שלהם`),
      fact('ניצול מצבים שלנו', `${m.conversion === null ? '—' : `${esc(m.conversion)}%`} (${esc(m.gf)} שערים מתוך ${esc(m.shots)} בעיטות)`),
      fact('ניצול מצבים שלהם', `${m.oppConversion === null ? '—' : `${esc(m.oppConversion)}%`} (${esc(m.ga)} מתוך ${esc(m.oppShots)})`),
      st ? fact('דירוג כישורים של EA', `שלהם ${esc(st.skillRating)}, שלנו ${esc(st.ourSkillRating)}${st.division ? ` · ${esc(st.division)}` : ''}`) : '',
      fact('הדירוג שלנו במשחק', m.teamRating === null ? 'משחק ידידות, לא נכנס לדירוג' : `${esc(dec1(m.teamRating))} מתוך 10, ממוצע השחקנים`),
    ].join('');
    const players = m.players.map((p) => `<li class="ix-list__row" data-tag="${esc(p.tag)}">
        ${avatar(p.avatar, p.name, 'ix-avatar')}
        <a class="ix-list__main" href="${esc(playerHref(p.tag))}"><bdi>${esc(p.name)}</bdi> · ${esc(p.pos)}<br><small>${esc(p.goals)} שערים · ${esc(p.assists)} בישולים · ${esc(p.shots)} בעיטות · ${esc(p.minutes)} דקות</small></a>
        <span class="ix-list__val" title="הדירוג שלנו במשחק, מ-1 עד 10">${p.rating === null ? '—' : esc(dec1(p.rating))}</span>
      </li>`).join('');
    const coach = m.coach
      ? `<blockquote class="ix-quote"><p><b>${esc(m.coach.headline)}</b></p>${m.coach.why ? `<p>${esc(cut(m.coach.why, 360))}</p>` : ''}<cite>${esc(I.coach.byline)}</cite></blockquote>`
      : '<p class="ixh-drawer__empty">אין סיכום מאמן למשחק הזה.</p>';
    return `<div class="ix-scoreline ${RESULT_CLASS[m.result]}">
        <span class="ix-scoreline__team"><bdi>${esc(I.club.name)}</bdi></span>
        <span class="ix-scoreline__score" aria-label="${esc(`${m.gf} שלנו, ${m.ga} שלהם`)}">${esc(m.ga)}–${esc(m.gf)}</span>
        <span class="ix-scoreline__team"><bdi>${esc(m.opponent)}</bdi></span></div>
      <a class="ixh-drawer__full" href="#match-${esc(encodeURIComponent(m.id))}">לכל פרטי המשחק <span aria-hidden="true">←</span></a>
      <section class="ixh-drawer__section"><h3>המאמן</h3>${coach}</section>
      <section class="ixh-drawer__section"><h3>השחקנים שלנו <small>הדירוג שלנו מ-1 עד 10</small></h3><ul class="ix-list">${players}</ul></section>
      <section class="ixh-drawer__section"><h3>נתוני המשחק</h3><ul class="ix-list">${facts}</ul></section>`;
  }
  function openMatch(id, trigger) {
    const m = I.matches.find((x) => x.id === String(id));
    if (!m) return;
    const d = ensureDrawer();
    const b = $('.ixh-drawer__body', d);
    b.innerHTML = matchDetail(m);
    b.scrollTop = 0;
    $('.ixh-drawer__title', d).textContent = `${m.resultLabel} ${m.gf}–${m.ga} מול ${m.opponent}`;
    $$('.ix-feed__row', root).forEach((r) => {
      const on = r.dataset.matchId === m.id;
      r.classList.toggle('is-selected', on);
      if (on) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current');
    });
    returnTo = trigger || document.activeElement;
    d.removeAttribute('inert');
    d.setAttribute('aria-hidden', 'false');
    d.classList.add('is-open');
    scrim.classList.add('is-open');
    requestAnimationFrame(() => { const c = $('.ixh-drawer__close', d); if (c && d.classList.contains('is-open')) c.focus({ preventScroll: true }); });
  }

  /* ---------------- coach insight ---------------- */
  function renderInsight() {
    const b = body('insight');
    const s = I.insight;
    const who = `<div class="ix-insight__who"><img class="ix-avatar" src="${esc(I.coach.avatar)}" width="40" height="40" alt="" loading="lazy">
      <div><div class="ix-insight__name">${esc(I.coach.name)}</div><div class="ix-insight__role">המאמן${s ? ` · ${esc(s.source)}` : ''}</div></div></div>`;
    if (!s) { b.innerHTML = `<div class="ix-insight">${who}<p>המאמן עוד לא כתב סיכום.</p></div>`; return; }
    const stepCls = { KEEP: ' is-keep', FIX: ' is-fix' };
    const tagCls = { KEEP: 'is-keep', FIX: 'is-fix', READ: 'is-info' };
    b.innerHTML = `<div class="ix-insight">${who}
      <div class="ix-insight__tags"><span class="ix-tag is-${esc(s.tag.kind)}"><span class="ix-tag__code" lang="en">${esc(s.tag.code)}</span>${esc(s.tag.label)}</span></div>
      <h4 class="ix-insight__headline">${esc(s.headline)}</h4>
      <ol class="ix-insight__steps">${s.steps.map((st) => `<li class="ix-insight__step${stepCls[st.code] || ''}">
        <div><span class="ix-tag ${tagCls[st.code]}"><span class="ix-tag__code" lang="en">${esc(st.code)}</span>${esc(st.label)}</span>
        <p>${esc(st.code === 'READ' ? cut(st.text, 340) : st.text)}</p></div></li>`).join('')}</ol>
      <p class="ix-insight__byline">${esc(I.coach.byline)}</p></div>`;
    setMeta('insight', s.source);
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

  /* ---------------- alerts ---------------- */
  function renderAlerts() {
    const b = body('alerts');
    setMeta('alerts', I.alerts.length ? `${I.alerts.length} חריגים` : 'אין חריגים');
    const note = '<p class="ix-widget__foot ix-alerts__note">חריג נבחר בקוד, ממשחקי הליגה והפלייאוף: שחקן שרחוק מהממוצע האישי שלו לפחות 1.2 בדירוג שלנו ביום המשחקים האחרון, שיא שערים אישי חריג, רצף של 3 תוצאות זהות, או שינוי של 10 נקודות אחוז ומעלה בניצול מצבים.</p>';
    if (!I.alerts.length) { b.innerHTML = `<p class="ix-alerts__empty">אין כרגע חריגים.</p>${note}`; return; }
    b.innerHTML = `<ul class="ix-alerts">${I.alerts.map((a) => `<li class="ix-alert is-${esc(a.kind)}">
        <span class="ix-alert__icon" aria-hidden="true">${a.kind === 'good' ? '▲' : '▼'}</span>
        <span class="ix-alert__title">${esc(a.title)}</span>
        <span class="ix-alert__metric">${esc(a.metric || '')}</span>
        <div class="ix-alert__text"><p>${esc(a.text)}</p>${a.matchId ? `<button type="button" class="ix-tag is-info ix-alert__open" data-match-id="${esc(a.matchId)}" aria-haspopup="dialog">לפרטי המשחק</button>` : ''}</div>
        <span class="ix-alert__code" lang="en">${esc(a.code)}</span>
      </li>`).join('')}</ul>${note}`;
    b.addEventListener('click', (e) => {
      const btn = e.target.closest('.ix-alert__open');
      if (btn) openMatch(btn.dataset.matchId, btn);
    });
  }

  /* ---------------- standout ---------------- */
  function renderStandout() {
    const b = body('standout');
    const s = I.standout;
    if (!s) { b.innerHTML = '<p>אין עדיין משחקי ליגה או פלייאוף שמורים.</p>'; return; }
    setMeta('standout', s.dayLabel);
    if (s.none) { b.innerHTML = `<p><b>לא היה מצטיין</b> ביום הזה. ${esc(s.text)}</p>`; return; }
    widget('standout').classList.add('is-standout');
    const stat = (k, v, text) => `<div class="ix-stat"><p class="ix-stat__k">${esc(k)}</p><p class="ix-stat__v" data-value="${esc(v)}">${esc(text)}</p></div>`;
    b.innerHTML = `<article class="ix-standout" data-tag="${esc(s.tag)}">
      <a class="ix-standout__avatar ix-standout__link" href="${esc(playerHref(s.tag))}" tabindex="-1" aria-hidden="true">${avatar(s.avatar, s.name, 'ix-standout__img')}</a>
      <div><p class="ix-standout__eyebrow">מצטיין היום · ${esc(s.day)}</p>
        <h4 class="ix-standout__name"><a class="ix-standout__link" href="${esc(playerHref(s.tag))}"><bdi>${esc(s.name)}</bdi></a></h4>
        <p class="ix-standout__line">${esc(s.pos)} · שיחק ב-${esc(s.games)} מתוך ${esc(s.matches)} משחקי הליגה והפלייאוף של היום, ${esc(s.wins)} מהם ניצחונות.</p>
        <a class="ix-standout__more" href="${esc(playerHref(s.tag))}">לפרופיל המלא <span aria-hidden="true">←</span></a></div>
      <div class="ix-standout__stats">
        ${stat('הדירוג שלנו ביום (מתוך 10)', s.rating, dec1(s.rating))}
        ${s.stats.map((x) => stat(x.label, x.value, String(x.value))).join('')}
      </div>
      ${s.praise ? `<blockquote class="ix-quote ix-standout__text"><p>${esc(cut(s.praise, 240))}</p><cite>${esc(I.coach.byline)}</cite></blockquote>` : ''}
    </article>`;
  }

  /* Images that fail leave a monogram, not a broken icon (CSP forbids inline onerror). */
  function watchImages() {
    const swap = (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.dataset.name) return;
      if (!(root.contains(img) || (drawer && drawer.contains(img)))) return;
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
    ensureChart();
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
    [renderPlayers, renderAlerts].forEach((fn) => {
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
      else closeDrawer(false);
    }, true);
    let raf = 0;
    window.addEventListener('resize', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { if (isShown()) ensureChart(); });
    });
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
