/*
 * Demo 3, "Hebrews Intelligence": renders every [data-widget] body from window.INTEL (data.js) and draws the trend with ECharts.
 * Classic script. Load order: ../data/*.js, ../js/util.js, events.js, model.js, performance.js, vendor/echarts.min.js, data.js, widgets.js, motion.js.
 * Events: listens for intel:data (or reads window.INTEL if it is already set), dispatches intel:rendered once,
 * intel:reorder {container} before a ranking re-sort, intel:select {id, match} when a feed row is opened.
 * All data text goes through HB.esc. Numbers carry data-value (motion.js counts up to it) and their final text.
 */
(function () {
  'use strict';
  const HB = window.HB;
  const esc = HB.esc;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dec1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
  const cut = (text, max) => {
    const t = String(text || '');
    if (t.length <= max) return t;
    const sp = t.lastIndexOf(' ', max);
    return `${t.slice(0, sp > 0 ? sp : max)}…`;
  };
  const RESULT_CLASS = { W: 'is-win', D: 'is-draw', L: 'is-loss' };
  const RESULT_SHORT = { W: 'נ', D: 'ת', L: 'ה' };

  /* Chart colours: the design tokens (cyan = us, lime = secondary), read at runtime with fallbacks. */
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

  /** Tiny inline SVG sparkline (2px line, last point marked). Colour comes from ui.css (.ix-kpi.is-lime for lime). */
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
  /** Results as small squares, oldest to newest left to right. */
  function formStrip(results) {
    const colors = { W: css('--ix-lime', '#a3e635'), D: css('--ix-neutral', '#94a3b8'), L: css('--ix-red', '#f2777a') };
    const n = results.length; const s = 8; const g = 3;
    const label = `התוצאות לפי הסדר, מהישנה לחדשה: ${results.map((r) => HB.RESULT_LABEL[r]).join(', ')}`;
    return `<svg class="ix-kpi__spark ix-kpi__form" viewBox="0 0 ${n * (s + g) - g} ${s}" role="img" aria-label="${esc(label)}" dir="ltr">${results.map((r, i) => `<rect x="${i * (s + g)}" y="0" width="${s}" height="${s}" rx="2" fill="${colors[r]}"/>`).join('')}</svg>`;
  }

  function widget(id) { return $(`[data-widget="${id}"]`); }
  function body(id) {
    const w = widget(id);
    if (!w) return null;
    let b = $('.ix-widget__body', w);
    if (!b) { b = document.createElement('div'); b.className = 'ix-widget__body'; w.appendChild(b); }
    return b;
  }
  function setMeta(id, text) {
    const w = widget(id);
    const m = w && $('.ix-widget__meta', w);
    if (m && text) m.textContent = text;
  }
  /** The head's tools slot (chips go there); falls back to the top of the body. */
  function tools(id) {
    const w = widget(id);
    return (w && $('.ix-widget__tools', w)) || null;
  }

  /* ---------------- KPI ---------------- */
  /* ui.css draws the arrow (::before) from is-up / is-down; the text is the signed change and its unit. */
  function delta(value, unit, goodWhenUp = true) {
    if (value === null || value === undefined) return '';
    const cls = value === 0 ? '' : (value > 0) === goodWhenUp ? 'is-up' : 'is-down';
    const sign = value > 0 ? '+' : value < 0 ? '−' : '';
    const abs = Math.abs(value);
    return `<span class="ix-kpi__delta ${cls}">${sign}${esc(abs % 1 ? abs.toFixed(1) : abs)} <span dir="rtl">${esc(unit)}</span></span>`;
  }
  function tile(code, label, valueHtml, deltaHtml, sub, sparkHtml, mod = '') {
    return `<article class="ix-kpi${mod ? ` ${mod}` : ''}" data-kpi="${esc(code)}">
      <p class="ix-kpi__label"><span>${esc(label)}</span><span class="ix-kpi__code" lang="en">${esc(code)}</span></p>
      ${valueHtml}
      ${deltaHtml}
      <p class="ix-kpi__sub">${sub}</p>
      ${sparkHtml}
    </article>`;
  }
  const kpiValue = (value, text, unit = '', decimals = 0) => (value === null || value === undefined
    ? '<p class="ix-kpi__value">—</p>'
    : `<p class="ix-kpi__value" data-value="${esc(value)}"${decimals ? ` data-decimals="${decimals}"` : ''}>${esc(text)}${unit ? `<span class="ix-kpi__unit">${esc(unit)}</span>` : ''}</p>`);
  function renderKpi(I) {
    const b = body('kpi'); if (!b) return;
    const k = I.kpi; const n = k.period.n; const pn = k.period.prevN;
    const pp = 'נק׳ אחוז';
    const vs = (text) => (pn ? ` · לפני כן: ${esc(text)}` : '');
    const tiles = [
      tile('WIN RATE', 'אחוז ניצחונות', kpiValue(k.winRate.value, k.winRate.value, '%'),
        pn ? delta(k.winRate.delta, pp) : '',
        `ב-${n} משחקי הליגה והפלייאוף האחרונים${vs(`${k.winRate.prev}% ב-${pn} הקודמים`)}`,
        spark(k.winRate.spark, 'אחוז ניצחונות בכל רצף של 5 משחקים, לאורך 20 המשחקים האחרונים')),
      tile('RECORD', 'ניצחונות', kpiValue(k.record.w, k.record.w, ` מתוך ${k.record.n}`),
        pn ? delta(k.record.w - k.record.prev.w, 'ניצחונות') : '',
        `${esc(k.record.d)} תיקו, ${esc(k.record.l)} הפסדים ב-${n} המשחקים האחרונים${vs(`${k.record.prev.w} ניצחונות ב-${pn} הקודמים`)}`,
        formStrip(k.record.results), 'is-lime'),
      tile('GOALS / MATCH', 'שערים למשחק', kpiValue(k.goals.value, dec1(k.goals.value), '', 1),
        pn ? delta(k.goals.delta, 'שערים') : '',
        `${esc(k.goals.gf)} כבשנו, ${esc(k.goals.ga)} ספגנו (${esc(dec1(k.goals.againstValue))} למשחק) ב-${n} המשחקים האחרונים${vs(`${dec1(k.goals.prev)} למשחק`)}`,
        spark(k.goals.spark, 'שערים שכבשנו בכל אחד מ-10 המשחקים האחרונים'), 'is-lime'),
      tile('CONVERSION', 'ניצול מצבים', kpiValue(k.conversion.value, k.conversion.value, '%'),
        pn ? delta(k.conversion.delta, pp) : '',
        `${esc(k.conversion.goals)} שערים מתוך ${esc(k.conversion.shots)} בעיטות ב-${n} המשחקים האחרונים${vs(`${k.conversion.prev}%`)}`,
        spark(k.conversion.spark, 'ניצול מצבים באחוזים בכל אחד מ-10 המשחקים האחרונים')),
      tile('EA SKILL', 'דירוג כישורים של EA', kpiValue(k.ea.skillRating, k.ea.skillRating),
        k.ea.change !== null ? delta(k.ea.change, 'נקודות') : '',
        `נתון של EA · ${esc(k.ea.division)}${k.ea.since ? ` · השינוי מאז ${esc(k.ea.since)}` : ''}`,
        spark(k.ea.spark, 'דירוג הכישורים של EA בכל המדידות השמורות'), 'is-lime'),
    ];
    b.innerHTML = `<div class="ix-kpis">${tiles.join('')}</div>`;
    setMeta('kpi', `ליגה ופלייאוף · ${n} אחרונים מול ${pn} שלפניהם`);
  }

  /* ---------------- trend (ECharts) ---------------- */
  let chart = null;
  let period = '10';
  function registerTheme() {
    const c = C();
    window.echarts.registerTheme('intel', {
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
  const trendSlice = (I) => (period === 'all' ? I.trend : I.trend.slice(-Number(period)));
  function trendOption(I) {
    const c = C();
    const rows = trendSlice(I);
    const cats = rows.map((r) => r.label);
    const ratings = rows.map((r) => r.rating).filter((x) => x !== null);
    const mean = ratings.length ? ratings.reduce((s, x) => s + x, 0) / ratings.length : null;
    const narrow = chart ? chart.getWidth() < 560 : window.innerWidth < 600;
    const line = (name, data, color, glow, extra = {}) => ({
      name, type: 'line', data, symbol: 'circle', symbolSize: 8, showSymbol: rows.length <= 20,
      lineStyle: { width: 2, color, shadowColor: glow || 'transparent', shadowBlur: glow ? 8 : 0 },
      itemStyle: { color, borderColor: c.surface, borderWidth: 2 },
      emphasis: { focus: 'series', lineStyle: { width: 2 } },
      ...extra,
    });
    return {
      animation: !reduceMotion(), animationDuration: 900, animationDurationUpdate: 600, animationEasingUpdate: 'cubicOut',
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
  function trendTable(I) {
    const rows = trendSlice(I);
    return `<summary>הנתונים כטבלה (${esc(rows.length)} משחקים)</summary><div class="ix-trend__scroll"><table class="ix-trend__grid">
      <thead><tr><th scope="col">משחק</th><th scope="col">תוצאה</th><th scope="col">הדירוג שלנו</th><th scope="col">שערים</th></tr></thead>
      <tbody>${[...rows].reverse().map((r) => `<tr><td>${esc(r.date)} · <bdi>${esc(r.opponent)}</bdi></td><td>${esc(r.resultLabel)}</td><td>${r.rating === null ? '—' : esc(dec1(r.rating))}</td><td dir="ltr">${esc(r.gf)}–${esc(r.ga)}</td></tr>`).join('')}</tbody>
    </table></div>`;
  }
  function trendCaption(I) {
    const rows = trendSlice(I);
    const r = rows.map((x) => x.rating).filter((x) => x !== null);
    const w = rows.filter((x) => x.result === 'W').length;
    const mean = r.length ? dec1(r.reduce((s, x) => s + x, 0) / r.length) : '—';
    return `${rows.length} משחקי ליגה ופלייאוף · ${w} ניצחונות · הדירוג שלנו בממוצע ${mean} מתוך 10`;
  }
  function renderTrend(I) {
    const b = body('trend'); if (!b) return;
    const w = widget('trend');
    const slot = tools('trend');
    const chips = `<div class="ix-chips" role="group" aria-label="תקופה">
        <button type="button" class="ix-chip" data-period="10">10 אחרונים</button>
        <button type="button" class="ix-chip" data-period="20">20 אחרונים</button>
        <button type="button" class="ix-chip" data-period="all">הכל</button></div>`;
    if (!$$('.ix-chip[data-period]', w).length && slot) slot.innerHTML = chips;
    const legend = `<div class="ix-legend" aria-hidden="true">
        <span class="ix-legend__item"><span class="ix-legend__swatch"></span>הדירוג שלנו (ממוצע השחקנים במשחק)</span>
        <span class="ix-legend__item"><span class="ix-legend__swatch is-lime"></span>שערים שכבשנו</span>
        <span class="ix-legend__item"><span class="ix-legend__swatch is-dash"></span>שערים שספגנו</span></div>`;
    b.innerHTML = `${$$('.ix-chip[data-period]', w).length ? '' : chips}${legend}
      <div class="ix-chart" role="img" aria-label="גרף: הדירוג שלנו למעלה, שערים שכבשנו ושספגנו למטה, בכל משחק ליגה ופלייאוף"></div>
      <p class="ix-widget__foot ix-trend__caption">${esc(trendCaption(I))}</p>
      <details class="ix-widget__foot ix-trend__table">${trendTable(I)}</details>`;
    const sync = () => $$('.ix-chip[data-period]', w).forEach((x) => { const on = x.dataset.period === period; x.setAttribute('aria-pressed', String(on)); x.classList.toggle('is-active', on); });
    sync();
    const el = $('.ix-chart', b);
    if (!window.echarts) { el.textContent = 'הגרף לא נטען.'; return; }
    registerTheme();
    chart = window.echarts.init(el, 'intel', { renderer: 'canvas' });
    chart.setOption(trendOption(I));
    let raf = 0;
    const resize = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => chart && chart.resize()); };
    if (window.ResizeObserver) new ResizeObserver(resize).observe(el);
    window.addEventListener('resize', resize);
    w.addEventListener('click', (e) => {
      const chip = e.target.closest('.ix-chip[data-period]');
      if (!chip || chip.dataset.period === period) return;
      period = chip.dataset.period;
      sync();
      /* notMerge false: ECharts morphs the existing lines to the new period instead of redrawing them. */
      chart.setOption(trendOption(I), { notMerge: false });
      $('.ix-trend__caption', b).textContent = trendCaption(I);
      $('.ix-trend__table', b).innerHTML = trendTable(I);
    });
  }

  /* ---------------- feed + drawer ---------------- */
  const FEED_MAX = 12;
  const RES_CLS = { W: 'is-w', D: 'is-d', L: 'is-l' };
  function renderFeed(I) {
    const b = body('feed'); if (!b) return;
    const list = I.matches.slice(0, FEED_MAX);
    setMeta('feed', `${list.length} המשחקים האחרונים`);
    b.innerHTML = `<div class="ix-feed__head" aria-hidden="true"><span>שעה</span><span>יריבה</span><span>תוצאה</span><span></span><span>שחקנים</span></div>
      <ol class="ix-feed">${list.map((m) => `<li>
      <button type="button" class="ix-feed__row ${RESULT_CLASS[m.result]}" data-match-id="${esc(m.id)}" aria-label="${esc(`${m.resultLabel} ${m.gf}–${m.ga} מול ${m.opponent}, ${m.date}, ${m.us} שלנו מול ${m.them} שלהם. פתיחת פרטי המשחק`)}">
        <span class="ix-feed__time">${esc(m.time)}<br>${esc(m.short)}</span>
        <span class="ix-feed__opp"><bdi class="ix-feed__name">${esc(m.opponent)}</bdi><span class="ix-feed__kind">${esc(m.typeLabel)}${m.teamRating === null ? ' · לא בדירוג' : ` · הדירוג שלנו ${esc(dec1(m.teamRating))}`}</span></span>
        <b class="ix-feed__score">${esc(m.gf)}–${esc(m.ga)}</b>
        <span class="ix-feed__res"><span class="ix-res ${RES_CLS[m.result]}" title="${esc(m.resultLabel)}">${RESULT_SHORT[m.result]}</span></span>
        <span class="ix-feed__count${m.them - m.us >= 2 ? ' is-short' : ''}" title="${esc(`${m.us} שחקנים שלנו מול ${m.them} שלהם`)}">${esc(m.us)}:${esc(m.them)}</span>
      </button></li>`).join('')}</ol>`;
    b.addEventListener('click', (e) => {
      const row = e.target.closest('.ix-feed__row');
      if (row) openMatch(I, row.dataset.matchId, row);
    });
  }

  let drawer = null;
  function ensureDrawer() {
    if (drawer) return drawer;
    drawer = $('.ix-drawer');
    if (!drawer) {
      drawer = document.createElement('aside');
      drawer.className = 'ix-drawer';
      drawer.setAttribute('role', 'dialog');
      drawer.setAttribute('aria-modal', 'true');
      drawer.setAttribute('aria-hidden', 'true');
      drawer.setAttribute('inert', '');
      document.body.appendChild(drawer);
    }
    if (!$('.ix-drawer__body', drawer)) {
      drawer.innerHTML = `<div class="ix-drawer__head"><div class="ix-drawer__titles"><div class="ix-drawer__code">MATCH DETAIL</div><h2 class="ix-drawer__title" id="ix-drawer-title">פרטי משחק</h2></div>
        <button type="button" class="ix-drawer__close" data-drawer-close aria-label="סגירה">✕</button></div><div class="ix-drawer__body"></div>`;
      drawer.setAttribute('aria-labelledby', 'ix-drawer-title');
    }
    if (!$('.ix-scrim')) { const s = document.createElement('div'); s.className = 'ix-scrim'; s.setAttribute('data-drawer-close', ''); document.body.insertBefore(s, drawer); }
    /* motion.js owns focus, Escape and the scrim when it runs; this keeps closing working without it too. */
    const close = () => closeDrawer();
    document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-drawer-close], .ix-scrim')) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer.classList.contains('is-open')) close(); });
    return drawer;
  }
  function closeDrawer() {
    if (!drawer || !drawer.classList.contains('is-open')) return;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    drawer.setAttribute('inert', '');
    const scrim = $('.ix-scrim');
    if (scrim) scrim.classList.remove('is-open');
    $$('.ix-feed__row.is-selected').forEach((r) => { r.classList.remove('is-selected'); r.removeAttribute('aria-current'); });
  }
  function matchDetail(m, I) {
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
        <span class="ix-list__main"><bdi>${esc(p.name)}</bdi> · ${esc(p.pos)}<br><small>${esc(p.goals)} שערים · ${esc(p.assists)} בישולים · ${esc(p.shots)} בעיטות · ${esc(p.minutes)} דקות</small></span>
        <span class="ix-list__val" title="הדירוג שלנו במשחק, מ-1 עד 10">${p.rating === null ? '—' : esc(dec1(p.rating))}</span>
      </li>`).join('');
    const coach = m.coach
      ? `<blockquote class="ix-quote"><p><b>${esc(m.coach.headline)}</b></p>${m.coach.why ? `<p>${esc(cut(m.coach.why, 360))}</p>` : ''}<cite>${esc(I.coach.byline)}</cite></blockquote>`
      : '<p class="ix-drawer__empty">אין סיכום מאמן למשחק הזה.</p>';
    return `<div class="ix-scoreline ${RESULT_CLASS[m.result]}">
        <span class="ix-scoreline__team"><bdi>${esc(I.club.name)}</bdi></span>
        <span class="ix-scoreline__score" aria-label="${esc(`${m.gf} שלנו, ${m.ga} שלהם`)}">${esc(m.ga)}–${esc(m.gf)}</span>
        <span class="ix-scoreline__team"><bdi>${esc(m.opponent)}</bdi></span></div>
      <section class="ix-drawer__section"><h3>המאמן</h3>${coach}</section>
      <section class="ix-drawer__section"><h3>השחקנים שלנו <small>הדירוג שלנו מ-1 עד 10</small></h3><ul class="ix-list">${players}</ul></section>
      <section class="ix-drawer__section"><h3>נתוני המשחק</h3><ul class="ix-list">${facts}</ul></section>`;
  }
  function openMatch(I, id, row) {
    const m = I.matches.find((x) => x.id === String(id));
    if (!m) return;
    const d = ensureDrawer();
    $('.ix-drawer__body', d).innerHTML = matchDetail(m, I);
    $('.ix-drawer__body', d).scrollTop = 0;
    const t = $('.ix-drawer__title', d);
    if (t) t.textContent = `${m.resultLabel} ${m.gf}–${m.ga} מול ${m.opponent}`;
    $$('.ix-feed__row').forEach((r) => {
      const on = r.dataset.matchId === m.id;
      r.classList.toggle('is-selected', on);
      if (on) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current');
    });
    document.dispatchEvent(new CustomEvent('intel:select', { detail: { id: m.id, match: m, row: row || null } }));
    d.removeAttribute('inert');
    d.setAttribute('aria-hidden', 'false');
    d.classList.add('is-open');
    const scrim = $('.ix-scrim');
    if (scrim) scrim.classList.add('is-open');
    if (!document.documentElement.classList.contains('ix-motion')) {
      const close = $('.ix-drawer__close', d);
      if (close) requestAnimationFrame(() => close.focus({ preventScroll: true }));
    }
  }

  /* ---------------- coach insight ---------------- */
  function renderInsight(I) {
    const b = body('insight'); if (!b) return;
    const s = I.insight;
    const who = `<div class="ix-insight__who"><img class="ix-avatar" src="${esc(I.coach.avatar)}" width="40" height="40" alt="" loading="lazy">
      <div><div class="ix-insight__name">${esc(I.coach.name)}</div><div class="ix-insight__role">המאמן${s ? ` · ${esc(s.source)}` : ''}</div></div></div>`;
    if (!s) { b.innerHTML = `<div class="ix-insight">${who}<p>המאמן עוד לא כתב סיכום.</p></div>`; return; }
    const stepCls = { KEEP: ' is-keep', FIX: ' is-fix' };
    const tagCls = { KEEP: 'is-keep', FIX: 'is-fix', READ: 'is-info' };
    b.innerHTML = `<div class="ix-insight">${who}
      <div class="ix-insight__tags"><span class="ix-tag is-${esc(s.tag.kind)}"><span class="ix-tag__code">${esc(s.tag.code)}</span>${esc(s.tag.label)}</span></div>
      <h3 class="ix-insight__headline">${esc(s.headline)}</h3>
      <ol class="ix-insight__steps">${s.steps.map((st) => `<li class="ix-insight__step${stepCls[st.code] || ''}">
        <div><span class="ix-tag ${tagCls[st.code]}"><span class="ix-tag__code">${esc(st.code)}</span>${esc(st.label)}</span>
        <p>${esc(st.code === 'READ' ? cut(st.text, 340) : st.text)}</p></div></li>`).join('')}</ol>
      <p class="ix-insight__byline">${esc(I.coach.byline)}</p></div>`;
    setMeta('insight', s.source);
  }

  /* ---------------- players ranking ---------------- */
  const SORTS = {
    rating: { label: 'דירוג', key: (p) => p.weighted, value: (p) => p.rating, text: (p) => dec1(p.rating), unit: 'הדירוג שלנו', max: () => 10, decimals: 1 },
    goals: { label: 'שערים', key: (p) => p.goals, value: (p) => p.goals, text: (p) => String(p.goals), unit: 'שערים', max: (all) => Math.max(1, ...all.map((p) => p.goals)) },
    assists: { label: 'בישולים', key: (p) => p.assists, value: (p) => p.assists, text: (p) => String(p.assists), unit: 'בישולים', max: (all) => Math.max(1, ...all.map((p) => p.assists)) },
    form: { label: 'כושר', key: (p) => p.form ?? -1, value: (p) => p.form, text: (p) => (p.form === null ? '—' : dec1(p.form)), unit: '5 אחרונים', max: () => 10, decimals: 1 },
  };
  let sortKey = 'rating';
  function fillRow(row, p, i, all) {
    const s = SORTS[sortKey];
    const v = s.value(p);
    $('.ix-rank__pos', row).textContent = String(i + 1);
    const val = $('.ix-rank__value', row);
    val.innerHTML = `<span class="ix-num"${v === null ? '' : ` data-value="${esc(v)}"`}>${esc(s.text(p))}</span><small>${esc(s.unit)}</small>`;
    const fill = $('.ix-rank__fill', row);
    fill.style.setProperty('--v', v === null ? '0' : Math.max(0, Math.min(1, v / s.max(all))).toFixed(3));
    row.title = `${p.name}: הדירוג שלנו ${dec1(p.rating)} ב-${p.games} משחקים, ${p.goals} שערים, ${p.assists} בישולים${p.form === null ? '' : `, כושר ${dec1(p.form)} ב-${p.formGames} האחרונים`}`;
  }
  function renderPlayers(I) {
    const b = body('players'); if (!b) return;
    const w = widget('players');
    const slot = tools('players');
    const chips = `<div class="ix-chips" role="group" aria-label="מיון השחקנים">${Object.entries(SORTS).map(([k, s]) => `<button type="button" class="ix-chip" data-sort="${k}">${esc(s.label)}</button>`).join('')}</div>`;
    if (!$$('.ix-chip[data-sort]', w).length && slot) slot.innerHTML = chips;
    const standoutTag = I.standout && !I.standout.none ? I.standout.tag : null;
    b.innerHTML = `${$$('.ix-chip[data-sort]', w).length ? '' : chips}<ol class="ix-rank">${I.players.map((p) => `<li class="ix-rank__row${p.tag === standoutTag ? ' is-standout' : ''}" data-tag="${esc(p.tag)}">
        <span class="ix-rank__pos"></span>
        ${avatar(p.avatar, p.name, 'ix-avatar')}
        <span class="ix-rank__who"><bdi class="ix-rank__name">${esc(p.name)}</bdi><span class="ix-rank__role">${esc(p.pos)} · ${esc(p.games)} משחקים${p.tag === standoutTag ? ' · <span class="ix-rank__badge" lang="en">STANDOUT</span>' : ''}</span></span>
        <span class="ix-rank__bar" aria-hidden="true"><span class="ix-rank__fill"></span></span>
        <span class="ix-rank__value"></span>
      </li>`).join('')}</ol>
      <p class="ix-widget__foot ix-rank__note">הדירוג שלנו (1-10): ממוצע השחקן במשחקי הליגה והפלייאוף. במיון לפי דירוג שחקן עם מעט משחקים נמשך לממוצע הקבוצה, כדי שלא יוביל במקרה. כושר: ממוצע הדירוג שלנו ב-5 המשחקים האחרונים שלו.</p>`;
    const list = $('.ix-rank', b);
    const rowOf = (tag) => $$('.ix-rank__row', list).find((r) => r.dataset.tag === tag);
    I.players.forEach((p, i) => fillRow(rowOf(p.tag), p, i, I.players));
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
      /* motion.js measures the rows now (FLIP "first"), then animates them from there after the DOM moves. */
      document.dispatchEvent(new CustomEvent('intel:reorder', { detail: { container: list } }));
      order.forEach((p, i) => {
        const row = rowOf(p.tag);
        if (!row) return;
        fillRow(row, p, i, I.players);
        list.appendChild(row);
      });
    });
  }

  /* ---------------- alerts ---------------- */
  function renderAlerts(I) {
    const b = body('alerts'); if (!b) return;
    setMeta('alerts', I.alerts.length ? `${I.alerts.length} חריגים` : 'אין חריגים');
    const note = '<p class="ix-widget__foot ix-alerts__note">חריג נבחר בקוד, ממשחקי הליגה והפלייאוף: שחקן שרחוק מהממוצע האישי שלו לפחות 1.2 בדירוג שלנו ביום המשחקים האחרון, שיא שערים אישי חריג, רצף של 3 תוצאות זהות, או שינוי של 10 נקודות אחוז ומעלה בניצול מצבים.</p>';
    if (!I.alerts.length) {
      b.innerHTML = `<p class="ix-alerts__empty">אין כרגע חריגים.</p>${note}`;
      return;
    }
    b.innerHTML = `<ul class="ix-alerts">${I.alerts.map((a) => `<li class="ix-alert is-${esc(a.kind)}">
        <span class="ix-alert__icon" aria-hidden="true">${a.kind === 'good' ? '▲' : '▼'}</span>
        <span class="ix-alert__title">${esc(a.title)}</span>
        <span class="ix-alert__metric">${esc(a.metric || '')}</span>
        <div class="ix-alert__text"><p>${esc(a.text)}</p>${a.matchId ? `<button type="button" class="ix-tag is-info ix-alert__open" data-match-id="${esc(a.matchId)}">לפרטי המשחק</button>` : ''}</div>
        <span class="ix-alert__code">${esc(a.code)}</span>
      </li>`).join('')}</ul>${note}`;
    b.addEventListener('click', (e) => {
      const btn = e.target.closest('.ix-alert__open');
      if (btn) openMatch(I, btn.dataset.matchId, btn);
    });
  }

  /* ---------------- standout ---------------- */
  function renderStandout(I) {
    const b = body('standout'); if (!b) return;
    const s = I.standout;
    const w = widget('standout');
    if (!s) { b.innerHTML = '<p>אין עדיין משחקי ליגה או פלייאוף שמורים.</p>'; return; }
    setMeta('standout', s.dayLabel);
    if (s.none) { b.innerHTML = `<p><b>לא היה מצטיין</b> ביום הזה. ${esc(s.text)}</p>`; return; }
    w.classList.add('is-standout');
    const stat = (k, v, text) => `<div class="ix-stat"><p class="ix-stat__k">${esc(k)}</p><p class="ix-stat__v" data-value="${esc(v)}">${esc(text)}</p></div>`;
    b.innerHTML = `<article class="ix-standout" data-tag="${esc(s.tag)}">
      <span class="ix-standout__avatar">${avatar(s.avatar, s.name, 'ix-standout__img')}</span>
      <div><p class="ix-standout__eyebrow">STANDOUT · ${esc(s.day)}</p>
        <h3 class="ix-standout__name"><bdi>${esc(s.name)}</bdi></h3>
        <p class="ix-standout__line">${esc(s.pos)} · שיחק בכל ${esc(s.matches)} משחקי הליגה והפלייאוף של היום, ${esc(s.wins)} מהם ניצחונות.</p></div>
      <div class="ix-standout__stats">
        ${stat('הדירוג שלנו ביום (מתוך 10)', s.rating, dec1(s.rating))}
        ${s.stats.map((x) => stat(x.label, x.value, String(x.value))).join('')}
      </div>
      ${s.praise ? `<blockquote class="ix-quote ix-standout__text"><p>${esc(cut(s.praise, 240))}</p><cite>${esc(I.coach.byline)}</cite></blockquote>` : ''}
    </article>`;
  }

  /* ---------------- status: clock + last EA sync ---------------- */
  const CLOCK_FMT = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Asia/Jerusalem' });
  function renderStatus(I) {
    const status = $('.ix-status');
    let clock = $('[data-clock]') || $('.ix-clock') || $('.ix-status__clock');
    let sync = $('[data-sync]') || $('.ix-sync') || $('.ix-status__sync');
    if (status && !sync) { sync = document.createElement('span'); sync.className = 'ix-status__sync'; status.appendChild(sync); }
    if (status && !clock) { clock = document.createElement('time'); clock.className = 'ix-status__clock'; status.appendChild(clock); }
    const tick = () => { if (clock) { clock.textContent = CLOCK_FMT.format(new Date()); clock.setAttribute('dir', 'ltr'); } };
    const syncText = () => {
      if (!sync) return;
      sync.textContent = I.fetchedTs ? HB.timeAgo(I.fetchedTs) : '—';
      if (I.fetchedText) sync.title = `משיכה אחרונה מ-EA: ${I.fetchedText}`;
    };
    tick(); syncText();
    setInterval(tick, 1000);
    setInterval(syncText, 30000);
  }

  /* Images that fail leave a monogram, not a broken icon (CSP forbids inline onerror). */
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.dataset.name) return;
    const span = document.createElement('span');
    span.className = `${img.className} is-mono`;
    span.setAttribute('aria-hidden', 'true');
    span.lang = 'en';
    span.textContent = monogram(img.dataset.name);
    img.replaceWith(span);
  }, true);

  let rendered = false;
  function render() {
    if (rendered) return;
    const I = window.INTEL;
    if (!I) return;
    rendered = true;
    if (I.empty) {
      $$('[data-widget] .ix-widget__body').forEach((b) => { b.textContent = 'אין נתונים להצגה.'; });
    } else {
      const steps = [renderStatus, renderKpi, renderTrend, renderFeed, renderInsight, renderPlayers, renderAlerts, renderStandout];
      steps.forEach((fn) => {
        try { fn(I); } catch (err) { if (window.console) console.warn(`widget ${fn.name} failed`, err); }
      });
    }
    if (!document.documentElement.classList.contains('ix-motion')) $$('.is-loading').forEach((el) => el.classList.remove('is-loading'));
    document.dispatchEvent(new CustomEvent('intel:rendered', { detail: { intel: I } }));
  }
  const whenReady = () => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', render, { once: true }) : render());
  if (window.INTEL) whenReady();
  else document.addEventListener('intel:data', whenReady, { once: true });
})();
