/*
 * Demo redesign: renders the command-center page from the same data and helpers as the live site.
 * Rating, match days, standouts and positions come from js/model.js and js/performance.js; nothing is recomputed here.
 */
(function () {
  'use strict';
  const HB = window.HB;
  const { esc, fmt, $, posLabel, RESULT_LABEL, RESULT_SHORT, crestUrl, MATCH_TYPES } = HB;
  const SUMS = window.HEBREWS_SUMMARIES || {};

  /* Asset paths in util.js are relative to the site root; the demo lives one folder down. */
  const up = (html) => html.replace(/src="assets\//g, 'src="../assets/');
  const RESULT_CLASS = { W: 'is-win', D: 'is-draw', L: 'is-loss' };
  const dec1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
  const MONTH_FMT = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const dayLabel = (key) => MONTH_FMT.format(new Date(`${key}T12:00:00Z`));
  const timeOf = (ts) => new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }).format(new Date(ts * 1000));
  const cut = (text, max) => { const t = String(text || ''); return t.length > max ? `${t.slice(0, t.lastIndexOf(' ', max) > 0 ? t.lastIndexOf(' ', max) : max)}…` : t; };

  /** A number motion.js may count up to: the final value is in the text and in data-count. */
  const count = (n, text, digits = 0) => `<span class="num" data-count="${esc(n)}"${digits ? ` data-decimals="${digits}"` : ''}>${esc(text ?? n)}</span>`;

  function readout(label, valueHtml, unit = '', mod = '') {
    return `<div class="readout${mod ? ` readout--${mod}` : ''}"><span class="readout__label">${esc(label)}</span><span class="readout__value">${valueHtml}</span>${unit ? `<span class="readout__unit">${esc(unit)}</span>` : ''}</div>`;
  }

  function renderHero(club, matches) {
    const div = HB.num(club.season?.currentDivision);
    $('#hero-meta').innerHTML = [
      `<span>${esc(div ? HB.divisionLabel(div) : '—')}</span>`,
      `<span>מועדון <bdi>#${esc(club.clubId)}</bdi></span>`,
      club.stadium ? `<span><bdi>${esc(club.stadium)}</bdi></span>` : '',
    ].join('');
    const winPct = club.games ? Math.round((club.wins / club.games) * 100) : 0;
    $('#hero-readouts').innerHTML = [
      readout('דירוג כישורים של EA', count(club.skillRating, fmt(club.skillRating)), '', 'accent'),
      readout('ליגה נוכחית', `<span>${esc(div ? HB.divisionLabel(div) : '—')}</span>`),
      readout('משחקים במועדון', count(club.games, fmt(club.games))),
      readout('ניצחונות', count(club.wins, fmt(club.wins)), `${winPct}% מהמשחקים`),
      readout('תיקו', count(club.ties, fmt(club.ties))),
      readout('הפסדים', count(club.losses, fmt(club.losses))),
    ].join('');
    $('#form-strip').innerHTML = matches.slice(0, 10).map((m, i) => {
      const text = `${RESULT_LABEL[m.result]} ${HB.scoreText(m.gf, m.ga)} מול ${m.opponent.name}`;
      return `<li class="form-pip ${RESULT_CLASS[m.result]}${i === 0 ? ' is-latest' : ''}" title="${esc(text)}"><span aria-hidden="true">${RESULT_SHORT[m.result]}</span><span class="visually-hidden">${esc(text)}</span></li>`;
    }).join('');
    if (club.fetchedAt) {
      const t = Date.parse(club.fetchedAt) / 1000;
      $('#live-chip').textContent = `מתעדכן כל 10 דקות · עודכן ${HB.timeAgo(t)}`;
      $('#footer-fetched').textContent = `משיכה אחרונה מ-EA: ${HB.formatDate(t)}`;
    }
  }

  /* ---------- the latest match day (a session, as on the live site) ---------- */
  function renderMatchDay(matches, squad) {
    if (!matches.length) { $('#match-rows').innerHTML = '<li class="panel__foot">עדיין אין משחקים שמורים.</li>'; return; }
    const day = matches[0].day;
    const list = matches.filter((m) => m.day === day);
    const n = (r) => list.filter((m) => m.result === r).length;
    const gf = list.reduce((s, m) => s + m.gf, 0);
    const ga = list.reduce((s, m) => s + m.ga, 0);
    $('#matchday-sub').textContent = `${dayLabel(day)}. כל המשחקים של הסשן האחרון, עם הכותרת של המאמן לכל משחק.`;
    $('#matchday-tag').textContent = dayLabel(day);
    const item = (value, label) => `<li><b class="num">${fmt(value)}</b> ${esc(label)}</li>`;
    $('#day-summary').innerHTML = [
      item(list.length, 'משחקים'), item(n('W'), 'ניצחונות'), item(n('D'), 'תיקו'), item(n('L'), 'הפסדים'),
      item(gf, 'שערים שכבשנו'), item(ga, 'שערים שספגנו'),
    ].join('');
    const matchSums = SUMS.matches || {};
    $('#match-rows').innerHTML = list.map((m) => {
      const s = matchSums[m.id];
      const type = MATCH_TYPES.find((t) => t.key === m.type)?.label || '';
      return `<li class="match-row">
        <span class="match-row__result ${RESULT_CLASS[m.result]}" aria-label="${RESULT_LABEL[m.result]}">${RESULT_SHORT[m.result]}</span>
        <b class="match-row__score num" dir="ltr">${m.gf}–${m.ga}</b>
        <span class="match-row__opp" title="${esc(m.opponent.name)}">${m.opponent.crest ? `<img class="match-row__crest" src="${crestUrl(m.opponent.crest)}" width="20" height="20" alt="" loading="lazy">` : ''}<bdi>${esc(m.opponent.name)}</bdi><span class="match-row__meta">${esc(type)} · בשעה <span class="num">${esc(timeOf(m.timestamp))}</span> · ${fmt(m.ourPlayers.length)} מול ${fmt(m.oppPlayers.length)} שחקנים</span></span>
        ${s?.headline ? `<p class="match-row__coach">${esc(s.headline)}</p>` : ''}
      </li>`;
    }).join('');
    renderStandout(list, squad);
  }

  function renderStandout(list, squad) {
    const award = HB.buildAwards(HB.competitive(list)).days[0];
    const body = $('#standout-body');
    if (!award) { body.innerHTML = '<p class="panel__foot">ביום הזה שוחקו רק משחקי ידידות, והם לא נכנסים לדירוג.</p>'; return; }
    $('#standout-tag').textContent = dayLabel(award.key);
    if (!award.winner) {
      body.innerHTML = `<p><b>לא היה מצטיין</b> ביום הזה.</p><p class="panel__foot">${award.reason === 'few-matches'
        ? `שיחקנו ${fmt(award.matches)} משחקי ליגה ופלייאוף. מצטיין היום נבחר רק ביום עם ${fmt(award.minMatches)} משחקים ומעלה.`
        : `אף שחקן לא שיחק בכל ${fmt(award.matches)} המשחקים, ומצטיין היום חייב לשחק בכולם.`}</p>`;
      return;
    }
    const w = award.winner;
    const p = squad.find((x) => x.tag === w.name);
    const t = w.totals;
    const rating = HB.toRating(w.index);
    const praise = (SUMS.standouts || {})[`day:${award.key}`]?.praise;
    const stat = (label, value, text) => `<div class="stat"><span class="stat__label">${esc(label)}</span><span class="stat__value">${count(value, text)}</span></div>`;
    body.innerHTML = `<article class="dossier dossier--featured">
      ${portrait(w.name, p?.proName || HB.displayName(w.name))}
      <div class="dossier__head">
        <h4 class="dossier__name"><bdi>${esc(HB.displayName(w.name))}</bdi></h4>
        ${HB.CALL_NAMES[w.name] ? `<p class="dossier__callname">${esc(HB.CALL_NAMES[w.name])}</p>` : ''}
        <p class="dossier__pos">${esc(posLabel(w.pos))}</p>
      </div>
      ${ratingBox(rating, 'הדירוג שלנו ביום')}
      <div class="dossier__stats">
        ${stat('שערים ביום', t.goals, fmt(t.goals))}
        ${stat('בישולים ביום', t.assists, fmt(t.assists))}
        ${stat('כדורי עומק ביום', t.throughBalls, fmt(t.throughBalls))}
      </div>
      <p class="dossier__note">שיחק בכל ${fmt(award.matches)} משחקי הליגה והפלייאוף של היום, ${fmt(w.wins)} מהם ניצחונות.</p>
      ${praise ? `<blockquote class="dossier__quote"><p>${esc(cut(praise, 260))}</p><footer>${esc(HB.COACH.name)}. נכתב על ידי Claude בדמות המאמן</footer></blockquote>` : ''}
    </article>`;
  }

  /* Our 1-10 rating; the label always says it is ours (EA's own match rating is never shown as ours). */
  function ratingBox(rating, label) {
    const value = rating === null ? '<span class="num">—</span>' : count(rating, dec1(rating), 1);
    return `<p class="dossier__rating">${value}${rating === null ? '' : '<small>מתוך 10</small>'}<span class="dossier__rating-label">${esc(label)}</span></p>`;
  }

  /* ---------- squad dossiers ---------- */
  function monogram(name) {
    const parts = String(name).replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    const first = (w) => [...w][0];
    return (parts.length > 1 ? first(parts[0]) + first(parts[parts.length - 1]) : [...(parts[0] || '?')].slice(0, 2).join('')).toUpperCase();
  }
  function portrait(tag, name) {
    const img = up(HB.avatarHtml(tag, 'dossier__portrait'));
    return img || `<span class="dossier__portrait dossier__monogram" aria-hidden="true" lang="en">${esc(monogram(name))}</span>`;
  }

  /* [label, value of a playerPeriod row, digits, unit]: our numbers from saved league and playoff matches. */
  const ratio = (a, b) => (b ? a / b : null);
  const METERS = [
    ['שערים למשחק', (r) => ratio(r.totals.goals, r.games), 2, ''],
    ['בישולים למשחק', (r) => ratio(r.totals.assists, r.games), 2, ''],
    ['כדורי עומק למשחק', (r) => ratio(r.totals.throughBalls, r.games), 1, ''],
    ['תיקולים וחטיפות למשחק', (r) => ratio(r.totals.tacklesWon + r.totals.interceptions, r.games), 1, ''],
  ];

  function meters(row, pool) {
    return `<ul class="dossier__meters">${METERS.map(([label, get, digits, unit]) => {
      const mine = get(row);
      const values = pool.map(get).filter((v) => v !== null);
      if (mine === null || !values.length) return '';
      const avg = values.reduce((s, v) => s + v, 0) / values.length;
      const top = Math.max(...values, mine, 0.0001);
      const f = (v) => `${v.toFixed(digits)}${unit}`;
      const desc = `${label}: ${f(mine)}, ממוצע הקבוצה ${f(avg)}`;
      return `<li class="meter ${mine >= avg ? 'is-above' : 'is-below'}" title="${esc(desc)}">
        <span class="meter__label">${esc(label)}</span>
        <span class="meter__track" style="--avg:${(avg / top).toFixed(3)}" role="img" aria-label="${esc(desc)}"><i class="meter__fill" style="--v:${(mine / top).toFixed(3)}"></i></span>
        <b class="meter__value num">${f(mine)}</b>
      </li>`;
    }).join('')}</ul>`;
  }

  function dossier(p, i, row, pool) {
    const rating = row ? HB.toRating(row.index) : null;
    const conv = row?.efficiency.shotConversion;
    const stat = (label, valueHtml) => `<div class="stat"><span class="stat__label">${esc(label)}</span><span class="stat__value">${valueHtml}</span></div>`;
    const stats = row
      ? [
        stat('שערים', count(row.totals.goals, fmt(row.totals.goals))),
        stat('בישולים', count(row.totals.assists, fmt(row.totals.assists))),
        stat('ניצול מצבים', conv === null || conv === undefined ? '—' : `<span dir="ltr">${count(conv, conv)}<small>%</small></span>`),
      ]
      : [
        stat('משחקים בקריירה (EA)', count(p.games, fmt(p.games))),
        stat('שערים בקריירה (EA)', count(p.goals, fmt(p.goals))),
        stat('בישולים בקריירה (EA)', count(p.assists, fmt(p.assists))),
      ];
    const name = p.proName || p.tag;
    return `<article class="dossier reveal" aria-labelledby="d-${esc(p.tag)}">
      ${portrait(p.tag, name)}
      <div class="dossier__head">
        <span class="dossier__id">תיק <span class="num">${String(i + 1).padStart(2, '0')}</span></span>
        <h3 class="dossier__name" id="d-${esc(p.tag)}"><bdi>${esc(name)}</bdi></h3>
        ${HB.CALL_NAMES[p.tag] ? `<p class="dossier__callname">${esc(HB.CALL_NAMES[p.tag])}</p>` : ''}
        <p class="dossier__pos">${esc(posLabel(row?.pos || p.pos))}</p>
        ${row ? `<p class="dossier__callname">${fmt(row.games)} משחקים שמורים</p>` : ''}
      </div>
      ${ratingBox(rating, 'הדירוג שלנו')}
      <div class="dossier__stats">${stats.join('')}</div>
      ${row ? meters(row, pool) : '<p class="dossier__note">אין לו עדיין משחקי ליגה או פלייאוף שמורים, ולכן אין לו דירוג שלנו. המספרים כאן הם נתוני EA לקריירה במועדון.</p>'}
    </article>`;
  }

  function renderSquad(squad, rated) {
    const rows = new Map(HB.playerPeriod(rated).map((r) => [r.name, r]));
    const pool = [...rows.values()];
    /* Avatar players first (all of them appear), then the rest; within each, by saved matches, then career matches. */
    const hasAvatar = (p) => HB.avatarHtml(p.tag) !== '';
    const ordered = [...squad].sort((a, b) => Number(hasAvatar(b)) - Number(hasAvatar(a))
      || (rows.get(b.tag)?.games || 0) - (rows.get(a.tag)?.games || 0) || b.games - a.games);
    $('#squad-sub').textContent = `${fmt(squad.length)} שחקנים. הדירוג שלנו (מ-1 עד 10) הוא הממוצע של השחקן ב-${fmt(rated.length)} משחקי הליגה והפלייאוף השמורים, והפסים משווים אותו לממוצע הקבוצה. משחקי ידידות לא נספרים.`;
    $('#dossier-grid').innerHTML = ordered.map((p, i) => dossier(p, i, rows.get(p.tag), pool)).join('');
  }

  /* ---------- coach terminal: the newest coach text (day summary, else the newest match summary) ---------- */
  function renderCoach(matches) {
    const days = SUMS.days || {};
    const dayKey = Object.keys(days).sort().pop();
    const latestMatch = matches.find((m) => (SUMS.matches || {})[m.id]);
    let source = null;
    if (dayKey) {
      const d = days[dayKey];
      source = { tag: `סיכום יום · ${dayLabel(dayKey)}`, headline: d.headline, body: d.team, keep: d.keep, fix: d.fix };
    } else if (latestMatch) {
      const s = SUMS.matches[latestMatch.id];
      source = { tag: `סיכום משחק · ${HB.formatDate(latestMatch.timestamp)}`, headline: s.headline, body: s.why, keep: s.keep, fix: s.fix };
    }
    const root = $('#coach-terminal');
    const avatar = up(`<img class="coach-terminal__avatar" src="${HB.COACH.avatar}" width="160" height="160" alt="" loading="lazy">`);
    const head = `${avatar}<div class="coach-terminal__head">
        <h3 class="coach-terminal__name">${esc(HB.COACH.name)}</h3>
        <p class="coach-terminal__role">המאמן · ${esc(source?.tag || 'אין עדיין סיכום')}</p>
      </div>`;
    const byline = '<p class="coach-terminal__byline">נכתב על ידי Claude בדמות המאמן</p>';
    if (!source) { root.innerHTML = `${head}<div class="coach-terminal__body"><p class="coach-terminal__text">המאמן עוד לא כתב סיכום.</p></div>${byline}`; return; }
    root.innerHTML = `${head}
      <div class="coach-terminal__body">
        <p class="coach-terminal__headline">${esc(source.headline)}</p>
        <p class="coach-terminal__text">${esc(cut(source.body, 420))}</p>
        ${source.keep ? `<p class="coach-terminal__text"><b class="coach-terminal__key">לשמר:</b> ${esc(source.keep)}</p>` : ''}
        ${source.fix ? `<p class="coach-terminal__text"><b class="coach-terminal__key">לתקן:</b> ${esc(source.fix)}</p>` : ''}
      </div>
      ${byline}`;
  }

  /* An image that fails (EA crests are refused in some networks) leaves no broken icon: crests are removed,
     a portrait falls back to the monogram. CSP forbids inline onerror, so one capturing listener does it. */
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (img.classList.contains('match-row__crest')) img.remove();
    else if (img.classList.contains('dossier__portrait')) {
      const name = img.closest('.dossier')?.querySelector('.dossier__name')?.textContent || '?';
      img.outerHTML = `<span class="dossier__portrait dossier__monogram" aria-hidden="true" lang="en">${esc(monogram(name))}</span>`;
    }
  }, true);

  function init() {
    const data = window.HEBREWS_DATA;
    if (!data || !data.clubId) { $('#main').innerHTML = '<p class="panel">אין נתונים להצגה.</p>'; return; }
    const club = HB.buildClub(data);
    const matches = HB.buildMatches(data);
    const squad = HB.buildSquad(data, HB.aggregateRecent(matches));
    HB.setDisplayNames(squad);
    const rated = HB.competitive(matches);
    renderHero(club, matches);
    renderMatchDay(matches, squad);
    renderSquad(squad, rated);
    renderCoach(matches);
    document.dispatchEvent(new CustomEvent('demo:rendered'));
  }

  init();
})();
