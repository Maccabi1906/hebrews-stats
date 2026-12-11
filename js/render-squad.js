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
    { key: 'pos', label: 'עמדה', text: true, cell: (p) => posLabel(p.pos) },
    { key: 'overall', label: 'OVR' },
    { key: 'games', label: 'משחקים' },
    { key: 'goals', label: 'שערים' },
    { key: 'assists', label: 'בישולים' },
    { key: 'ga', label: 'ש+ב', get: (p) => p.goals + p.assists },
    { key: 'gpg', label: 'ש׳ למשחק', get: (p) => p.goals / Math.max(1, p.games), digits: 2 },
    { key: 'ratingAve', label: 'ציון', digits: 1, cell: (p) => `<span class="rating ${ratingClass(p.ratingAve)}">${p.ratingAve.toFixed(1)}</span>` },
    { key: 'motm', label: 'MOTM' },
    { key: 'winRate', label: 'ניצחון %' },
    { key: 'passPct', label: 'מסירות %' },
    { key: 'passesMade', label: 'מסירות' },
    { key: 'tacklePct', label: 'תיקולים %' },
    { key: 'tackles', label: 'תיקולים' },
    { key: 'shotPct', label: 'בעיטות %' },
    { key: 'redCards', label: 'אדומים' },
  ];

  const RECENT_COLS = [
    { key: 'name', label: 'שחקן', text: true, cell: (p) => `<bdi>${esc(p.name)}</bdi>` },
    { key: 'pos', label: 'עמדה', text: true, cell: (p) => posLabel(p.pos) },
    { key: 'games', label: 'משחקים' },
    { key: 'goals', label: 'שערים' },
    { key: 'assists', label: 'בישולים' },
    { key: 'ratingAve', label: 'ציון', digits: 1, cell: (p) => `<span class="rating ${ratingClass(p.ratingAve)}">${p.ratingAve.toFixed(1)}</span>` },
    { key: 'mom', label: 'MOTM' },
    { key: 'shots', label: 'בעיטות' },
    { key: 'shotConv', label: 'המרה %', get: (p) => (p.shots ? (p.goals / p.shots) * 100 : 0) },
    { key: 'passPct', label: 'מסירות %', get: (p) => (p.passattempts ? (p.passesmade / p.passattempts) * 100 : 0) },
    { key: 'passesmade', label: 'מסירות' },
    { key: 'tacklePct', label: 'תיקולים %', get: (p) => (p.tackleattempts ? (p.tacklesmade / p.tackleattempts) * 100 : 0) },
    { key: 'tacklesmade', label: 'תיקולים' },
    { key: 'shotsOn', label: 'למסגרת' },
    { key: 'dribbles', label: 'דריבלים' },
    { key: 'interceptions', label: 'חטיפות' },
    { key: 'possessionLost', label: 'איבודים' },
    { key: 'foulsConceded', label: 'עבירות' },
    { key: 'minutes', label: 'דקות', get: (p) => p.secondsPlayed / 60 },
  ];

  const valueOf = (col, p) => (col.get ? col.get(p) : p[col.key]);

  function renderTable(state) {
    const cols = state.scope === 'career' ? CAREER_COLS : RECENT_COLS;
    const source = state.scope === 'career' ? state.squad : state.recent;
    const rows = source
      .filter((p) => state.pos === 'all' || String(p.pos).toLowerCase() === state.pos)
      .slice()
      .sort((a, b) => {
        const col = cols.find((c) => c.key === state.sort) || cols[3];
        const av = valueOf(col, a), bv = valueOf(col, b);
        const cmp = col.text ? String(av).localeCompare(String(bv), 'he') : av - bv;
        return state.dir === 'asc' ? cmp : -cmp;
      });
    const head = cols.map((c) => {
      const sorted = c.key === state.sort;
      const aria = sorted ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none';
      return `<th scope="col" aria-sort="${aria}"><button data-sort="${c.key}">${c.label}${sorted ? `<i aria-hidden="true">${state.dir === 'asc' ? '▲' : '▼'}</i>` : ''}</button></th>`;
    }).join('');
    const body = rows.map((p) => `<tr data-name="${esc(p.tag)}">${cols.map((c, i) => {
      const content = c.cell ? c.cell(p) : fmt(valueOf(c, p), c.digits || 0);
      return i === 0 ? `<th scope="row">${content}</th>` : `<td>${content}</td>`;
    }).join('')}</tr>`).join('');
    $('#stats-table').innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" class="empty">אין שחקנים בסינון הזה.</td></tr>`}</tbody>`;
  }

  function setupTable(squad, recent) {
    const state = { scope: 'career', pos: 'all', sort: 'games', dir: 'desc', squad, recent };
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

  /* ---------- leaders & records ---------- */
  function leader(squad, label, fn, show) {
    const pool = squad.filter((p) => p.games >= MIN_GAMES);
    if (!pool.length) return '';
    const top = pool.reduce((best, p) => (fn(p) > fn(best) ? p : best));
    return `<div class="leader"><span class="leader-cat">${label}</span><span class="leader-val">${show(top)}</span><span class="leader-name"><bdi>${esc(top.proName)}</bdi></span></div>`;
  }

  function renderLeaders(squad) {
    $('#leaders').innerHTML = [
      leader(squad, 'מלך השערים', (p) => p.goals, (p) => fmt(p.goals)),
      leader(squad, 'מלך הבישולים', (p) => p.assists, (p) => fmt(p.assists)),
      leader(squad, 'הכי הרבה שחקן המשחק', (p) => p.motm, (p) => fmt(p.motm)),
      leader(squad, 'שערים למשחק', (p) => p.goals / p.games, (p) => per(p.goals, p.games)),
      leader(squad, 'ציון ממוצע', (p) => p.ratingAve, (p) => p.ratingAve.toFixed(1)),
      leader(squad, 'דיוק מסירות', (p) => p.passPct, (p) => p.passPct + '%'),
      leader(squad, 'הצלחת תיקולים', (p) => p.tacklePct, (p) => p.tacklePct + '%'),
      leader(squad, 'הכי הרבה משחקים', (p) => p.games, (p) => fmt(p.games)),
    ].join('');
    $('#ga-chart').innerHTML = window.HB.goalsAssistsChart(squad);
  }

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

  window.HB = Object.assign(window.HB, { renderSquadGrid, setupTable, renderLeaders, renderSingleRecords });
})();
