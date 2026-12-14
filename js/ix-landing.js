/*
 * Landing screen at the top of "סקירה" (owner, 2026-12-14: "מסך נחיתה" in the style of his example, in the
 * Hebrews Intelligence look). One screen that shows everything at a glance and leads into the full views:
 * banner, KPI row, last 10 results, team trend (10 / 20 / all), the coach's three readings, where on the pitch we
 * win and lose the ball, standouts, our place, latest matches and a performance meter.
 * Every number comes from window.IXHomeData.compute() (the same model as the dashboard below it) or from
 * js/performance.js and js/model.js. Nothing is invented: a reading with no data says so. EA has no league table
 * for our division, so "our place" shows the division, EA skill rating and the EA top-100 boards.
 */
(function () {
  'use strict';
  const ROOT_ID = 'ix-landing';
  const RANGES = [{ key: '10', label: '10 משחקים', n: 10 }, { key: '20', label: '20 משחקים', n: 20 }, { key: 'all', label: 'כל העונה', n: Infinity }];
  const RESULT = { W: { short: 'נ', cls: 'w', label: 'ניצחון' }, D: { short: 'ת', cls: 'd', label: 'תיקו' }, L: { short: 'ה', cls: 'l', label: 'הפסד' } };

  let root = null;
  let M = null;          /* IXHomeData.compute() */
  let chart = null;
  let range = '10';
  let pitchMode = 'won';

  const HB = () => window.HB;
  const esc = (s) => HB().esc(String(s ?? ''));
  const fmt1 = (n) => (n === null || n === undefined ? '—' : Number(n).toFixed(1));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
  const avatarUrl = (tag) => { const m = /src="([^"]+)"/.exec(HB().avatarHtml(tag) || ''); return m ? m[1] : null; };
  const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
  const IC = {
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>',
    ball: '<circle cx="12" cy="12" r="8"/><path d="M12 8l3 2.2-1.1 3.6h-3.8L9 10.2z"/><path d="M12 4v4M20 10.5l-5 -.3M16.8 18.5l-2.9-4.7M7.2 18.5l2.9-4.7M4 10.5l5-.3"/>',
    shield: '<path d="M12 3.5l7 2.5v5.5c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6z"/>',
    pulse: '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>',
    bars: '<path d="M5 20V11M10 20V6M15 20v-8M20 20V9"/>',
    up: '<circle cx="12" cy="12" r="8.5"/><path d="M12 16V8M8.5 11.5L12 8l3.5 3.5"/>',
    warn: '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4M12 17v.01"/>',
    bulb: '<path d="M9 17h6M10 20h4"/><path d="M12 3.5a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V17h5v-.6c0-.8.4-1.5 1-2A6 6 0 0 0 12 3.5z"/>',
    star: '<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/>',
    cal: '<rect x="4" y="5.5" width="16" height="14" rx="1.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    pitch: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M12 5v14"/><circle cx="12" cy="12" r="2.5"/>',
    arrow: '<path d="M15 6l-6 6 6 6"/>',
  };

  /* A change against the period before, coloured by whether it is good for us. */
  function delta(d, unit = '', goodWhenUp = true) {
    if (d === null || d === undefined || Number.isNaN(d)) return '<span class="ixl-delta is-flat">אין השוואה</span>';
    if (Math.abs(d) < 0.05) return `<span class="ixl-delta is-flat">ללא שינוי</span>`;
    const good = goodWhenUp ? d > 0 : d < 0;
    const v = Number.isInteger(d) ? Math.abs(d) : Math.abs(d).toFixed(1);
    return `<span class="ixl-delta ${good ? 'is-good' : 'is-bad'}"><b aria-hidden="true">${d > 0 ? '▲' : '▼'}</b> <bdi dir="ltr">${d > 0 ? '+' : '−'}${v}${unit}</bdi></span>`;
  }

  /* ---------- data that the dashboard model does not already have ---------- */
  function extra() {
    const H = HB();
    const data = window.HEBREWS_DATA;
    const all = H.buildMatches(data);
    const comp = H.competitive(all);
    const club = H.buildClub(data);
    const last = comp.slice(0, 10);
    const prev = comp.slice(10, 20);
    const sum = (list, key) => list.reduce((s, m) => s + (m.ourTotals[key] || 0), 0);
    const zones = (list) => ({
      won: [sum(list, 'wonDef'), sum(list, 'wonMid'), sum(list, 'wonAtt')],
      lost: [sum(list, 'lostDef'), sum(list, 'lostMid'), sum(list, 'lostAtt')],
      n: list.length,
    });
    const meter = (list) => {
      const shots = sum(list, 'shots'); const goals = list.reduce((s, m) => s + m.gf, 0);
      const ok = sum(list, 'passOk'); const fail = sum(list, 'passFail');
      const won = sum(list, 'possessionWon'); const lost = sum(list, 'possessionLost');
      return { conv: pct(goals, shots), goals, shots, pass: pct(ok, ok + fail), ok, att: ok + fail, duel: pct(won, won + lost), won, lost, n: list.length };
    };
    const awards = H.buildAwards(comp);
    const st = H.buildStandings(data, club);
    const seasons = H.seasonInfo ? H.seasonInfo(data) : null;
    return { zones: zones(last), meterNow: meter(last), meterPrev: prev.length >= 5 ? meter(prev) : null, awards, st, club, seasons, all };
  }

  /* ---------- sections ---------- */
  function hero(X) {
    /* everyone with an avatar: players from our saved matches first, then squad members with no saved league/playoff match yet (AGATZI) */
    const squad = M.players.filter((p) => p.avatar);
    Object.keys(HB().CALL_NAMES).forEach((tag) => {
      if (squad.some((p) => p.tag === tag)) return;
      const url = avatarUrl(tag);
      if (url) squad.push({ tag, name: HB().displayName(tag), avatar: url });
    });
    const season = (X.seasons && X.seasons.current) || 3;
    return `<section class="ixl-hero" aria-label="The Hebrews">
      <div class="ixl-hero__bg" aria-hidden="true"></div>
      <div class="ixl-hero__brand">
        <div class="ixh-crest ixl-hero__crest3d"><img class="ixh-crest__img" src="assets/crest.webp" width="256" height="256" alt="סמל המועדון" decoding="async"></div>
        <div>
          <p class="ixl-hero__kicker" lang="en">HEBREWS / INTELLIGENCE</p>
          <h2 class="ixl-hero__name" lang="en">The Hebrews</h2>
          <p class="ixl-hero__sub">${esc(M.club.division)} · עונה ${season} · ${M.counts.competitive} משחקי ליגה ופלייאוף שמורים</p>
          <p class="ixl-hero__chips"><span class="ixl-chip"><i class="ixl-dot" aria-hidden="true"></i>מתעדכן אוטומטית</span>${M.fetchedText ? `<span class="ixl-chip">עדכון אחרון ${esc(M.fetchedText)}</span>` : ''}</p>
          ${Number.isFinite(M.club.games) ? `<p class="ixl-hero__career">בקריירה במועדון (נתוני EA): ${esc(HB().fmt(M.club.wins))} ניצחונות · ${esc(HB().fmt(M.club.ties))} תיקו · ${esc(HB().fmt(M.club.losses))} הפסדים · ${esc(HB().fmt(M.club.games))} משחקים</p>` : ''}
        </div>
      </div>
      <div class="ixl-hero__squad" aria-label="הסגל">
        ${squad.map((p, i) => `<a class="ixl-hero__p" style="--i:${i}" href="#player=${encodeURIComponent(p.tag)}" title="${esc(p.name)}"><img src="${p.avatar}" width="256" height="256" alt="${esc(p.name)}" loading="lazy"><span lang="en">${esc(p.name)}</span></a>`).join('')}
      </div>
    </section>`;
  }

  function kpis() {
    const k = M.kpi;
    /* every tile says what it counts (owner, 2026-12-14: "by how many matches?") */
    const P = k.period;
    const win = `${P.n} משחקים אחרונים${P.prevN ? ` · השינוי מול ${P.prevN} שלפניהם` : ''}`;
    const tile = (ic, value, unit, label, d, cls = '', scope = win) => `<div class="ixl-kpi ${cls}">
      <span class="ixl-kpi__ic">${icon(ic)}</span>
      <div><p class="ixl-kpi__v">${value}<small>${unit}</small></p><p class="ixl-kpi__l">${label}</p>${d}<p class="ixl-kpi__s">${esc(scope)}</p></div></div>`;
    const form = k.record.results.map((r, i) => {
      const m = M.matches.filter((x) => x.competitive)[k.record.results.length - 1 - i];
      return `<a class="ixl-form__r is-${RESULT[r].cls}" href="#match-${m ? m.id : ''}" data-open-match="${m ? m.id : ''}" title="${m ? `${RESULT[r].label} ${m.gf}–${m.ga} מול ${esc(m.opponent)}` : ''}">${RESULT[r].short}</a>`;
    }).join('');
    return `<p class="ixl-kpis__scope">${icon(IC.pulse)} המדדים הם ממוצע למשחק ב-${esc(P.label)}, והניצחונות באחוזים. החץ מראה את השינוי מול ${esc(P.prevLabel)}. דירוג EA הוא הדירוג הנוכחי שלהם, לא ממוצע.</p>
    <section class="ixl-kpis" aria-label="מדדים מרכזיים">
      ${tile(IC.trophy, k.winRate.value ?? '—', '%', 'ניצחונות', delta(k.winRate.delta, '%'))}
      ${tile(IC.ball, fmt1(k.goals.value), '', 'שערים למשחק', delta(k.goals.delta))}
      ${tile(IC.shield, fmt1(k.conceded.value), '', 'ספיגות למשחק', delta(k.conceded.delta, '', false))}
      ${tile(IC.pulse, fmt1(k.rating.value), '/10', 'הדירוג שלנו', delta(k.rating.delta))}
      ${tile(IC.bars, k.ea.skillRating || '—', '', 'דירוג EA', k.ea.change !== null ? delta(k.ea.change) : '', 'is-ea', `הדירוג הנוכחי של EA, לא ממוצע${k.ea.change !== null && k.ea.since ? ` · השינוי מאז ${k.ea.since}` : ''}`)}
      <div class="ixl-kpi ixl-form">
        <p class="ixl-form__h">${icon(IC.star)} ${k.record.n} המשחקים האחרונים</p>
        <div class="ixl-form__row" dir="ltr">${form}</div>
        <p class="ixl-form__sum">${k.record.w} ניצחונות · ${k.record.d} תיקו · ${k.record.l} הפסדים <span>(הישן משמאל)</span></p>
      </div>
    </section>`;
  }

  function trendCard() {
    return `<section class="ixl-card ixl-trend" aria-labelledby="ixl-trend-h">
      <header class="ixl-card__h"><h3 id="ixl-trend-h">${icon(IC.pulse)} מגמת הקבוצה</h3>
        <div class="ixl-seg" role="tablist" aria-label="תקופה">${RANGES.map((r) => `<button type="button" role="tab" data-range="${r.key}" aria-selected="${r.key === range}">${r.label}</button>`).join('')}</div>
      </header>
      <p class="ixl-trend__legend"><i aria-hidden="true"></i>הדירוג שלנו לקבוצה (ממוצע השחקנים, 1-10) · <span class="is-w">נ</span> <span class="is-d">ת</span> <span class="is-l">ה</span></p>
      <p class="ixl-trend__how">גררו את האצבע על הגרף כדי לעבור בין המשחקים, ולחצו על החלונית כדי לפתוח משחק.</p>
      <div class="ixl-trend__wrap"><div class="ixl-trend__chart" id="ixl-trend-chart" role="img" aria-label="גרף הדירוג שלנו לפי משחק"></div><i class="ixl-scrub__line" id="ixl-scrub-line" hidden></i><a class="ixl-scrub" id="ixl-scrub" href="#matches" hidden></a></div>
      <p class="ixl-trend__cap" id="ixl-trend-cap"></p>
    </section>`;
  }

  function insights(X) {
    const id = M.profile && M.profile.identity;
    const days = (window.HEBREWS_SUMMARIES || {}).days || {};
    const dayKey = Object.keys(days).sort().pop();
    const fix = dayKey ? days[dayKey].fix : '';
    const row = (cls, ic, title, text, src, kind = '') => `<li class="ixl-ins is-${cls}"${kind ? ` data-kind="${kind}"` : ''}>
      <span class="ixl-ins__ic">${icon(ic)}</span>
      <div><p class="ixl-ins__t">${title}</p><p class="ixl-ins__x">${text ? esc(text) : 'אין עדיין קריאה כזו מהמאמן.'}</p>${src ? `<p class="ixl-ins__s">${esc(src)}</p>` : ''}</div></li>`;
    const profSrc = M.profile ? `פרופיל המאמן · אחרי ${M.profile.matches} משחקים` : '';
    return `<section class="ixl-card ixl-insights" aria-labelledby="ixl-ins-h">
      <header class="ixl-card__h"><h3 id="ixl-ins-h">${icon(IC.bulb)} תובנות המאמן</h3><a class="ixl-more" href="#coach">לדברי המאמן ${icon(IC.arrow)}</a></header>
      <ul>
        ${row('good', IC.up, 'חוזקה מרכזית', id && id.strengths && id.strengths[0], profSrc, 'strength')}
        ${row('warn', IC.warn, 'נקודת תשומת לב', id && id.weaknesses && id.weaknesses[0], profSrc, 'weakness')}
        ${row('tip', IC.bulb, 'המלצה', fix, dayKey ? `לתקן · סיכום היום, ${HB().formatDate(Date.parse(`${dayKey}T12:00:00Z`) / 1000).split(',')[0]}` : '')}
      </ul>
      <p class="ixl-byline">${esc(M.coach.byline)}</p>
    </section>`;
  }

  function pitch(X) {
    const z = X.zones;
    const vals = z[pitchMode];
    const total = vals.reduce((s, v) => s + v, 0);
    const shares = vals.map((v) => pct(v, total) ?? 0);
    const max = Math.max(...shares, 1);
    const names = ['ליד השער שלנו', 'אמצע המגרש', 'בהתקפה'];
    const per = (v) => (z.n ? (v / z.n).toFixed(1) : '—');
    /* The pitch is drawn right to left: our goal on the right, we attack to the left. */
    return `<header class="ixl-card__h"><h3 id="ixl-pitch-h">${icon(IC.pitch)} איפה זה קורה במגרש</h3>
        <div class="ixl-seg" role="tablist" aria-label="מה להציג">
          <button type="button" role="tab" data-pitch="won" aria-selected="${pitchMode === 'won'}">זכיות בכדור</button>
          <button type="button" role="tab" data-pitch="lost" aria-selected="${pitchMode === 'lost'}">איבודים</button>
        </div></header>
      <div class="ixl-pitch is-${pitchMode}" role="img" aria-label="${pitchMode === 'won' ? 'זכיות בכדור' : 'איבודים'} לפי אזור: ${names.map((n, i) => `${n} ${shares[i]}%`).join(', ')}">
        <span class="ixl-pitch__goal is-ours" aria-hidden="true"></span><span class="ixl-pitch__goal" aria-hidden="true"></span>
        ${shares.map((s, i) => `<div class="ixl-pitch__z" style="--a:${(0.12 + 0.6 * (s / max)).toFixed(2)}"><b>${s}%</b><span>${names[i]}</span><small>${per(vals[i])} למשחק</small></div>`).join('')}
        <span class="ixl-pitch__dir" aria-hidden="true">כיוון ההתקפה שלנו ←</span>
      </div>
      <p class="ixl-note">${pitchMode === 'won' ? 'זכיות בכדור' : 'איבודי כדור'} של הקבוצה ב-${z.n} משחקי הליגה והפלייאוף האחרונים (${total} בסך הכל), לפי שליש המגרש שבו קרו. EA לא נותנת נתוני החזקה או מיקום מדויק.</p>`;
  }

  function standouts(X) {
    const H = HB();
    const S = (window.HEBREWS_SUMMARIES || {}).standouts || {};
    const day = X.awards.days[0];
    const week = X.awards.weeks.find((w) => w.done);
    const running = X.awards.weeks.find((w) => !w.done);
    const card = (kind, period, label, sub) => {
      if (!period || !period.winner) {
        return `<article class="ixl-st is-none"><p class="ixl-st__k">${label}</p><p class="ixl-st__none">${period ? 'לא נבחר מצטיין בתקופה הזו.' : 'אין עדיין תקופה שנגמרה.'}</p></article>`;
      }
      const w = period.winner;
      const name = (M.players.find((p) => p.tag === w.name) || {}).name || H.displayName(w.name);
      const av = avatarUrl(w.name);
      const r = H.toRating(w.index);
      return `<a class="ixl-st" href="#awards">
        <p class="ixl-st__k">${label}</p>
        <span class="ixl-st__r">${r.toFixed(1)}</span>
        ${av ? `<img src="${av}" width="256" height="256" alt="" loading="lazy">` : '<span class="ixl-st__ph" aria-hidden="true"></span>'}
        <p class="ixl-st__n" lang="en">${esc(name)}</p>
        <p class="ixl-st__p">${esc(H.posLabel(w.pos))} · ${esc(sub)}</p>
        <dl><div><dt>שערים</dt><dd>${w.totals.goals}</dd></div><div><dt>בישולים</dt><dd>${w.totals.assists}</dd></div><div><dt>משחקים</dt><dd>${w.games}/${period.matches}</dd></div></dl>
      </a>`;
    };
    const lead = running && running.winner ? (M.players.find((p) => p.tag === running.winner.name) || {}).name || H.displayName(running.winner.name) : null;
    const dayLbl = day ? M.matches.find((m) => m.day === day.key)?.dayLabel || day.key : '';
    const weekLbl = week ? `שבוע ${H.formatDate(Date.parse(`${week.key}T12:00:00Z`) / 1000).split(',')[0]}` : '';
    return `<section class="ixl-card ixl-standouts" aria-labelledby="ixl-st-h">
      <header class="ixl-card__h"><h3 id="ixl-st-h">${icon(IC.star)} מצטייני הקבוצה</h3><a class="ixl-more" href="#awards">לכל המצטיינים ${icon(IC.arrow)}</a></header>
      <div class="ixl-st__grid">
        ${card('day', day, 'מצטיין היום', dayLbl)}
        ${card('week', week, 'מצטיין השבוע', weekLbl)}
        ${(() => {
          const p = M.players[0];
          if (!p) return '';
          return `<a class="ixl-st is-season" href="#player=${encodeURIComponent(p.tag)}">
            <p class="ixl-st__k">מוביל העונה</p><span class="ixl-st__r">${p.rating.toFixed(1)}</span>
            ${p.avatar ? `<img src="${p.avatar}" width="256" height="256" alt="" loading="lazy">` : '<span class="ixl-st__ph" aria-hidden="true"></span>'}
            <p class="ixl-st__n" lang="en">${esc(p.name)}</p><p class="ixl-st__p">${esc(p.pos)} · משוקלל לפי ${p.games} משחקים</p>
            <dl><div><dt>שערים</dt><dd>${p.goals}</dd></div><div><dt>בישולים</dt><dd>${p.assists}</dd></div><div><dt>ניצול מצבים</dt><dd>${p.conversion ?? '—'}%</dd></div></dl>
          </a>`;
        })()}
      </div>
      ${lead ? `<p class="ixl-note">מוביל כרגע בשבוע הנוכחי: <bdi lang="en">${esc(lead)}</bdi>. מצטיין השבוע נבחר רק כשהשבוע נגמר.</p>` : ''}
    </section>`;
  }

  function place(X) {
    const st = X.st;
    const cur = st.currentBoard;
    const allB = st.allTimeBoard;
    const line = (title, b, unit, ours) => `<li><span>${title}</span><b>${b.entry ? `מקום ${b.entry.rank}` : 'מחוץ ל-100'}</b><small>${b.entry ? `${ours} ${unit}` : `חסרים ${b.gap} ${unit}`}</small></li>`;
    return `<section class="ixl-card ixl-place" aria-labelledby="ixl-place-h">
      <header class="ixl-card__h"><h3 id="ixl-place-h">${icon(IC.trophy)} המיקום שלנו</h3><a class="ixl-more" href="#standings">למיקום ${icon(IC.arrow)}</a></header>
      <div class="ixl-place__main"><span class="ixl-place__div">${esc(HB().divisionLabel(st.us.division))}</span><span class="ixl-place__sr"><b>${st.us.skillRating}</b> דירוג EA</span></div>
      <ul class="ixl-place__boards">
        ${line('העונה, 100 המובילים בעולם', cur, 'ניצחונות', st.us.seasonWins)}
        ${line('כל הזמנים, 100 המובילים', allB, 'נקודות', st.us.skillRating)}
      </ul>
      <p class="ixl-note">EA לא מפרסמת טבלת ליגה של הליגה שלנו, ולכן אין כאן טבלה עם נקודות.</p>
    </section>`;
  }

  function recent() {
    const list = M.matches.slice(0, 5);
    return `<section class="ixl-card ixl-recent" aria-labelledby="ixl-rec-h">
      <header class="ixl-card__h"><h3 id="ixl-rec-h">${icon(IC.cal)} משחקים אחרונים</h3><a class="ixl-more" href="#matches">הכל ${icon(IC.arrow)}</a></header>
      <ul>${list.map((m) => `<li><a href="#match-${m.id}" data-open-match="${m.id}">
        <span class="ixl-res is-${RESULT[m.result].cls}">${RESULT[m.result].short}</span>
        <span class="ixl-recent__score" dir="ltr">${m.gf} - ${m.ga}</span>
        <span class="ixl-recent__opp" lang="en">${esc(m.opponent)}</span>
        <span class="ixl-recent__meta">${esc(m.typeLabel)}${m.teamRating !== null ? ` · ${m.teamRating.toFixed(1)}` : ''}</span>
        <span class="ixl-recent__d">${esc(m.short)} ${esc(m.time)}</span></a></li>`).join('')}</ul>
    </section>`;
  }

  function meter(X) {
    const r = M.kpi.rating;
    const v = r.value ?? 0;
    const C = 2 * Math.PI * 44;
    const now = X.meterNow; const was = X.meterPrev;
    const bar = (label, val, prevVal, detail) => `<li><span class="ixl-bar__l">${label}</span>
      <span class="ixl-bar__t"><i style="--w:${val ?? 0}%"></i></span><b>${val ?? '—'}%</b>${was ? delta(val - prevVal, '%') : ''}<small>${detail}</small></li>`;
    return `<section class="ixl-card ixl-meter" aria-labelledby="ixl-meter-h">
      <header class="ixl-card__h"><h3 id="ixl-meter-h">${icon(IC.bars)} ביצועים קבוצתיים</h3></header>
      <div class="ixl-meter__body">
        <div class="ixl-ring" role="img" aria-label="הדירוג שלנו ${fmt1(r.value)} מתוך 10">
          <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" class="ixl-ring__bg"/><circle cx="50" cy="50" r="44" class="ixl-ring__fg" style="--dash:${(C * v / 10).toFixed(1)};--c:${C.toFixed(1)}"/></svg>
          <p><b>${fmt1(r.value)}</b><span>הדירוג שלנו</span>${delta(r.delta)}</p>
        </div>
        <ul class="ixl-bars">
          ${bar('ניצול מצבים', now.conv, was && was.conv, `${now.goals} שערים מ-${now.shots} בעיטות`)}
          ${bar('דיוק מסירות', now.pass, was && was.pass, `${now.ok} מתוך ${now.att} מסירות`)}
          ${bar('זכיות מול איבודים', now.duel, was && was.duel, `${now.won} זכיות, ${now.lost} איבודים`)}
        </ul>
      </div>
      <p class="ixl-note">${now.n} משחקי הליגה והפלייאוף האחרונים${was ? `, מול ${was.n} שלפניהם` : ''}.</p>
    </section>`;
  }


  /* ---------- trend chart ---------- */
  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function drawTrend() {
    const el = document.getElementById('ixl-trend-chart');
    if (!el || !window.echarts || !el.offsetWidth) return;
    const n = RANGES.find((r) => r.key === range).n;
    const rows = M.trend.filter((t) => t.rating !== null).slice(-n);
    const col = { W: cssVar('--ix-lime'), D: cssVar('--ix-neutral'), L: cssVar('--ix-red') };
    const cyan = cssVar('--ix-cyan');
    chart = chart || window.echarts.init(el, null, { renderer: 'canvas' });
    chart.setOption({
      animationDuration: 600,
      grid: { top: 16, right: 12, bottom: 28, left: 34 },
      xAxis: { type: 'category', data: rows.map((r) => r.label), inverse: false, axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: cssVar('--ix-line-2') } } },
      yAxis: { type: 'value', min: (v) => Math.max(1, Math.floor(v.min - 0.5)), max: (v) => Math.min(10, Math.ceil(v.max + 0.5)), splitLine: { lineStyle: { color: cssVar('--ix-grid-line') } }, axisLabel: { color: cssVar('--ix-text-3') } },
      tooltip: { show: false }, /* our own floating card follows the finger (scrub below) */
      series: [{
        type: 'line', smooth: 0.35, data: rows.map((r) => ({ value: r.rating, itemStyle: { color: col[r.result], borderColor: cssVar('--ix-surface'), borderWidth: 2 } })),
        symbol: 'circle', symbolSize: rows.length > 30 ? 7 : 11, lineStyle: { color: cyan, width: 2.5, shadowColor: cssVar('--ix-cyan-glow'), shadowBlur: 10 },
        areaStyle: { color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(34,211,238,0.28)' }, { offset: 1, color: 'rgba(34,211,238,0)' }]) },
        markLine: { silent: true, symbol: 'none', label: { color: cssVar('--ix-text-3'), formatter: (p) => `ממוצע ${p.value.toFixed(1)}`, position: 'insideStartTop' }, lineStyle: { color: cssVar('--ix-line-3'), type: 'dashed' }, data: [{ type: 'average' }] },
      }],
    }, true);
    scrubRows = rows;
    hideScrub();
    chart.off('click');
    /* a mouse click on a point opens the match; a finger tap only shows the card (the card opens it) */
    chart.on('click', (p) => { if (lastPointer === 'mouse' && rows[p.dataIndex]) openMatch(rows[p.dataIndex].id); });
    bindScrub(el);
    const avg = rows.reduce((s, r) => s + r.rating, 0) / (rows.length || 1);
    const w = rows.filter((r) => r.result === 'W').length;
    document.getElementById('ixl-trend-cap').textContent = `${rows.length} משחקים · ממוצע ${avg.toFixed(1)} · ${w} ניצחונות. הדירוג של כל משחק לפי גרסת הדירוג הנוכחית.`;
  }


  /* ---------- trend scrub (owner, 2026-12-14): drag a finger along the chart, a small card follows it, tap the card to open the match ---------- */
  let scrubRows = [];
  let scrubIdx = -1;
  let lastPointer = 'mouse';
  let scrubBound = false;
  function openMatch(id) {
    const a = document.createElement('a');
    a.href = `#match-${id}`; a.dataset.openMatch = id; a.hidden = true;
    root.appendChild(a); a.click(); a.remove();
  }
  function hideScrub() {
    const card = document.getElementById('ixl-scrub'); const line = document.getElementById('ixl-scrub-line');
    if (card) card.hidden = true; if (line) line.hidden = true;
    if (chart && scrubIdx >= 0) chart.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: scrubIdx });
    scrubIdx = -1;
  }
  function showScrub(i) {
    const r = scrubRows[i];
    const card = document.getElementById('ixl-scrub'); const line = document.getElementById('ixl-scrub-line');
    if (!r || !card || !chart) return;
    if (i !== scrubIdx) {
      if (scrubIdx >= 0) chart.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: scrubIdx });
      chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: i });
      scrubIdx = i;
      const R = RESULT[r.result];
      card.href = `#match-${r.id}`; card.dataset.openMatch = r.id;
      card.setAttribute('aria-label', `${R.label} ${r.gf}–${r.ga} מול ${r.opponent}, ${r.date}, הדירוג שלנו ${r.rating.toFixed(1)}. לפרטי המשחק`);
      card.innerHTML = `<span class="ixl-res is-${R.cls}">${R.short}</span><span class="ixl-scrub__t"><b><bdi dir="ltr">${r.gf}–${r.ga}</bdi> <bdi>${esc(r.opponent)}</bdi></b><small>${esc(r.date)} · דירוג <b>${r.rating.toFixed(1)}</b></small></span><span class="ixl-scrub__go" aria-hidden="true">${icon(IC.arrow)}</span>`;
    }
    const [x, y] = chart.convertToPixel({ seriesIndex: 0 }, [i, r.rating]);
    const wrap = card.parentElement;
    card.hidden = false; line.hidden = false;
    const w = card.offsetWidth; const h = card.offsetHeight; const W = wrap.clientWidth;
    const left = Math.max(0, Math.min(W - w, x - w / 2));
    /* above the point when there is room, else below it, so the finger and the point stay visible */
    const top = y - h - 18 >= 0 ? y - h - 18 : Math.min(wrap.clientHeight - h, y + 18);
    card.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    line.style.transform = `translateX(${Math.round(x)}px)`;
  }
  function indexAt(el, clientX) {
    if (!chart || !scrubRows.length) return -1;
    const box = el.getBoundingClientRect();
    /* any height inside the plot: only x matters; clamp x into the plot so the ends still pick the first and last match */
    const x = Math.max(34, Math.min(box.width - 12, clientX - box.left));
    const v = chart.convertFromPixel({ gridIndex: 0 }, [x, box.height / 2]);
    if (!v) return -1;
    const i = Math.round(v[0]);
    return Math.max(0, Math.min(scrubRows.length - 1, i));
  }
  function bindScrub(el) {
    if (scrubBound) return;
    scrubBound = true;
    let dragging = false;
    el.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; if (e.pointerType !== 'mouse') { dragging = true; showScrub(indexAt(el, e.clientX)); } });
    el.addEventListener('pointermove', (e) => { lastPointer = e.pointerType; if (e.pointerType === 'mouse' || dragging) showScrub(indexAt(el, e.clientX)); });
    const stop = () => { dragging = false; };
    el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideScrub(); });
    /* a tap anywhere else closes the card */
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.ixl-trend__wrap')) hideScrub(); });
  }

  /* ---------- wiring ---------- */
  function render() {
    const X = extra();
    root.innerHTML = `${hero(X)}${kpis()}
      <div class="ixl-grid ixl-grid--a">${trendCard()}${insights(X)}<section class="ixl-card ixl-pitchcard" aria-labelledby="ixl-pitch-h" id="ixl-pitch">${pitch(X)}</section></div>
      <div class="ixl-grid ixl-grid--b">${standouts(X)}${place(X)}</div>
      <div class="ixl-grid ixl-grid--c">${recent()}${meter(X)}</div>
      <h2 class="ixl-full">ניתוח מעמיק</h2>`;
    root.addEventListener('click', (e) => {
      const r = e.target.closest('[data-range]');
      if (r) { range = r.dataset.range; root.querySelectorAll('[data-range]').forEach((b) => b.setAttribute('aria-selected', String(b === r))); drawTrend(); return; }
      const p = e.target.closest('[data-pitch]');
      if (p) { pitchMode = p.dataset.pitch; document.getElementById('ixl-pitch').innerHTML = pitch(X); }
    });
    requestAnimationFrame(drawTrend);
    evidence();
  }

  /* The numbers behind the coach's strength and weakness, from the team memory (moved here from the deeper analysis so they are not shown twice). */
  function evidence() {
    const D = window.IXHomeData;
    if (!D.loadMemory || !D.intel) return;
    D.loadMemory().then((mem) => {
      const I = D.intel(M, mem);
      (I && I.items || []).forEach((it) => {
        const li = root.querySelector(`.ixl-ins[data-kind="${it.kind}"]`);
        const ev = it.evidence;
        if (!li || !ev || it.empty) return;
        const f = (v) => (Math.round(v * 10) / 10).toString();
        const p = document.createElement('p');
        p.className = 'ixl-ins__ev';
        p.textContent = `${ev.label}${ev.perMatch ? ', בממוצע למשחק' : ', בממוצע'}: ${f(ev.wins)}${ev.unit || ''} בניצחונות, ${f(ev.losses)}${ev.unit || ''} בהפסדים.`;
        li.querySelector('.ixl-ins__x').after(p);
      });
    }).catch(() => {});
  }

  function init() {
    root = document.getElementById(ROOT_ID);
    if (!root || root.dataset.ready || !window.IXHomeData || !window.HB) return;
    root.dataset.ready = '1';
    M = window.IXHomeData.compute();
    if (!M || M.empty) { root.hidden = true; return; }
    try { render(); } catch (err) { if (window.console) console.warn('ix-landing failed', err); root.hidden = true; return; }
    window.addEventListener('ix:view', (e) => { if (e.detail && e.detail.view === 'home') requestAnimationFrame(() => { drawTrend(); if (chart) chart.resize(); }); }, true);
    let raf = 0;
    window.addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => chart && chart.resize()); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
