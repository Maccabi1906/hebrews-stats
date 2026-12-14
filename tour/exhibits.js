/*
 * The Hebrews data museum (tour/): the data layer and the readable overlay, in the "Hebrews Intelligence" language.
 * Computes everything from the same data and helpers as the live site (js/model.js, js/performance.js),
 * sets window.MUSEUM for scene.js and director.js, renders the five .hall sections and dispatches museum:data.
 * Every piece of data text goes through HB.esc. Nothing here needs WebGL.
 */
(function () {
  'use strict';
  const HB = window.HB;
  const { esc, fmt, posLabel, MATCH_TYPES } = HB;
  const SUMS = window.HEBREWS_SUMMARIES || {};
  const $ = (sel, root = document) => root.querySelector(sel);

  const RESULT = { W: 'win', D: 'draw', L: 'loss' };
  const RESULT_HE = { win: 'ניצחון', draw: 'תיקו', loss: 'הפסד' };
  const dec1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
  const MONTH_FMT = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const dayLabel = (key) => MONTH_FMT.format(new Date(`${key}T12:00:00Z`));
  const TIME_FMT = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
  const timeOf = (ts) => TIME_FMT.format(new Date(ts * 1000));
  const cut = (text, max) => {
    const t = String(text || '');
    if (t.length <= max) return t;
    const sp = t.lastIndexOf(' ', max);
    return `${t.slice(0, sp > 0 ? sp : max)}…`;
  };
  /* util.js paths are relative to the site root; tour/ is one folder down. */
  const avatarUrl = (tag) => {
    const m = /src="([^"]+)"/.exec(HB.avatarHtml(tag) || '');
    return m ? `../${m[1]}` : null;
  };
  const monogram = (name) => {
    const parts = String(name).replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    const first = (w) => [...w][0];
    return (parts.length > 1 ? first(parts[0]) + first(parts[parts.length - 1]) : [...(parts[0] || '?')].slice(0, 2).join('')).toUpperCase();
  };
  const COACH_BYLINE = 'נכתב על ידי Claude בדמות המאמן';

  /* ---------------- data ---------------- */

  /* [label, value of a playerPeriod row, digits]: our numbers per saved league and playoff match. */
  const ratio = (a, b) => (b ? a / b : null);
  const METERS = [
    ['שערים למשחק', (r) => ratio(r.totals.goals, r.games), 2],
    ['בישולים למשחק', (r) => ratio(r.totals.assists, r.games), 2],
    ['כדורי עומק למשחק', (r) => ratio(r.totals.throughBalls, r.games), 1],
    ['תיקולים וחטיפות למשחק', (r) => ratio(r.totals.tacklesWon + r.totals.interceptions, r.games), 1],
  ];

  function barsFor(row, pool) {
    if (!row) return [];
    return METERS.map(([label, get, digits]) => {
      const mine = get(row);
      const values = pool.map(get).filter((v) => v !== null);
      if (mine === null || !values.length) return null;
      const avgRaw = values.reduce((s, v) => s + v, 0) / values.length;
      const top = Math.max(...values, mine, 0.0001);
      return {
        label, v: mine / top, avg: avgRaw / top,
        value: mine.toFixed(digits), avgValue: avgRaw.toFixed(digits),
      };
    }).filter(Boolean);
  }

  function buildSquadExhibits(squad, rated) {
    const rows = new Map(HB.playerPeriod(rated).map((r) => [r.name, r]));
    const pool = [...rows.values()];
    /* Avatar players first (all 7 appear), then the rest; within each, by saved matches, then career matches. */
    const ordered = [...squad].sort((a, b) => Number(!!avatarUrl(b.tag)) - Number(!!avatarUrl(a.tag))
      || (rows.get(b.tag)?.games || 0) - (rows.get(a.tag)?.games || 0) || b.games - a.games);
    return ordered.map((p) => {
      const row = rows.get(p.tag) || null;
      const rating = row ? HB.toRating(row.index) : null;
      const name = p.proName || HB.displayName(p.tag) || p.tag;
      const conv = row?.efficiency?.shotConversion;
      const stats = row
        ? [
          { label: 'שערים בליגה ובפלייאוף', value: fmt(row.totals.goals) },
          { label: 'בישולים בליגה ובפלייאוף', value: fmt(row.totals.assists) },
          { label: 'ניצול מצבים (שערים מתוך בעיטות)', value: conv === null || conv === undefined ? '—' : `${conv}%` },
        ]
        : [
          { label: 'משחקים בקריירה במועדון (EA)', value: fmt(p.games) },
          { label: 'שערים בקריירה במועדון (EA)', value: fmt(p.goals) },
          { label: 'בישולים בקריירה במועדון (EA)', value: fmt(p.assists) },
        ];
      return {
        tag: p.tag,
        name,
        callName: HB.CALL_NAMES[p.tag] || null,
        pos: posLabel(row?.pos || p.pos),
        rating,
        ratingText: rating === null ? '—' : dec1(rating),
        games: row ? row.games : 0,
        careerGames: p.games,
        avatar: avatarUrl(p.tag),
        monogram: monogram(name),
        stats,
        bars: barsFor(row, pool),
      };
    });
  }

  function buildDay(matches) {
    if (!matches.length) return null;
    const key = matches[0].day;
    const list = matches.filter((m) => m.day === key).reverse(); /* in the order they were played */
    const ms = SUMS.matches || {};
    const out = list.map((m) => ({
      id: m.id,
      our: m.gf,
      opp: m.ga,
      oppName: m.opponent.name,
      result: RESULT[m.result],
      headline: ms[m.id]?.headline || '',
      type: MATCH_TYPES.find((t) => t.key === m.type)?.label || '',
      time: timeOf(m.timestamp),
      players: { us: m.ourPlayers.length, them: m.oppPlayers.length },
    }));
    const n = (r) => out.filter((m) => m.result === r).length;
    return {
      key, label: dayLabel(key), matches: out,
      record: { win: n('win'), draw: n('draw'), loss: n('loss') },
      goalsFor: out.reduce((s, m) => s + m.our, 0),
      goalsAgainst: out.reduce((s, m) => s + m.opp, 0),
      list,
    };
  }

  function buildStandout(list, squad) {
    const award = HB.buildAwards(HB.competitive(list)).days[0];
    if (!award) return { none: 'friendly', text: 'ביום הזה שוחקו רק משחקי ידידות, והם לא נכנסים לדירוג.' };
    if (!award.winner) {
      return {
        none: award.reason || 'none',
        text: award.reason === 'few-matches'
          ? `שיחקנו ${fmt(award.matches)} משחקי ליגה ופלייאוף. מצטיין היום נבחר רק ביום עם ${fmt(award.minMatches)} משחקים ומעלה.`
          : `אף שחקן לא שיחק לפחות בחצי מ-${fmt(award.matches)} המשחקים, ומצטיין היום חייב לשחק לפחות בחצי ממשחקי היום.`,
      };
    }
    const w = award.winner;
    const p = squad.find((x) => x.tag === w.name);
    const name = p?.proName || HB.displayName(w.name);
    const rating = HB.toRating(w.weighted ?? w.index);
    const t = w.totals;
    const praise = (SUMS.standouts || {})[`day:${award.key}`]?.praise || '';
    return {
      tag: w.name,
      name,
      callName: HB.CALL_NAMES[w.name] || null,
      pos: posLabel(w.pos),
      avatar: avatarUrl(w.name),
      monogram: monogram(name),
      rating,
      ratingText: dec1(rating),
      matches: award.matches,
      games: w.games,
      wins: w.wins,
      stats: [
        { label: 'שערים ביום', value: fmt(t.goals) },
        { label: 'בישולים ביום', value: fmt(t.assists) },
        { label: 'כדורי עומק ביום', value: fmt(t.throughBalls) },
      ],
      why: praise || `שיחק ב-${fmt(w.games)} מתוך ${fmt(award.matches)} משחקי הליגה והפלייאוף של היום, ${fmt(w.wins)} מהם ניצחונות.`,
      praiseByCoach: !!praise,
    };
  }

  function buildCoach(matches) {
    const days = SUMS.days || {};
    const dayKey = Object.keys(days).sort().pop();
    const base = { name: HB.COACH.name, avatar: `../${HB.COACH.avatar}`, byline: COACH_BYLINE };
    if (dayKey) {
      const d = days[dayKey];
      return { ...base, source: `סיכום יום · ${dayLabel(dayKey)}`, headline: d.headline || '', text: d.team || '', keep: d.keep || '', fix: d.fix || '' };
    }
    const m = matches.find((x) => (SUMS.matches || {})[x.id]);
    if (m) {
      const s = SUMS.matches[m.id];
      return { ...base, source: `סיכום משחק · ${HB.formatDate(m.timestamp)}`, headline: s.headline || '', text: s.why || '', keep: s.keep || '', fix: s.fix || '' };
    }
    return { ...base, source: 'אין עדיין סיכום', headline: '', text: 'המאמן עוד לא כתב סיכום.', keep: '', fix: '' };
  }

  /* ---------------- DOM ---------------- */
  /* "Hebrews Intelligence" language (css/ix-tokens.css): HUD heads, widget panels, KPI tiles, meters.
     Markers for director.js: [data-peek] ends the part a phone sheet shows when it is closed. */

  const pad2 = (n) => String(n).padStart(2, '0');
  const TONE = { win: 'win', draw: 'draw', loss: 'loss' };

  const hallHead = (i, label, title, lede) => `<header class="hall__head hud">
      <p class="hud__bar">
        <span class="hud__idx mono" dir="ltr" aria-hidden="true">${pad2(i)}<span class="hud__of">/04</span></span>
        <span class="hud__label">${esc(label)}</span>
        <span class="hud__live" aria-hidden="true"><i class="hud__dot"></i>בתצוגה</span>
      </p>
      <h2 class="hall__title" id="hall-${i}-title">${esc(title)}</h2>
      ${lede ? `<p class="hall__lede">${lede}</p>` : ''}
    </header>`;

  /* the way on: one button at the end of each hall, it flies the camera to the next hall (director.js [data-next]) */
  const NEXT_NAMES = ['יום המשחקים', 'הסגל', 'חדר הגביעים', 'חדר המאמן']; // the rooms, as on the map rail
  const nextHall = (i) => (i < 4 ? `<a class="hall__next" href="#hall-${i + 1}" data-next="${i + 1}">
      <span class="hall__next-k">לאולם הבא</span>
      <span class="hall__next-n"><span class="mono" dir="ltr" aria-hidden="true">${pad2(i + 1)}</span> ${esc(NEXT_NAMES[i])}</span>
      <span class="hall__next-arrow" aria-hidden="true">←</span>
    </a>` : '');

  /* widget head: title, optional mono code and meta on the far side */
  const wHead = (id, title, meta = '', code = '') => `<div class="w-head">
      <h3 class="w-head__title" id="${id}">${esc(title)}</h3>
      ${code ? `<span class="w-head__code mono" dir="ltr" aria-hidden="true">${esc(code)}</span>` : ''}
      ${meta ? `<span class="w-head__meta">${meta}</span>` : ''}
    </div>`;

  const kpi = (label, valueHtml, { tone = '', sub = '', extra = '' } = {}) => `<div class="kpi${tone ? ` kpi--${tone}` : ''}">
      <dt class="kpi__label">${esc(label)}</dt>
      <dd class="kpi__value">${valueHtml}</dd>
      ${sub ? `<dd class="kpi__sub">${sub}</dd>` : ''}
      ${extra}
    </div>`;

  /* avatar in a holographic frame (css/ix-moments.css .ixm-holo, re-made for the museum) */
  const holo = (avatar, mono, size, tone = 'cyan') => `<span class="holo holo--${tone}" style="--s:${size}px" aria-hidden="true">
      <span class="holo__frame">
        ${avatar
    ? `<img class="holo__img" src="${esc(avatar)}" width="256" height="256" alt="" loading="lazy" decoding="async">`
    : `<span class="holo__img portrait--mono" lang="en">${esc(mono)}</span>`}
        <i class="holo__tint"></i><i class="holo__scan"></i><i class="holo__sweep"></i>
      </span>
      <i class="holo__base"></i>
    </span>`;

  /* our 1-10 rating as a 270 degree gauge; the arc length is the rating out of 10 */
  const ARC = 75; /* pathLength 100, 3/4 of the circle */
  const gauge = (text, rating, label, size = 'md') => {
    if (rating === null || rating === undefined || text === '—') {
      return `<div class="gauge gauge--${size} is-empty"><span class="gauge__value mono">—</span><span class="gauge__label">${esc(label)}: אין עדיין</span></div>`;
    }
    const g = Math.max(0, Math.min(1, rating / 10));
    const tone = rating >= 7.5 ? 'lime' : 'cyan';
    return `<div class="gauge gauge--${size} gauge--${tone}" role="img" aria-label="${esc(`${label}: ${text} מתוך 10`)}">
        <svg class="gauge__svg" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
          <circle class="gauge__track" cx="32" cy="32" r="27" pathLength="100"></circle>
          <circle class="gauge__fill" cx="32" cy="32" r="27" pathLength="100" style="--off:${(ARC - ARC * g).toFixed(2)}"></circle>
        </svg>
        <span class="gauge__value mono" aria-hidden="true">${esc(text)}</span>
        <span class="gauge__of" aria-hidden="true">מתוך 10</span>
        <span class="gauge__label" aria-hidden="true">${esc(label)}</span>
      </div>`;
  };

  const statTiles = (stats) => `<dl class="tiles">${stats.map((s) => `<div class="tile">
      <dt class="tile__label">${esc(s.label)}</dt>
      <dd class="tile__value mono" dir="ltr">${esc(s.value)}</dd>
    </div>`).join('')}</dl>`;

  /* win / draw / loss as one stacked bar (lime / neutral / red) */
  const wdlBar = (w, d, l) => {
    const total = w + d + l;
    if (!total) return '';
    const seg = (n, t) => (n ? `<i class="wdl__seg wdl__seg--${t}" style="flex-grow:${n}"></i>` : '');
    return `<span class="wdl" role="img" aria-label="${esc(`${w} ניצחונות, ${d} תיקו, ${l} הפסדים`)}">${seg(w, 'win')}${seg(d, 'draw')}${seg(l, 'loss')}</span>`;
  };
  const meter = (v, tone = 'cyan', aria = '') => `<span class="meter meter--${tone}"${aria ? ` role="img" aria-label="${esc(aria)}"` : ' aria-hidden="true"'}><i class="meter__fill" style="--v:${Math.max(0, Math.min(1, v)).toFixed(3)}"></i></span>`;

  function renderEntrance(M) {
    const c = M.club;
    const winPct = c.games ? Math.round((c.wins / c.games) * 100) : 0;
    const updated = c.fetchedAt ? HB.timeAgo(Date.parse(c.fetchedAt) / 1000) : '';
    $('#hall-0 .hall__stage').innerHTML = `
      <header class="hall__head hud hall__head--entrance">
        <p class="hud__bar">
          <span class="hud__idx mono" dir="ltr" aria-hidden="true">00<span class="hud__of">/04</span></span>
          <span class="hud__label">הכניסה</span>
          <span class="hud__live" aria-hidden="true"><i class="hud__dot"></i>בתצוגה</span>
        </p>
        <h1 class="entrance__club" id="hall-0-title" lang="en">${esc(c.name)}</h1>
        <p class="entrance__sub">מוזיאון הנתונים של <bdi lang="en">${esc(c.name)}</bdi>: ארבעה אולמות, כל המספרים אמיתיים.</p>
      </header>
      <aside class="hall__panel panel panel--readouts" aria-labelledby="club-panel-h">
        ${wHead('club-panel-h', 'נתוני המועדון', updated ? `<span class="live-dot" aria-hidden="true"></span>עודכן ${esc(updated)}` : '', 'EA')}
        <dl class="kpis kpis--2">
          ${kpi('דירוג כישורים של EA', `<span class="mono">${esc(fmt(c.skillRating))}</span>`, { tone: 'cyan' })}
          ${kpi('ליגה נוכחית', esc(c.divisionLabel))}
          ${kpi('מאזן: ניצחונות, תיקו, הפסדים', `<span class="mono" dir="ltr"><span class="t-win">${esc(c.wins)}</span>–<span class="t-draw">${esc(c.ties)}</span>–<span class="t-loss">${esc(c.losses)}</span></span>`, { extra: wdlBar(c.wins, c.ties, c.losses) })}
          ${kpi('אחוז ניצחונות מתוך המשחקים', `<span class="mono" dir="ltr">${winPct}%</span>`, { tone: 'lime', extra: meter(winPct / 100, 'lime') })}
        </dl>
        <p class="panel__foot">נתוני EA על כל <span class="mono">${esc(fmt(c.games))}</span> המשחקים של המועדון</p>
      </aside>
      ${nextHall(0)}
      <p class="entrance__hint" id="entrance-hint" data-scroll-hint><span class="entrance__hint-line" aria-hidden="true"></span>גללו כדי להיכנס, או בחרו אולם במפה</p>`;
  }

  /* one column per match: our goals up, theirs down, coloured by result */
  function dayChart(d) {
    const top = Math.max(1, ...d.matches.map((m) => Math.max(m.our, m.opp)));
    return `<figure class="daychart" aria-labelledby="daychart-cap">
        <ol class="daychart__cols">
          ${d.matches.map((m, i) => `<li class="daychart__col is-${TONE[m.result]}" data-index="${i}" aria-label="${esc(`משחק ${i + 1}: ${RESULT_HE[m.result]} ${m.our}–${m.opp} מול ${m.oppName}`)}">
            <span class="daychart__half daychart__half--us"><i style="--h:${(m.our / top).toFixed(3)}"></i></span>
            <span class="daychart__half daychart__half--them"><i style="--h:${(m.opp / top).toFixed(3)}"></i></span>
            <span class="daychart__score mono" dir="ltr" aria-hidden="true">${m.our}–${m.opp}</span>
          </li>`).join('')}
        </ol>
        <figcaption class="daychart__cap" id="daychart-cap">השערים בכל משחק לפי הסדר: למעלה שלנו, למטה של היריבה</figcaption>
      </figure>`;
  }

  function renderMatchDay(M) {
    const d = M.day;
    const stage = $('#hall-1 .hall__stage');
    if (!d) { stage.innerHTML = `${hallHead(1, 'אולם 1', 'יום המשחקים', 'עדיין אין משחקים שמורים.')}`; return; }
    const r = d.record;
    const lede = `${esc(d.label)} · <b class="mono">${fmt(d.matches.length)}</b> משחקים, מאזן <b class="mono t-win">${fmt(r.win)}</b> ניצחונות. כל עמוד הוא משחק, והגובה שלו הוא השערים שכבשנו.`;
    stage.innerHTML = `${hallHead(1, 'אולם 1', 'יום המשחקים', lede)}
      <aside class="hall__panel panel" aria-labelledby="day-panel-h">
        ${wHead('day-panel-h', 'המשחקים של היום', esc(d.label))}
        <dl class="kpis kpis--4" data-peek>
          ${kpi('ניצחונות', `<span class="mono">${fmt(r.win)}</span>`, { tone: 'win' })}
          ${kpi('תיקו', `<span class="mono">${fmt(r.draw)}</span>`, { tone: 'draw' })}
          ${kpi('הפסדים', `<span class="mono">${fmt(r.loss)}</span>`, { tone: 'loss' })}
          ${kpi('שערים: שלנו מול שלהם', `<span class="mono" dir="ltr">${fmt(d.goalsFor)}–${fmt(d.goalsAgainst)}</span>`)}
        </dl>
        ${dayChart(d)}
        <h4 class="list-head">משחק אחרי משחק</h4>
        <ol class="match-list">
          ${d.matches.map((m, i) => `<li class="match is-${m.result}" data-index="${i}" data-match-id="${esc(m.id)}">
            <span class="match__n mono" aria-hidden="true">${pad2(i + 1)}</span>
            <span class="match__body">
              <span class="match__opp">מול <bdi lang="en">${esc(m.oppName)}</bdi></span>
              <span class="match__meta">${esc(m.type)} · בשעה <span class="mono">${esc(m.time)}</span> · <span class="mono">${fmt(m.players.us)}</span> שחקנים שלנו מול <span class="mono">${fmt(m.players.them)}</span></span>
              ${m.headline ? `<span class="match__headline">${esc(m.headline)}</span>` : ''}
            </span>
            <span class="match__end">
              <b class="match__score mono" dir="ltr">${m.our}–${m.opp}</b>
              <span class="match__result">${RESULT_HE[m.result]}</span>
            </span>
          </li>`).join('')}
        </ol>
        <p class="panel__foot">הכותרות של כל משחק: ${esc(M.coach.name)}. ${COACH_BYLINE}</p>
      </aside>
      ${nextHall(1)}`;
  }

  function renderSquad(M) {
    const rated = M.squad.filter((p) => p.rating !== null).length;
    const lede = `<b class="mono">${fmt(M.squad.length)}</b> שחקנים. הדירוג שלנו (מ-1 עד 10) הוא הממוצע שלו במשחקי ליגה ופלייאוף. לחצו על שחקן.`;
    $('#hall-2 .hall__stage').innerHTML = `${hallHead(2, 'אולם 2', 'הסגל', lede)}
      <aside class="hall__panel panel panel--squad" aria-labelledby="squad-panel-h">
        ${wHead('squad-panel-h', 'תיקי השחקנים', `<span class="mono">${fmt(rated)}</span> מתוך <span class="mono">${fmt(M.squad.length)}</span> עם דירוג שלנו`)}
        <ul class="roster" role="list" aria-label="בחירת שחקן">
          ${M.squad.map((p) => `<li><button class="roster__chip" type="button" data-tag="${esc(p.tag)}" data-select="${esc(p.tag)}" aria-pressed="false">
            ${p.avatar
    ? `<img class="roster__img" src="${esc(p.avatar)}" width="256" height="256" alt="" loading="lazy" decoding="async">`
    : `<span class="roster__img portrait--mono" aria-hidden="true" lang="en">${esc(p.monogram)}</span>`}
            <span class="roster__name"><bdi lang="en">${esc(p.name)}</bdi></span>
            <span class="roster__rating"><span class="mono">${esc(p.ratingText)}</span>${p.rating === null ? '' : meter(p.rating / 10, p.rating >= 7.5 ? 'lime' : 'cyan')}</span>
          </button></li>`).join('')}
        </ul>
        <div class="dossier" id="dossier" data-dossier aria-live="polite"></div>
        <p class="panel__foot">הדירוג שלנו נספר רק ממשחקי ליגה ופלייאוף. משחקי ידידות לא נספרים.</p>
      </aside>
      ${nextHall(2)}`;
    $('#hall-2').addEventListener('click', (e) => {
      const btn = e.target.closest('.roster__chip');
      if (!btn) return;
      const tag = btn.dataset.tag;
      renderDossier(tag);
      document.dispatchEvent(new CustomEvent('museum:select', { detail: { tag, source: 'overlay' } }));
    });
    renderDossier(M.squad[0]?.tag);
  }

  /** Fills #dossier with one player's file. Exposed as window.MUSEUM_UI.renderDossier for director.js. */
  function renderDossier(tag) {
    const M = window.MUSEUM;
    const root = $('#dossier');
    if (!M || !root) return;
    const idx = Math.max(0, M.squad.findIndex((x) => x.tag === tag));
    const p = M.squad[idx];
    if (!p) { root.innerHTML = ''; return; }
    document.querySelectorAll('.roster__chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tag === p.tag)));
    const chip = document.querySelector(`.roster__chip[data-tag="${CSS.escape(p.tag)}"]`);
    const list = chip && chip.closest('.roster');
    if (list && list.scrollWidth > list.clientWidth + 2) {
      /* keep the picked chip in view inside the carousel only (never scrolls the page) */
      const c = chip.getBoundingClientRect(); const l = list.getBoundingClientRect();
      if (c.left < l.left || c.right > l.right) list.scrollBy({ left: c.left - l.left - (l.width - c.width) / 2, behavior: 'smooth' });
    }
    const was = root.dataset.tag;
    root.dataset.tag = p.tag;
    const bars = p.bars.length
      ? `<h4 class="list-head">מול ממוצע הקבוצה, למשחק</h4>
      <ul class="cmp" aria-label="השוואה לממוצע הקבוצה, למשחק">${p.bars.map((b) => {
        const desc = `${b.label}: ${b.value}, ממוצע הקבוצה ${b.avgValue}`;
        return `<li class="cmp__row ${b.v >= b.avg ? 'is-above' : 'is-below'}">
          <span class="cmp__label">${esc(b.label)}</span>
          <span class="cmp__vals"><b class="cmp__value mono" dir="ltr">${esc(b.value)}</b><span class="cmp__avg">ממוצע <span class="mono" dir="ltr">${esc(b.avgValue)}</span></span></span>
          <span class="cmp__track" role="img" aria-label="${esc(desc)}"><i class="cmp__fill" style="--v:${b.v.toFixed(3)}"></i><i class="cmp__tick" style="--avg:${b.avg.toFixed(3)}"></i></span>
        </li>`;
      }).join('')}</ul>
      <p class="legend"><i class="legend__sw legend__sw--above"></i>מעל הממוצע <i class="legend__sw legend__sw--below"></i>מתחת לממוצע <i class="legend__sw legend__sw--tick"></i>ממוצע הקבוצה</p>`
      : '<p class="dossier__note">אין לו עדיין משחקי ליגה או פלייאוף שמורים, ולכן אין לו דירוג שלנו. המספרים כאן הם נתוני EA לקריירה במועדון.</p>';
    root.innerHTML = `<article class="card${was && was !== p.tag ? ' is-swap' : ''}" aria-label="${esc(`התיק של ${p.name}`)}">
        <div class="card__head" data-peek>
          ${holo(p.avatar, p.monogram, 76)}
          <div class="card__id">
            <p class="card__eyebrow mono" dir="ltr" aria-hidden="true">${pad2(idx + 1)} / ${pad2(M.squad.length)}</p>
            <p class="card__name"><bdi lang="en">${esc(p.name)}</bdi></p>
            <p class="card__meta"><span class="pos-pill">${esc(p.pos)}</span>${p.callName ? `<span>${esc(p.callName)}</span>` : ''}${p.games ? `<span><span class="mono">${fmt(p.games)}</span> משחקים שמורים</span>` : ''}</p>
          </div>
          ${gauge(p.ratingText, p.rating, 'הדירוג שלנו')}
        </div>
        <div class="card__nav">
          <button class="card__step" type="button" data-dossier-prev aria-label="השחקן הקודם"><span aria-hidden="true">→</span> הקודם</button>
          <button class="card__step" type="button" data-dossier-next aria-label="השחקן הבא">הבא <span aria-hidden="true">←</span></button>
        </div>
        ${statTiles(p.stats)}
        ${bars}
      </article>`;
  }

  function renderTrophy(M) {
    const s = M.standout;
    const stage = $('#hall-3 .hall__stage');
    const lede = M.day ? `${esc(M.day.label)} · נבחר רק ביום עם יותר מ-<b class="mono">5</b> משחקים, ורק מבין מי ששיחק לפחות בחצי מהם.` : '';
    if (!s || s.none) {
      stage.innerHTML = `${hallHead(3, 'אולם 3', 'מצטיין היום', lede)}
        <aside class="hall__panel panel" aria-labelledby="standout-none">
          ${wHead('standout-none', 'לא היה מצטיין ביום הזה')}
          <p class="panel__text" data-peek>${esc(s?.text || '')}</p>
        </aside>
        ${nextHall(3)}`;
      return;
    }
    stage.innerHTML = `${hallHead(3, 'אולם 3', 'מצטיין היום', lede)}
      <aside class="hall__panel panel panel--standout" aria-labelledby="standout-name">
        ${wHead('standout-h', 'מצטיין היום', M.day ? esc(M.day.label) : '')}
        <div class="card__head" data-peek>
          ${holo(s.avatar, s.monogram, 84, 'lime')}
          <div class="card__id">
            <p class="badge"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 4h10v3a5 5 0 0 1-10 0V4zM7 6H4.5a2.5 2.5 0 0 0 3 3M17 6h2.5a2.5 2.5 0 0 1-3 3M12 12v4M8.5 20h7M10 16h4l.6 4H9.4z"/></svg>מצטיין היום</p>
            <p class="card__name" id="standout-name"><bdi lang="en">${esc(s.name)}</bdi></p>
            <p class="card__meta"><span class="pos-pill">${esc(s.pos)}</span>${s.callName ? `<span>${esc(s.callName)}</span>` : ''}</p>
          </div>
          ${gauge(s.ratingText, s.rating, 'הדירוג שלנו ביום')}
        </div>
        ${statTiles(s.stats)}
        <blockquote class="quote">
          <p>${esc(cut(s.why, 300))}</p>
          ${s.praiseByCoach ? `<footer>${esc(M.coach.name)} · ${COACH_BYLINE}</footer>` : ''}
        </blockquote>
        <p class="panel__foot">שיחק ב-<span class="mono">${fmt(s.games)}</span> מתוך <span class="mono">${fmt(s.matches)}</span> משחקי הליגה והפלייאוף של היום, <span class="mono">${fmt(s.wins)}</span> מהם ניצחונות.</p>
      </aside>
      ${nextHall(3)}`;
  }

  function renderCoach(M) {
    const c = M.coach;
    $('#hall-4 .hall__stage').innerHTML = `${hallHead(4, 'אולם 4', 'דברי המאמן', `${esc(c.name)} מדבר אל הקבוצה${c.keep || c.fix ? ': מה לשמר ומה לתקן' : ''}.`)}
      <aside class="hall__panel panel panel--coach" aria-labelledby="coach-headline">
        ${wHead('coach-panel-h', 'חדר המאמן', 'הסיכום האחרון')}
        <div class="coach__head" data-peek>
          ${holo(c.avatar, 'AN', 60)}
          <div class="card__id">
            <p class="card__name card__name--he">${esc(c.name)}</p>
            <p class="card__meta"><span class="pos-pill">המאמן</span><span>${esc(c.source)}</span></p>
          </div>
        </div>
        ${c.headline ? `<p class="coach__headline" id="coach-headline" data-peek>${esc(c.headline)}</p>` : '<p class="visually-hidden" id="coach-headline">דברי המאמן</p>'}
        <p class="coach__text">${esc(cut(c.text, 460))}</p>
        ${c.keep || c.fix ? `<dl class="coach__keys">
          ${c.keep ? `<div class="coach__key coach__key--keep"><dt>לשמר</dt><dd>${esc(c.keep)}</dd></div>` : ''}
          ${c.fix ? `<div class="coach__key coach__key--fix"><dt>לתקן</dt><dd>${esc(c.fix)}</dd></div>` : ''}
        </dl>` : ''}
        <p class="coach__byline"><span class="coach__sig" aria-hidden="true"></span>${COACH_BYLINE}</p>
        <div class="exit">
          <p class="exit__label">סוף הסיור</p>
          <a class="exit__link" href="../#home">חזרה לאתר <span aria-hidden="true">←</span></a>
        </div>
      </aside>`;
  }

  /* An image that fails leaves no broken icon: portraits fall back to a monogram (CSP forbids inline onerror). */
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.closest('#tour')) return;
    const span = document.createElement('span');
    span.className = `${img.className} portrait--mono`;
    span.setAttribute('aria-hidden', 'true');
    span.textContent = '·';
    img.replaceWith(span);
  }, true);

  function init() {
    const data = window.HEBREWS_DATA;
    if (!data || !data.clubId) {
      $('#hall-0 .hall__stage').innerHTML = '<p class="panel">אין נתונים להצגה.</p>';
      return;
    }
    const clubRaw = HB.buildClub(data);
    const matches = HB.buildMatches(data);
    const squadRaw = HB.buildSquad(data, HB.aggregateRecent(matches));
    HB.setDisplayNames(squadRaw);
    const rated = HB.competitive(matches);
    const div = HB.num(clubRaw.season?.currentDivision);
    const dayFull = buildDay(matches);
    const squad = buildSquadExhibits(squadRaw, rated);
    const { list: dayList, ...day } = dayFull || { list: [] };

    window.MUSEUM = {
      club: {
        name: clubRaw.name || 'The Hebrews',
        clubId: clubRaw.clubId,
        crest: '../assets/crest.webp',
        skillRating: clubRaw.skillRating,
        division: div || null,
        divisionLabel: div ? HB.divisionLabel(div) : '—',
        wins: clubRaw.wins, ties: clubRaw.ties, losses: clubRaw.losses, games: clubRaw.games,
        goals: clubRaw.goals, goalsAgainst: clubRaw.goalsAgainst,
        fetchedAt: clubRaw.fetchedAt || null,
      },
      day: dayFull ? day : null,
      squad,
      standout: dayFull ? buildStandout(dayList, squadRaw) : null,
      coach: buildCoach(matches),
      halls: ['הכניסה', 'יום המשחקים', 'הסגל', 'חדר הגביע', 'חדר המאמן'],
    };
    window.MUSEUM_UI = { renderDossier };

    const M = window.MUSEUM;
    renderEntrance(M);
    renderMatchDay(M);
    renderSquad(M);
    renderTrophy(M);
    renderCoach(M);
    document.documentElement.classList.add('museum-ready');
    document.dispatchEvent(new CustomEvent('museum:data', { detail: M }));
  }

  init();
})();
