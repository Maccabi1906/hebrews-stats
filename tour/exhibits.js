/*
 * Demo 2, "The Hebrews data museum": the data layer and the readable overlay.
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
  /* util.js paths are relative to the site root; demo2 is one folder down. */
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
          : `אף שחקן לא שיחק בכל ${fmt(award.matches)} המשחקים, ומצטיין היום חייב לשחק בכולם.`,
      };
    }
    const w = award.winner;
    const p = squad.find((x) => x.tag === w.name);
    const name = p?.proName || HB.displayName(w.name);
    const rating = HB.toRating(w.index);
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
      wins: w.wins,
      stats: [
        { label: 'שערים ביום', value: fmt(t.goals) },
        { label: 'בישולים ביום', value: fmt(t.assists) },
        { label: 'כדורי עומק ביום', value: fmt(t.throughBalls) },
      ],
      why: praise || `שיחק בכל ${fmt(award.matches)} משחקי הליגה והפלייאוף של היום, ${fmt(w.wins)} מהם ניצחונות.`,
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

  const hallHead = (i, label, title, lede) => `<header class="hall__head">
      <p class="hall__label"><span class="hall__num" aria-hidden="true">${String(i).padStart(2, '0')}</span>${esc(label)}</p>
      <h2 class="hall__title" id="hall-${i}-title">${esc(title)}</h2>
      ${lede ? `<p class="hall__lede">${lede}</p>` : ''}
    </header>`;
  const readout = (label, value, mod = '') => `<div class="readout${mod ? ` readout--${mod}` : ''}"><dt class="readout__label">${esc(label)}</dt><dd class="readout__value">${value}</dd></div>`;
  const portrait = (avatar, mono, cls) => (avatar
    ? `<img class="${cls}" src="${esc(avatar)}" width="256" height="256" alt="" loading="lazy" decoding="async">`
    : `<span class="${cls} portrait--mono" aria-hidden="true" lang="en">${esc(mono)}</span>`);
  const statList = (stats) => `<dl class="stats">${stats.map((s) => `<div class="stat"><dt>${esc(s.label)}</dt><dd class="mono" dir="ltr">${esc(s.value)}</dd></div>`).join('')}</dl>`;
  const ratingBlock = (text, label) => `<p class="rating"><span class="rating__value mono">${esc(text)}</span>${text === '—' ? '' : '<span class="rating__of">מתוך 10</span>'}<span class="rating__label">${esc(label)}</span></p>`;

  function renderEntrance(M) {
    const c = M.club;
    const winPct = c.games ? Math.round((c.wins / c.games) * 100) : 0;
    $('#hall-0 .hall__stage').innerHTML = `
      <header class="hall__head hall__head--entrance">
        <p class="hall__label"><span class="hall__num" aria-hidden="true">00</span>הכניסה</p>
        <h1 class="entrance__club" id="hall-0-title" lang="en">${esc(c.name)}</h1>
        <p class="entrance__sub">מוזיאון הנתונים של <bdi lang="en">${esc(c.name)}</bdi></p>
      </header>
      <aside class="hall__panel panel panel--readouts" aria-label="נתוני המועדון ב-EA">
        <p class="panel__kicker">נתוני EA על כל המשחקים של המועדון</p>
        <dl class="readouts">
          ${readout('דירוג כישורים של EA', `<span class="mono">${esc(fmt(c.skillRating))}</span>`, 'accent')}
          ${readout('ליגה נוכחית', esc(c.divisionLabel))}
          ${readout('מאזן: ניצחונות, תיקו, הפסדים', `<span class="mono" dir="ltr">${esc(c.wins)}–${esc(c.ties)}–${esc(c.losses)}</span>`)}
          ${readout('אחוז ניצחונות מתוך המשחקים', `<span class="mono" dir="ltr">${winPct}%</span>`)}
        </dl>
        <p class="panel__foot">${esc(fmt(c.games))} משחקים במועדון${c.fetchedAt ? ` · עודכן ${esc(HB.timeAgo(Date.parse(c.fetchedAt) / 1000))}` : ''}</p>
      </aside>
      <p class="entrance__hint" id="entrance-hint" data-scroll-hint><span class="entrance__hint-line" aria-hidden="true"></span>גללו כדי להיכנס</p>`;
  }

  function renderMatchDay(M) {
    const d = M.day;
    const stage = $('#hall-1 .hall__stage');
    if (!d) { stage.innerHTML = `${hallHead(1, 'אולם 1 · יום המשחקים', 'יום המשחקים', 'עדיין אין משחקים שמורים.')}`; return; }
    const r = d.record;
    const lede = `${esc(d.label)} · <span class="mono">${fmt(d.matches.length)}</span> משחקים · כל עמוד באולם הוא משחק, והגובה שלו הוא השערים שכבשנו.`;
    stage.innerHTML = `${hallHead(1, 'אולם 1 · יום המשחקים', 'יום המשחקים', lede)}
      <aside class="hall__panel panel" aria-labelledby="day-panel-h">
        <div class="panel__row">
          <h3 class="panel__title" id="day-panel-h">המשחקים של היום</h3>
          <p class="panel__tag">${esc(d.label)}</p>
        </div>
        <dl class="day-tally">
          <div><dt>ניצחונות</dt><dd class="mono is-win">${fmt(r.win)}</dd></div>
          <div><dt>תיקו</dt><dd class="mono is-draw">${fmt(r.draw)}</dd></div>
          <div><dt>הפסדים</dt><dd class="mono is-loss">${fmt(r.loss)}</dd></div>
          <div><dt>שערים: שלנו מול שלהם</dt><dd class="mono" dir="ltr">${fmt(d.goalsFor)}–${fmt(d.goalsAgainst)}</dd></div>
        </dl>
        <ol class="match-list">
          ${d.matches.map((m, i) => `<li class="match is-${m.result}" data-index="${i}" data-match-id="${esc(m.id)}">
            <span class="match__n mono" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
            <span class="match__body">
              <span class="match__top"><span class="match__result">${RESULT_HE[m.result]}</span><b class="match__score mono" dir="ltr">${m.our}–${m.opp}</b><span class="match__opp">מול <bdi lang="en">${esc(m.oppName)}</bdi></span></span>
              <span class="match__meta">${esc(m.type)} · בשעה <span class="mono">${esc(m.time)}</span> · <span class="mono">${fmt(m.players.us)}</span> שחקנים שלנו מול <span class="mono">${fmt(m.players.them)}</span></span>
              ${m.headline ? `<span class="match__headline">${esc(m.headline)}</span>` : ''}
            </span>
          </li>`).join('')}
        </ol>
        <p class="panel__foot">הכותרות של כל משחק: ${esc(M.coach.name)}. ${COACH_BYLINE}</p>
      </aside>`;
  }

  function renderSquad(M) {
    const rated = M.squad.filter((p) => p.rating !== null).length;
    const lede = `${fmt(M.squad.length)} שחקנים. הדירוג שלנו (מ-1 עד 10) הוא הממוצע של השחקן במשחקי הליגה והפלייאוף השמורים. לחצו על שחקן.`;
    $('#hall-2 .hall__stage').innerHTML = `${hallHead(2, 'אולם 2 · הסגל', 'הסגל', esc(lede))}
      <aside class="hall__panel panel panel--squad" aria-labelledby="squad-panel-h">
        <h3 class="visually-hidden" id="squad-panel-h">תיקי השחקנים</h3>
        <ul class="roster" role="list" aria-label="בחירת שחקן">
          ${M.squad.map((p) => `<li><button class="roster__chip" type="button" data-tag="${esc(p.tag)}" data-select="${esc(p.tag)}" aria-pressed="false">
            ${portrait(p.avatar, p.monogram, 'roster__img')}
            <span class="roster__name"><bdi lang="en">${esc(p.name)}</bdi></span>
            <span class="roster__rating mono">${esc(p.ratingText)}</span>
          </button></li>`).join('')}
        </ul>
        <div class="dossier" id="dossier" data-dossier aria-live="polite"></div>
        <p class="panel__foot">${fmt(rated)} מתוך ${fmt(M.squad.length)} שחקנים עם דירוג שלנו. משחקי ידידות לא נספרים.</p>
      </aside>`;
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
    const p = M.squad.find((x) => x.tag === tag) || M.squad[0];
    if (!p) { root.innerHTML = ''; return; }
    document.querySelectorAll('.roster__chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tag === p.tag)));
    root.dataset.tag = p.tag;
    const bars = p.bars.length
      ? `<ul class="bars" aria-label="השוואה לממוצע הקבוצה, למשחק">${p.bars.map((b) => {
        const desc = `${b.label}: ${b.value}, ממוצע הקבוצה ${b.avgValue}`;
        return `<li class="bar ${b.v >= b.avg ? 'is-above' : 'is-below'}">
          <span class="bar__label">${esc(b.label)}</span>
          <span class="bar__track" role="img" aria-label="${esc(desc)}" style="--v:${b.v.toFixed(3)};--avg:${b.avg.toFixed(3)}"><i class="bar__fill"></i><i class="bar__avg"></i></span>
          <b class="bar__value mono">${esc(b.value)}</b>
        </li>`;
      }).join('')}</ul>
      <p class="bars__legend"><i class="bars__swatch"></i>השחקן <i class="bars__swatch bars__swatch--avg"></i>ממוצע הקבוצה</p>`
      : '<p class="dossier__note">אין לו עדיין משחקי ליגה או פלייאוף שמורים, ולכן אין לו דירוג שלנו. המספרים כאן הם נתוני EA לקריירה במועדון.</p>';
    root.innerHTML = `<div class="dossier__head">
        ${portrait(p.avatar, p.monogram, 'dossier__img')}
        <div class="dossier__id">
          <p class="dossier__name"><bdi lang="en">${esc(p.name)}</bdi></p>
          <p class="dossier__meta">${esc(p.pos)}${p.callName ? ` · ${esc(p.callName)}` : ''}${p.games ? ` · <span class="mono">${fmt(p.games)}</span> משחקים שמורים` : ''}</p>
        </div>
        ${ratingBlock(p.ratingText, 'הדירוג שלנו')}
      </div>
      ${statList(p.stats)}
      ${bars}`;
  }

  function renderTrophy(M) {
    const s = M.standout;
    const stage = $('#hall-3 .hall__stage');
    const lede = M.day ? `${esc(M.day.label)} · נבחר רק ביום עם יותר מ-5 משחקים, ורק מי ששיחק בכולם.` : '';
    if (!s || s.none) {
      stage.innerHTML = `${hallHead(3, 'אולם 3 · חדר הגביעים', 'מצטיין היום', lede)}
        <aside class="hall__panel panel"><p class="panel__title">לא היה מצטיין ביום הזה.</p><p class="panel__foot">${esc(s?.text || '')}</p></aside>`;
      return;
    }
    stage.innerHTML = `${hallHead(3, 'אולם 3 · חדר הגביעים', 'מצטיין היום', lede)}
      <aside class="hall__panel panel panel--standout" aria-labelledby="standout-name">
        <div class="dossier__head">
          ${portrait(s.avatar, s.monogram, 'dossier__img dossier__img--gold')}
          <div class="dossier__id">
            <p class="dossier__name" id="standout-name"><bdi lang="en">${esc(s.name)}</bdi></p>
            <p class="dossier__meta">${esc(s.pos)}${s.callName ? ` · ${esc(s.callName)}` : ''}</p>
          </div>
          ${ratingBlock(s.ratingText, 'הדירוג שלנו ביום')}
        </div>
        ${statList(s.stats)}
        <blockquote class="quote">
          <p>${esc(cut(s.why, 300))}</p>
          ${s.praiseByCoach ? `<footer>${esc(M.coach.name)} · ${COACH_BYLINE}</footer>` : ''}
        </blockquote>
        <p class="panel__foot">שיחק בכל <span class="mono">${fmt(s.matches)}</span> משחקי הליגה והפלייאוף של היום, <span class="mono">${fmt(s.wins)}</span> מהם ניצחונות.</p>
      </aside>`;
  }

  function renderCoach(M) {
    const c = M.coach;
    $('#hall-4 .hall__stage').innerHTML = `${hallHead(4, 'אולם 4 · חדר המאמן', 'דברי המאמן', `${esc(c.name)} · ${esc(c.source)}`)}
      <aside class="hall__panel panel panel--coach" aria-labelledby="coach-headline">
        <div class="coach__head">
          <img class="coach__img" src="${esc(c.avatar)}" width="160" height="160" alt="" loading="lazy" decoding="async">
          <div><p class="dossier__name">${esc(c.name)}</p><p class="dossier__meta">המאמן · ${esc(c.source)}</p></div>
        </div>
        ${c.headline ? `<p class="coach__headline" id="coach-headline">${esc(c.headline)}</p>` : '<p class="visually-hidden" id="coach-headline">דברי המאמן</p>'}
        <p class="coach__text">${esc(cut(c.text, 460))}</p>
        ${c.keep ? `<p class="coach__key"><b>לשמר</b>${esc(c.keep)}</p>` : ''}
        ${c.fix ? `<p class="coach__key coach__key--fix"><b>לתקן</b>${esc(c.fix)}</p>` : ''}
        <p class="coach__byline">${COACH_BYLINE}</p>
      </aside>
      <div class="exit">
        <p class="exit__label">סוף הסיור</p>
        <a class="exit__link" href="../#home">חזרה לאתר <span aria-hidden="true">←</span></a>
      </div>`;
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
