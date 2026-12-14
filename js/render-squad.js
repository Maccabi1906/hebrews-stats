/* Squad cards, sortable player table, category leaders and single-match records. */
(function () {
  'use strict';
  const { esc, fmt, per, $, posLabel, nationLabel, ratingClass, formatDate } = window.HB;

  const MIN_GAMES = 20;

  /* ---------- player cards: three views of the same player ----------
   * career   EA's own numbers for the club career (what the game shows).
   * league   our numbers from the saved league matches.
   * playoff  the same, from the saved playoff matches.
   * "הדירוג שלנו" (our 1-10 rating) is always a separate block, so it is never mistaken for an EA number.
   */
  const SCOPES = [['career', 'קריירה במועדון'], ['league', 'ליגה'], ['playoff', 'פלייאוף']];
  const SCOPE_NOTE = {
    career: 'נתוני EA לכל הקריירה במועדון, כמו שהם במשחק.',
    league: 'הנתונים שלנו מהמשחקים השמורים בליגה בלבד.',
    playoff: 'הנתונים שלנו מהמשחקים השמורים בפלייאוף בלבד.',
  };
  const ratio = (a, b) => (b ? a / b : null);
  const ratingText = (points) => window.HB.toRating(points).toLocaleString('he-IL', { minimumFractionDigits: 1 });

  /* The bars: [label, value for a player, digits, unit, lower is better]. Career reads EA's fields, the others our own totals. */
  const CAREER_BARS = [
    ['שערים למשחק', (p) => ratio(p.goals, p.games), 2, ''],
    ['בישולים למשחק', (p) => ratio(p.assists, p.games), 2, ''],
    ['שחקן המשחק', (p) => ratio(p.motm * 100, p.games), 0, '%'],
    ['דיוק מסירות', (p) => p.passPct, 0, '%'],
    ['הצלחת תיקולים', (p) => p.tacklePct, 0, '%'],
    ['דיוק בעיטות', (p) => p.shotPct, 0, '%'],
  ];
  const MATCH_BARS = [
    ['שערים למשחק', (r) => ratio(r.totals.goals, r.games), 2, ''],
    ['בישולים למשחק', (r) => ratio(r.totals.assists, r.games), 2, ''],
    ['כדורי עומק למשחק', (r) => ratio(r.totals.throughBalls, r.games), 1, ''],
    ['ניצול מצבים', (r) => r.efficiency.shotConversion, 0, '%'],
    ['דיוק מסירות', (r) => r.efficiency.passAccuracy, 0, '%'],
    ['איבודים למשחק', (r) => r.efficiency.lossesPerMatch, 1, '', true],
  ];

  /** Rows of "a player against the squad": his value, the squad average, and a bar from zero to the squad's best. */
  function compareBars(bars, player, pool) {
    return `<ul class="pcmp">${bars.map(([label, get, digits, unit, lower]) => {
      const mine = get(player);
      const values = pool.map(get).filter((v) => v !== null && v !== undefined);
      if (mine === null || mine === undefined || !values.length) return '';
      const avg = values.reduce((t, v) => t + v, 0) / values.length;
      const top = unit === '%' ? 100 : Math.max(...values, mine, 0.0001); /* percentages read against 100, rates against the squad's best */
      const better = lower ? mine <= avg : mine >= avg;
      const fmtv = (v) => `${v.toLocaleString('he-IL', { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit}`;
      return `<li class="pcmp-row ${better ? 'pcmp-good' : 'pcmp-bad'}">
        <span class="pcmp-label">${label}</span>
        <span class="pcmp-track" role="img" aria-label="${label}: ${fmtv(mine)}, ממוצע הקבוצה ${fmtv(avg)}"><i class="pcmp-fill" style="inline-size:${(mine / top) * 100}%"></i><i class="pcmp-avg" style="inset-inline-start:${(avg / top) * 100}%"></i></span>
        <b class="pcmp-val">${fmtv(mine)}</b>
        <small class="pcmp-note">ממוצע הקבוצה ${fmtv(avg)}</small>
      </li>`;
    }).join('')}</ul>`;
  }

  const state = { scope: 'career', matches: [], pick: null };
  const PICK_KEY = 'hb-squad-pick';

  function card(p, squad, ctx) {
    const recent = p.recent;
    const stat = (v, l) => `<div class="pc-stat"><b>${v}</b><span>${l}</span></div>`;
    const ours = ctx.ours.get(p.tag);
    const mine = ctx.rows.get(p.tag);
    const season = state.scope !== 'career';
    const head = `<header class="pc-head">
        <span class="pc-ovr" aria-label="דירוג EA כללי ${p.overall}"><small>OVR EA</small>${p.overall || '—'}</span>
        ${window.HB.avatarHtml(p.tag, 'pc-avatar')}
        <div class="pc-names">
          <h3 id="pc-${esc(p.tag)}"><bdi>${esc(p.proName)}</bdi></h3>
        </div>
        <span class="pc-pos">${posLabel(p.pos)}</span>
      </header>
      <p class="pc-bio">${nationLabel(p.nation)}${p.height ? `, ${p.height} ס״מ` : ''}</p>`;
    const ourBlock = `<div class="pc-ours">
        <span class="pc-ours-h">הדירוג שלנו</span>
        <b>${ours ? ratingText(ours.index) : '—'}</b>
        <small>${ours ? `מתוך 10, ממוצע ב-${fmt(ours.games)} משחקים שמורים${season ? ' מהסוג הזה' : ''}` : 'עוד אין משחקים שמורים'}</small>
      </div>`;
    if (!season) {
      return `<article class="pcard" aria-labelledby="pc-${esc(p.tag)}">${head}
      ${ourBlock}
      <section class="pc-src"><h4>נתוני EA, קריירה במועדון</h4>
        <div class="pc-stats">
          ${stat(fmt(p.games), 'משחקים')}
          ${stat(fmt(p.goals), 'שערים')}
          ${stat(fmt(p.assists), 'בישולים')}
          ${stat(p.winRate + '%', 'ניצחונות')}
          ${stat(fmt(p.motm), 'שחקן המשחק')}
          ${stat(`<span class="rating ${ratingClass(p.ratingAve)}">${p.ratingAve.toFixed(1)}</span>`, 'ציון EA ממוצע')}
        </div>
        ${compareBars(CAREER_BARS, p, squad.filter((s) => s.games >= MIN_GAMES))}
      </section>
      <button class="pc-more" type="button" data-player="${esc(p.tag)}">כל הנתונים של ${esc(p.proName)}</button>
      <footer class="pc-foot">
        ${recent
          ? `<span>${fmt(recent.games)} משחקים שמורים: ${fmt(recent.goals)} ש׳, ${fmt(recent.assists)} ב׳, ציון EA ${recent.ratingAve.toFixed(1)}</span>${window.HB.sparkline(recent.ratings)}`
          : '<span class="muted">לא שיחק במשחקים השמורים</span>'}
      </footer>
    </article>`;
    }
    return `<article class="pcard" aria-labelledby="pc-${esc(p.tag)}">${head}
      ${ourBlock}
      <section class="pc-src"><h4>הנתונים שלנו מהמשחקים השמורים (${state.scope === 'league' ? 'ליגה' : 'פלייאוף'})</h4>
        ${mine ? `<div class="pc-stats">
          ${stat(fmt(mine.games), 'משחקים')}
          ${stat(fmt(mine.wins), 'ניצחונות')}
          ${stat(fmt(mine.totals.goals), 'שערים')}
          ${stat(fmt(mine.totals.assists), 'בישולים')}
          ${stat(fmt(mine.totals.throughBalls), 'כדורי עומק')}
          ${stat(fmt(mine.totals.possessionLost), 'איבודים')}
        </div>
        ${compareBars(MATCH_BARS, mine, [...ctx.rows.values()])}` : '<p class="muted">לא שיחק במשחקים האלה.</p>'}
      </section>
      <button class="pc-more" type="button" data-player="${esc(p.tag)}">כל הנתונים של ${esc(p.proName)}</button>
    </article>`;
  }

  /** Per-player rows for the chosen scope, and our rating over all saved matches. */
  function context() {
    const { toRating: _rate, playerPeriod } = window.HB;
    const matches = state.matches.filter((m) => state.scope === 'career' || m.type === state.scope);
    const byName = (list) => new Map(playerPeriod(list).map((r) => [r.name, r]));
    return { rows: byName(matches), ours: byName(state.scope === 'career' ? state.matches : matches) };
  }

  function paintGrid(squad) {
    const ctx = context();
    const shown = state.scope === 'career' ? squad : squad.filter((p) => ctx.rows.has(p.tag));
    const empty = !shown.length ? `<p class="aw-nosum">עוד אין משחקי ${state.scope === 'playoff' ? 'פלייאוף' : 'ליגה'} שמורים. כשיהיו, הם יופיעו כאן.</p>` : '';
    $('#squad-note').textContent = SCOPE_NOTE[state.scope];
    /* One player at a time (owner, 2026-12-14): pick from the row of players, see his card. The choice is kept in the browser. */
    let pick = state.pick;
    if (!pick) { try { pick = localStorage.getItem(PICK_KEY); } catch (e) { /* private mode */ } }
    if (!shown.some((p) => p.tag === pick)) pick = shown[0] && shown[0].tag;
    state.pick = pick;
    const picker = `<div class="sq-pick" role="group" aria-label="בחירת שחקן">${shown.map((p) => `<button type="button" class="sq-pick__b" data-sq-pick="${esc(p.tag)}" aria-pressed="${p.tag === pick}">${window.HB.avatarHtml(p.tag, 'sq-pick__av') || '<span class="sq-pick__av sq-pick__av--none" aria-hidden="true"></span>'}<bdi>${esc(p.proName)}</bdi></button>`).join('')}</div>`;
    const chosen = shown.find((p) => p.tag === pick);
    $('#squad-grid').innerHTML = empty || `${picker}<div class="sq-one">${chosen ? card(chosen, squad, ctx) : ''}</div>`;
    window.HB.freshen($('#squad-grid'));
  }

  function renderSquadGrid(squad, matches = []) {
    state.matches = matches;
    const root = $('#squad-scope');
    root.innerHTML = SCOPES.map(([key, label]) => `<button role="tab" class="tab" aria-selected="${key === state.scope}" data-scope="${key}">${label}</button>`).join('');
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-scope]');
      if (!b) return;
      state.scope = b.dataset.scope;
      root.querySelectorAll('[data-scope]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      paintGrid(squad);
    });
    $('#squad-grid').addEventListener('click', (e) => {
      const b = e.target.closest('[data-sq-pick]');
      if (!b) return;
      state.pick = b.dataset.sqPick;
      try { localStorage.setItem(PICK_KEY, state.pick); } catch (err) { /* private mode */ }
      paintGrid(squad);
    });
    paintGrid(squad);
  }

  /* ---------- sortable table ---------- */
  const CAREER_COLS = [
    { key: 'proName', label: 'שחקן', text: true, cell: (p) => `<button class="link-btn" type="button" data-player="${esc(p.tag)}"><bdi>${esc(p.proName)}</bdi></button>` },
    { key: 'pos', label: 'עמדה', text: true, cell: (p) => posLabel(p.pos), group: 'general' },
    { key: 'overall', label: 'OVR' },
    { key: 'games', label: 'משחקים', group: 'general' },
    { key: 'goals', label: 'שערים', group: 'attack' },
    { key: 'assists', label: 'בישולים', group: 'attack' },
    { key: 'ga', label: 'ש+ב', get: (p) => p.goals + p.assists },
    { key: 'gpg', label: 'ש׳ למשחק', get: (p) => p.goals / Math.max(1, p.games), digits: 2, group: 'attack' },
    { key: 'ratingAve', label: 'ציון EA', digits: 1, cell: (p) => `<span class="rating ${ratingClass(p.ratingAve)}">${p.ratingAve.toFixed(1)}</span>` },
    { key: 'motm', label: 'MOTM', group: 'general' },
    { key: 'winRate', label: 'ניצחון %', group: 'general' },
    { key: 'passPct', label: 'מסירות %', group: 'passing' },
    { key: 'passesMade', label: 'מסירות', group: 'passing' },
    { key: 'tacklePct', label: 'תיקולים %', group: 'defense' },
    { key: 'tackles', label: 'תיקולים', group: 'defense' },
    { key: 'shotPct', label: 'בעיטות %', group: 'attack' },
    { key: 'redCards', label: 'אדומים', group: 'defense' },
  ];

  /* Our stored matches (owner, 2026-12-13): counts, not percentages, and the numbers only our event decoding gives
     (EA's own screens don't): shots on and off target, in and outside the box, failed passes, passes by direction,
     second assists, through balls, possession lost and won by area, out of position. Each group stays narrow enough
     for a phone. */
  const RECENT_COLS = [
    { key: 'name', label: 'שחקן', text: true, cell: (p) => `<bdi>${esc(window.HB.displayName(p.name))}</bdi>` },
    { key: 'games', label: 'משחקים', group: 'general' },
    { key: 'wins', label: 'ניצחונות', group: 'general' },
    { key: 'minutes', label: 'דקות', group: 'general', get: (p) => p.secondsPlayed / 60 },
    { key: 'mom', label: 'MOTM', group: 'general' },
    { key: 'shots', label: 'בעיטות', group: 'shots' },
    { key: 'shotsOn', label: 'למסגרת', group: 'shots' },
    { key: 'shotsOff', label: 'החוצה', group: 'shots' },
    { key: 'goals', label: 'שערים', group: 'shots' },
    /* Owner asked for it on the shots group (2026-12-13): goals from shots, the site's "ניצול מצבים". */
    { key: 'conversion', label: 'ניצול<br>מצבים', group: 'shots', get: (p) => (p.shots ? (100 * (p.goals || 0)) / p.shots : 0), cell: (p) => (p.shots ? `${fmt((100 * (p.goals || 0)) / p.shots, 0)}%` : '–') },
    { key: 'shotsInBox', label: 'מהרחבה', group: 'shots' },
    { key: 'assists', label: 'בישולים', group: 'create' },
    { key: 'secondAssists', label: 'בישול שני', group: 'create' },
    { key: 'throughBalls', label: 'כדורי עומק', group: 'create' },
    { key: 'beats', label: 'דריבל מוצלח על שחקן', group: 'create' }, /* owner's name for EA event 112 (was "עקיפות") */
    { key: 'dribbles', label: 'דריבלים', group: 'create' },
    { key: 'passesmade', label: 'מוצלחות', group: 'passing' },
    { key: 'passFailed', label: 'כושלות', group: 'passing', get: (p) => Math.max(0, (p.passattempts || 0) - (p.passesmade || 0)) },
    { key: 'passFwdOk', label: 'קדימה', group: 'passing' },
    { key: 'passBackSide', label: 'אחורה ולצד', group: 'passing', get: (p) => (p.passBackOk || 0) + (p.passSideOk || 0) },
    { key: 'passLongOk', label: 'ארוכות', group: 'passing' },
    { key: 'possessionLost', label: 'איבודים', group: 'ball' },
    { key: 'lostDef', label: 'ליד השער שלנו', group: 'ball' },
    { key: 'lostMid', label: 'באמצע', group: 'ball' },
    { key: 'lostAtt', label: 'בהתקפה', group: 'ball' },
    { key: 'possessionWon', label: 'זכיות בכדור', group: 'ball' },
    { key: 'tacklesmade', label: 'תיקולים', group: 'defense' },
    { key: 'tackleFailed', label: 'תיקולים שנכשלו', group: 'defense', get: (p) => Math.max(0, (p.tackleattempts || 0) - (p.tacklesmade || 0)) },
    { key: 'interceptions', label: 'חטיפות', group: 'defense' },
    { key: 'wonDef', label: 'זכיות ליד השער שלנו', group: 'defense' },
    { key: 'outOfPosition', label: 'יציאות מעמדה', group: 'defense' },
  ];
  const RECENT_GROUPS = [['general', 'כללי'], ['shots', 'בעיטות'], ['create', 'יצירה'], ['passing', 'מסירות'], ['ball', 'איבודים וזכיות'], ['defense', 'הגנה'], ['all', 'הכל']];

  const valueOf = (col, p) => (col.get ? col.get(p) : p[col.key]);

  /* Column groups: on a phone the table shows the name plus one group, so it fits the screen with no sideways scroll. */
  const GROUPS = [['general', 'כללי'], ['attack', 'התקפה'], ['passing', 'מסירות וכדור'], ['defense', 'הגנה'], ['all', 'הכל']];
  const PHONE = window.matchMedia('(max-width: 760px)');
  const visibleCols = (cols, group) => (group === 'all' ? cols : [cols[0], ...cols.filter((c) => c.group === group)]);

  function renderTable(state) {
    const cols = visibleCols(state.scope === 'career' ? CAREER_COLS : RECENT_COLS, state.group);
    /* Saved matches by position: each player's numbers only from the matches he played in that position (owner, 2026-12-14).
       EA career: EA's favourite position, as before. */
    const byRole = state.scope !== 'career' && state.pos !== 'all';
    const source = state.scope === 'career' ? state.squad
      : byRole ? (state.roleCache[state.pos] = state.roleCache[state.pos] || window.HB.aggregateRecent(state.matches, state.pos)) : state.recent;
    const rows = source
      .filter((p) => byRole || state.pos === 'all' || String(p.pos).toLowerCase() === state.pos)
      .slice()
      .sort((a, b) => {
        const col = cols.find((c) => c.key === state.sort) || cols[1]; /* sort column hidden by the group: first visible one */
        const av = valueOf(col, a), bv = valueOf(col, b);
        const cmp = col.text ? String(av).localeCompare(String(bv), 'he') : av - bv;
        return state.dir === 'asc' ? cmp : -cmp;
      });
    const head = cols.map((c) => {
      const sorted = c.key === state.sort;
      const aria = sorted ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none';
      return `<th scope="col" aria-sort="${aria}"><button data-sort="${c.key}">${c.label}${sorted ? `<i aria-hidden="true">${state.dir === 'asc' ? '▲' : '▼'}</i>` : ''}</button></th>`;
    }).join('');
    const body = rows.map((p) => `<tr data-name="${esc(p.tag || p.name)}">${cols.map((c, i) => {
      const content = c.cell ? c.cell(p) : fmt(valueOf(c, p), c.digits || 0);
      return i === 0 ? `<th scope="row">${content}</th>` : `<td>${content}</td>`;
    }).join('')}</tr>`).join('');
    $('#stats-table').dataset.group = state.group;
    window.HB.freshen($('#stats-table'));
    $('#stats-table').innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" class="empty">אין שחקנים בסינון הזה.</td></tr>`}</tbody>`;
  }

  function setupTable(squad, recent, matches = []) {
    const state = { scope: 'recent', pos: 'all', group: PHONE.matches ? 'general' : 'all', sort: 'games', dir: 'desc', squad, recent, matches, roleCache: {} };
    const groupRoot = $('#table-group');
    const paintGroups = () => {
      const groups = state.scope === 'career' ? GROUPS : RECENT_GROUPS;
      if (!groups.some(([k]) => k === state.group)) state.group = PHONE.matches ? 'general' : 'all';
      groupRoot.innerHTML = groups.map(([k, label]) =>
        `<button class="chip" aria-pressed="${k === state.group}" data-group="${k}">${label}</button>`).join('');
    };
    paintGroups();
    groupRoot.addEventListener('click', (e) => {
      const b = e.target.closest('[data-group]');
      if (!b) return;
      state.group = b.dataset.group;
      paintGroups();
      renderTable(state);
    });
    const scopeRoot = $('#table-scope');
    scopeRoot.innerHTML = `
      <button role="tab" class="tab" aria-selected="true" data-scope="recent">משחקים שמורים</button>
      <button role="tab" class="tab" aria-selected="false" data-scope="career">קריירה במועדון (EA)</button>`;
    const posRoot = $('#table-pos');
    const ROLE_ORDER = ['forward', 'midfielder', 'defender', 'goalkeeper'];
    const paintPositions = () => {
      const roleOf = window.HB.roleOf;
      const found = state.scope === 'career' || !roleOf
        ? new Set(squad.map((p) => String(p.pos).toLowerCase()))
        : new Set(matches.flatMap((m) => m.ourPlayers.map((l) => roleOf(l))));
      const positions = ['all', ...ROLE_ORDER.filter((r) => found.has(r)), ...[...found].filter((r) => !ROLE_ORDER.includes(r))];
      if (!positions.includes(state.pos)) state.pos = 'all';
      posRoot.innerHTML = positions.map((p) =>
        `<button class="chip" aria-pressed="${p === state.pos}" data-pos="${esc(p)}">${p === 'all' ? 'כל העמדות' : posLabel(p)}</button>`).join('');
    };
    paintPositions();

    scopeRoot.addEventListener('click', (e) => {
      const b = e.target.closest('[data-scope]');
      if (!b) return;
      state.scope = b.dataset.scope;
      state.sort = 'games';
      state.dir = 'desc';
      scopeRoot.querySelectorAll('[data-scope]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      paintGroups();
      paintPositions();
      renderTable(state);
    });
    posRoot.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pos]');
      if (!b) return;
      state.pos = b.dataset.pos;
      posRoot.querySelectorAll('[data-pos]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      renderTable(state);
    });
    $('#stats-table').addEventListener('click', (e) => {
      const b = e.target.closest('[data-sort]');
      if (!b) return;
      const key = b.dataset.sort;
      state.dir = state.sort === key && state.dir === 'desc' ? 'asc' : 'desc';
      state.sort = key;
      renderTable(state);
    });
    renderTable(state);
  }

  /* ---------- single-match records ---------- */
  function renderSingleRecords(matches) {
    const lines = matches.flatMap((m) => m.ourPlayers.map((p) => ({ ...p, match: m })));
    if (!lines.length) {
      $('#single-records').innerHTML = '';
      return;
    }
    const best = (fn) => lines.reduce((a, b) => (fn(b) > fn(a) ? b : a));
    const ctx = (l) => `מול <bdi>${esc(l.match.opponent.name)}</bdi>, ${formatDate(l.match.timestamp)}`;
    const bigWin = matches.reduce((a, b) => (b.gf - b.ga > a.gf - a.ga ? b : a));
    const mostGoals = matches.reduce((a, b) => (b.gf > a.gf ? b : a));
    const rec = (title, value, who, where) =>
      `<div class="record"><span class="record-title">${title}</span><span class="record-value">${value}</span><span class="record-who">${who}</span><span class="record-ctx">${where}</span></div>`;
    const topRating = best((l) => l.rating);
    const topGoals = best((l) => l.goals * 10 + l.rating);
    const topAssists = best((l) => l.assists * 10 + l.rating);
    const topPasses = best((l) => l.passesmade);
    $('#single-records').innerHTML = `<h3 class="sr-h">שיאי משחק בודד</h3><div class="records">
      ${rec('ציון EA הגבוה', topRating.rating.toFixed(1), `<bdi>${esc(window.HB.displayName(topRating.name))}</bdi>`, ctx(topRating))}
      ${rec('הכי הרבה שערים', fmt(topGoals.goals), `<bdi>${esc(window.HB.displayName(topGoals.name))}</bdi>`, ctx(topGoals))}
      ${rec('הכי הרבה בישולים', fmt(topAssists.assists), `<bdi>${esc(window.HB.displayName(topAssists.name))}</bdi>`, ctx(topAssists))}
      ${rec('הכי הרבה מסירות', fmt(topPasses.passesmade), `<bdi>${esc(window.HB.displayName(topPasses.name))}</bdi>`, ctx(topPasses))}
      ${rec('הניצחון הגדול', `<span dir="ltr">${bigWin.gf}–${bigWin.ga}</span>`, `מול <bdi>${esc(bigWin.opponent.name)}</bdi>`, formatDate(bigWin.timestamp))}
      ${rec('הכי הרבה שערים במשחק', fmt(mostGoals.gf), `מול <bdi>${esc(mostGoals.opponent.name)}</bdi>`, `<bdi dir="ltr">${mostGoals.gf}–${mostGoals.ga}</bdi>, ${formatDate(mostGoals.timestamp)}`)}
    </div>`;
  }

  window.HB = Object.assign(window.HB, { renderSquadGrid, setupTable, renderSingleRecords });
})();
