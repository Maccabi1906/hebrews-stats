/* Squad cards, sortable player table, category leaders and single-match records. */
(function () {
  'use strict';
  const { esc, fmt, per, $, posLabel, nationLabel, ratingClass, formatDate } = window.HB;

  const MIN_GAMES = 20;

  function radarAxes(p, squad) {
    const eligible = squad.filter((s) => s.games >= MIN_GAMES);
    const pool = eligible.length ? eligible : squad;
    const maxOf = (fn) => Math.max(0.0001, ...pool.map(fn));
    const gpg = (s) => s.goals / Math.max(1, s.games);
    const apg = (s) => s.assists / Math.max(1, s.games);
    const mpg = (s) => s.motm / Math.max(1, s.games);
    return [
      { label: 'שערים', value: gpg(p) / maxOf(gpg) },
      { label: 'בישולים', value: apg(p) / maxOf(apg) },
      { label: 'מסירות', value: p.passPct / 100 },
      { label: 'תיקולים', value: p.tacklePct / 100 },
      { label: 'בעיטות', value: p.shotPct / 100 },
      { label: 'MOTM', value: mpg(p) / maxOf(mpg) },
    ].map((a) => ({ ...a, value: Math.min(1, a.value) }));
  }

  function card(p, squad) {
    const recent = p.recent;
    const stat = (v, l) => `<div class="pc-stat"><b>${v}</b><span>${l}</span></div>`;
    return `<article class="pcard" aria-labelledby="pc-${esc(p.tag)}">
      <header class="pc-head">
        <span class="pc-ovr" aria-label="דירוג כללי ${p.overall}">${p.overall || '—'}</span>
        <div class="pc-names">
          <h3 id="pc-${esc(p.tag)}"><bdi>${esc(p.proName)}</bdi></h3>
          <p><bdi>${esc(p.tag)}</bdi></p>
        </div>
        <span class="pc-pos">${posLabel(p.pos)}</span>
      </header>
      <p class="pc-bio">${nationLabel(p.nation)}${p.height ? `, ${p.height} ס״מ` : ''}</p>
      <div class="pc-body">
        ${window.HB.radar(radarAxes(p, squad), `פרופיל של ${p.proName}`)}
        <div class="pc-stats">
          ${stat(fmt(p.games), 'משחקים')}
          ${stat(fmt(p.goals), 'שערים')}
          ${stat(fmt(p.assists), 'בישולים')}
          ${stat(`<span class="rating ${ratingClass(p.ratingAve)}">${p.ratingAve.toFixed(1)}</span>`, 'ציון ממוצע')}
          ${stat(fmt(p.motm), 'שחקן המשחק')}
          ${stat(p.winRate + '%', 'ניצחונות')}
        </div>
      </div>
      <button class="pc-more" type="button" data-player="${esc(p.tag)}">כל הנתונים של ${esc(p.proName)}</button>
      <footer class="pc-foot">
        ${recent
          ? `<span>${fmt(recent.games)} משחקים אחרונים: ${fmt(recent.goals)} ש׳, ${fmt(recent.assists)} ב׳, ציון ${recent.ratingAve.toFixed(1)}</span>${window.HB.sparkline(recent.ratings)}`
          : '<span class="muted">לא שיחק במשחקים השמורים</span>'}
      </footer>
    </article>`;
  }

  function renderSquadGrid(squad) {
    $('#squad-grid').innerHTML = squad.map((p) => card(p, squad)).join('');
  }

  /* ---------- sortable table ---------- */
  const CAREER_COLS = [
    { key: 'proName', label: 'שחקן', text: true, cell: (p) => `<button class="link-btn" type="button" data-player="${esc(p.tag)}"><bdi>${esc(p.proName)}</bdi></button><small><bdi>${esc(p.tag)}</bdi></small>` },
    { key: 'pos', label: 'עמדה', text: true, cell: (p) => posLabel(p.pos), group: 'general' },
    { key: 'overall', label: 'OVR' },
    { key: 'games', label: 'משחקים', group: 'general' },
    { key: 'goals', label: 'שערים', group: 'attack' },
    { key: 'assists', label: 'בישולים', group: 'attack' },
    { key: 'ga', label: 'ש+ב', get: (p) => p.goals + p.assists },
    { key: 'gpg', label: 'ש׳ למשחק', get: (p) => p.goals / Math.max(1, p.games), digits: 2, group: 'attack' },
    { key: 'ratingAve', label: 'ציון', digits: 1, cell: (p) => `<span class="rating ${ratingClass(p.ratingAve)}">${p.ratingAve.toFixed(1)}</span>` },
    { key: 'motm', label: 'MOTM', group: 'general' },
    { key: 'winRate', label: 'ניצחון %', group: 'general' },
    { key: 'passPct', label: 'מסירות %', group: 'passing' },
    { key: 'passesMade', label: 'מסירות', group: 'passing' },
    { key: 'tacklePct', label: 'תיקולים %', group: 'defense' },
    { key: 'tackles', label: 'תיקולים', group: 'defense' },
    { key: 'shotPct', label: 'בעיטות %', group: 'attack' },
    { key: 'redCards', label: 'אדומים', group: 'defense' },
  ];

  const RECENT_COLS = [
    { key: 'name', label: 'שחקן', text: true, cell: (p) => `<bdi>${esc(p.name)}</bdi>` },
    { key: 'pos', label: 'עמדה', text: true, cell: (p) => posLabel(p.pos), group: 'general' },
    { key: 'games', label: 'משחקים', group: 'general' },
    { key: 'goals', label: 'שערים', group: 'attack' },
    { key: 'assists', label: 'בישולים', group: 'attack' },
    { key: 'ratingAve', label: 'ציון', digits: 1, cell: (p) => `<span class="rating ${ratingClass(p.ratingAve)}">${p.ratingAve.toFixed(1)}</span>` },
    { key: 'mom', label: 'MOTM', group: 'general' },
    { key: 'shots', label: 'בעיטות', group: 'attack' },
    { key: 'shotConv', label: 'ניצול מצבים %', group: 'attack', get: (p) => (p.shots ? (p.goals / p.shots) * 100 : 0) },
    { key: 'passPct', label: 'מסירות %', group: 'passing', get: (p) => (p.passattempts ? (p.passesmade / p.passattempts) * 100 : 0) },
    { key: 'passesmade', label: 'מסירות', group: 'passing' },
    { key: 'tacklePct', label: 'תיקולים %', group: 'defense', get: (p) => (p.tackleattempts ? (p.tacklesmade / p.tackleattempts) * 100 : 0) },
    { key: 'tacklesmade', label: 'תיקולים', group: 'defense' },
    { key: 'shotsOn', label: 'למסגרת' },
    { key: 'dribbles', label: 'דריבלים', group: 'passing' },
    { key: 'interceptions', label: 'חטיפות', group: 'defense' },
    { key: 'possessionLost', label: 'איבודים', group: 'passing' },
    { key: 'foulsConceded', label: 'עבירות', group: 'defense' },
    { key: 'minutes', label: 'דקות', group: 'general', get: (p) => p.secondsPlayed / 60 },
  ];

  const valueOf = (col, p) => (col.get ? col.get(p) : p[col.key]);

  /* Column groups: on a phone the table shows the name plus one group, so it fits the screen with no sideways scroll. */
  const GROUPS = [['general', 'כללי'], ['attack', 'התקפה'], ['passing', 'מסירות וכדור'], ['defense', 'הגנה'], ['all', 'הכל']];
  const PHONE = window.matchMedia('(max-width: 760px)');
  const visibleCols = (cols, group) => (group === 'all' ? cols : [cols[0], ...cols.filter((c) => c.group === group)]);

  function renderTable(state) {
    const cols = visibleCols(state.scope === 'career' ? CAREER_COLS : RECENT_COLS, state.group);
    const source = state.scope === 'career' ? state.squad : state.recent;
    const rows = source
      .filter((p) => state.pos === 'all' || String(p.pos).toLowerCase() === state.pos)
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
    $('#stats-table').innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" class="empty">אין שחקנים בסינון הזה.</td></tr>`}</tbody>`;
  }

  function setupTable(squad, recent) {
    const state = { scope: 'career', pos: 'all', group: PHONE.matches ? 'general' : 'all', sort: 'games', dir: 'desc', squad, recent };
    const groupRoot = $('#table-group');
    const paintGroups = () => {
      groupRoot.innerHTML = GROUPS.map(([k, label]) =>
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
      <button role="tab" class="tab" aria-selected="true" data-scope="career">קריירה במועדון</button>
      <button role="tab" class="tab" aria-selected="false" data-scope="recent">משחקים שמורים</button>`;
    const positions = ['all', ...new Set(squad.map((p) => String(p.pos).toLowerCase()))];
    const posRoot = $('#table-pos');
    posRoot.innerHTML = positions.map((p) =>
      `<button class="chip" aria-pressed="${p === 'all'}" data-pos="${esc(p)}">${p === 'all' ? 'כל העמדות' : posLabel(p)}</button>`).join('');

    scopeRoot.addEventListener('click', (e) => {
      const b = e.target.closest('[data-scope]');
      if (!b) return;
      state.scope = b.dataset.scope;
      state.sort = 'games';
      state.dir = 'desc';
      scopeRoot.querySelectorAll('[data-scope]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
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
      ${rec('הציון הגבוה', topRating.rating.toFixed(1), `<bdi>${esc(topRating.name)}</bdi>`, ctx(topRating))}
      ${rec('הכי הרבה שערים', fmt(topGoals.goals), `<bdi>${esc(topGoals.name)}</bdi>`, ctx(topGoals))}
      ${rec('הכי הרבה בישולים', fmt(topAssists.assists), `<bdi>${esc(topAssists.name)}</bdi>`, ctx(topAssists))}
      ${rec('הכי הרבה מסירות', fmt(topPasses.passesmade), `<bdi>${esc(topPasses.name)}</bdi>`, ctx(topPasses))}
      ${rec('הניצחון הגדול', `<span dir="ltr">${bigWin.gf}–${bigWin.ga}</span>`, `מול <bdi>${esc(bigWin.opponent.name)}</bdi>`, formatDate(bigWin.timestamp))}
      ${rec('הכי הרבה שערים במשחק', fmt(mostGoals.gf), `מול <bdi>${esc(mostGoals.opponent.name)}</bdi>`, `<bdi dir="ltr">${mostGoals.gf}–${mostGoals.ga}</bdi>, ${formatDate(mostGoals.timestamp)}`)}
    </div>`;
  }

  window.HB = Object.assign(window.HB, { renderSquadGrid, setupTable, renderSingleRecords });
})();
