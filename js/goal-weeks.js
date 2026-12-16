/*
 * The coach's goals as weekly missions (owner, 2026-12-15). One place for the goal measures, the realistic weekly step
 * and the weekly goals race, used by the personal area (js/ix-me.js), by the awards view (the goals champion) and by
 * the coach's scripts (scripts/load-model.mjs), so the site and the coach count the same thing. No DOM in this file.
 */
(function () {
  'use strict';
  /* The coach's goal measures, read from a player's lines (the same measures as scripts/period-goals.mjs). */
  function readers(H) {
    const p90 = (rows, f) => { const sec = rows.reduce((n, x) => n + (x.l.secondsPlayed || 0), 0); return sec ? (rows.reduce((n, x) => n + f(x.l), 0) / sec) * 5400 : null; };
    const rating = (version) => (rows) => (rows.length ? H.toRating(rows.reduce((n, x) => n + H.performanceIndex(x.l, x.m, version ? { version } : undefined).score, 0) / rows.length) : null);
    const READ = {
      'דירוג ביצוע ממוצע': rating(null),
      'ניצול מצבים (אחוז השערים מתוך הבעיטות)': (rows) => { const sh = rows.reduce((n, x) => n + (x.l.shots || 0), 0); return sh >= 8 ? (rows.reduce((n, x) => n + (x.l.goals || 0), 0) / sh) * 100 : null; },
      'שערים ל-90 דקות': (rows) => p90(rows, (l) => l.goals || 0),
      'בישולים ובישולים שניים ל-90 דקות': (rows) => p90(rows, (l) => (l.assists || 0) + (l.secondAssists || 0)),
      'כדורי עומק ל-90 דקות': (rows) => p90(rows, (l) => l.throughBalls || 0),
      'תיקולים, חטיפות וזכיות בכדור ל-90 דקות': (rows) => p90(rows, (l) => (l.tacklesWon || 0) + (l.interceptions || 0) + (l.possessionWon || 0)),
      'איבודים ל-90 דקות': (rows) => p90(rows, (l) => l.possessionLost || 0),
      'איבודים בחלק ההגנתי שלנו ל-90 דקות': (rows) => p90(rows, (l) => l.lostDef || 0),
      'מעורבות בשערים ל-90 דקות (שערים, בישולים ובישולים שניים)': (rows) => p90(rows, (l) => (l.goals || 0) + (l.assists || 0) + (l.secondAssists || 0)),
      'דיוק מסירות (אחוז המסירות המוצלחות)': (rows) => { const a = rows.reduce((n, x) => n + (x.l.passattempts || 0), 0); return a >= 30 ? (rows.reduce((n, x) => n + (x.l.passesmade || 0), 0) / a) * 100 : null; },
    };
    /* Rating version 9 (owner, 2026-12-16) moved the whole scale up about a point. A rating goal the coach set before that, on the
       version 8 scale, is still measured on version 8 (the rating from our data alone), so it is not met just because the scale moved.
       Goals set from then on, and the fillers computed now, are on the current rating. */
    const readFor = (g, profile) => (g && g.measure === RATING_MEASURE && !g.auto && profile && Date.parse(profile.generatedAt || 0) < V9_ALL_AT ? rating(8) : READ[g && g.measure]);
    return { READ, p90, readFor };
  }
  const RATING_MEASURE = 'דירוג ביצוע ממוצע';
  const V9_ALL_AT = Date.parse('2026-12-16T04:00:00Z'); /* when every match moved to rating version 9 */
  const ROLE_OF = { 'חלוץ': 'forward', 'קשר': 'midfielder', 'מגן': 'defender', 'שוער': 'goalkeeper' };
  const DOWN = ['איבודים ל-90 דקות', 'איבודים בחלק ההגנתי שלנו ל-90 דקות'];
  const shown = (measure, v) => (v === null ? null : (measure.includes('אחוז') ? Math.round(v) : Math.round(v * 10) / 10));

  /* The team's goal measures (the same as TEAM_MEASURES in scripts/period-goals.mjs). */
  function teamReaders() {
    const lost = (m) => m.ourPlayers.reduce((n, p) => n + (p.lostDef || 0), 0);
    return {
      'אחוז ניצחונות': { up: true, read: (ms) => (ms.length ? (ms.filter((m) => m.result === 'W').length / ms.length) * 100 : null) },
      'שערים שלנו למשחק': { up: true, read: (ms) => (ms.length ? ms.reduce((n, m) => n + m.gf, 0) / ms.length : null) },
      'שערים שספגנו למשחק': { up: false, read: (ms) => (ms.length ? ms.reduce((n, m) => n + m.ga, 0) / ms.length : null) },
      'ניצול מצבים של הקבוצה (אחוז)': { up: true, read: (ms) => { const sh = ms.reduce((n, m) => n + m.ourPlayers.reduce((k, p) => k + (p.shots || 0), 0), 0); return sh ? (ms.reduce((n, m) => n + m.gf, 0) / sh) * 100 : null; } },
      'איבודים בחלק ההגנתי שלנו למשחק': { up: false, read: (ms) => (ms.length ? ms.reduce((n, m) => n + lost(m), 0) / ms.length : null) },
    };
  }

  /* The weekly goals race (owner, 2026-12-15): for every gaming week since the coach set his goals, how many of his own
     goals each player met in that week's matches. A goal for one position is read only on his matches in that position,
     a per-90 goal needs 2 matches in the week, a percentage keeps its own minimum. Everyone is measured against his own
     goals, so the race is fair between a leader and a player who is still building. The champion is named when the week is over. */
  const WEEK_MIN = 2;
  /* A realistic weekly step (owner, 2026-12-15): the coach's goal is for the whole period, so the week's mission is a quarter
     of the way from where the player stood to that goal, and the next week's step is already known: one more quarter. */
  const WEEK_STEP = 0.25;
  function weekStep(g, steps = 1) {
    if (typeof g.from !== 'number' || typeof g.target !== 'number') return g.target;
    const pct = g.measure.includes('אחוז'); const k = pct ? 1 : 10; const r = (v) => Math.round(v * k) / k;
    const dir = g.target >= g.from ? 1 : -1;
    let v = r(g.from + (g.target - g.from) * Math.min(1, WEEK_STEP * steps));
    if (v === r(g.from)) v = r(g.from + (dir * steps) / k);
    return dir > 0 ? Math.min(v, g.target) : Math.max(v, g.target);
  }
  /* The same number of goals for every player (owner, 2026-12-15: the same count, the content stays personal). The coach's
     goals come first. A player with fewer than GOALS_EACH gets completion goals computed here by the coach's own menu
     formula (scripts/period-goals.mjs `option`): where the measure stood in his last 15 matches before the assessment,
     his best run of 5 in a row, and a target halfway. First the measures that mean the same in every position, then
     the measures of his main position. They are marked `auto`, and the coach replaces them at his next assessment. */
  const GOALS_EACH = 4; const MENU_WINDOW = 15; const RUN = 5;
  const SHARED = ['דירוג ביצוע ממוצע', 'מעורבות בשערים ל-90 דקות (שערים, בישולים ובישולים שניים)', 'דיוק מסירות (אחוז המסירות המוצלחות)', 'איבודים בחלק ההגנתי שלנו ל-90 דקות'];
  const BY_ROLE = {
    forward: ['שערים ל-90 דקות', 'ניצול מצבים (אחוז השערים מתוך הבעיטות)', 'בישולים ובישולים שניים ל-90 דקות', 'איבודים ל-90 דקות'],
    midfielder: ['בישולים ובישולים שניים ל-90 דקות', 'כדורי עומק ל-90 דקות', 'תיקולים, חטיפות וזכיות בכדור ל-90 דקות', 'איבודים ל-90 דקות', 'שערים ל-90 דקות'],
    defender: ['תיקולים, חטיפות וזכיות בכדור ל-90 דקות', 'כדורי עומק ל-90 דקות', 'איבודים ל-90 דקות'],
    goalkeeper: [],
  };
  const ROLE_HE = { forward: 'חלוץ', midfielder: 'קשר', defender: 'מגן', goalkeeper: 'שוער' };
  function fullGoals(all, profile, p) {
    const H = window.HB;
    const own = (p && p.goals) || [];
    if (!p || own.length >= GOALS_EACH || !profile) return own;
    const { READ } = readers(H);
    const before = all.slice().sort((x, y) => x.timestamp - y.timestamp).slice(0, profile.matches || 0);
    const mine = before.map((m) => ({ m, l: m.ourPlayers.find((x) => x.name === p.name && (x.secondsPlayed || 0) > 0) })).filter((x) => x.l);
    if (mine.length < RUN) return own;
    const counts = {}; mine.forEach((x) => { const r = H.roleOf(x.l); counts[r] = (counts[r] || 0) + 1; });
    const main = Object.entries(counts).sort((x, y) => y[1] - x[1])[0][0];
    const option = (measure, rows, role) => {
      const read = READ[measure]; if (!read || rows.length < RUN) return null;
      const now = read(rows); if (now === null) return null;
      const runs = rows.slice(0, rows.length - RUN + 1).map((_, i) => read(rows.slice(i, i + RUN))).filter((v) => v !== null);
      if (!runs.length) return null;
      const down = DOWN.includes(measure);
      const best = down ? Math.min(...runs) : Math.max(...runs);
      if (down ? best >= now : best <= now) return null;
      const from = shown(measure, now); const target = shown(measure, now + (best - now) / 2);
      return target === from ? null : { measure, role, from, target, auto: true };
    };
    const has = (measure) => own.some((g) => g.measure === measure);
    const extra = [];
    const push = (o) => { if (o && own.length + extra.length < GOALS_EACH) extra.push(o); };
    SHARED.forEach((k) => { if (!has(k)) push(option(k, mine.slice(-MENU_WINDOW), 'משותף')); });
    const inMain = mine.filter((x) => H.roleOf(x.l) === main).slice(-MENU_WINDOW);
    (BY_ROLE[main] || []).forEach((k) => { if (!has(k) && !extra.some((e) => e.measure === k)) push(option(k, inMain, ROLE_HE[main])); });
    return [...own, ...extra];
  }

  function goalWeeks(all, S) {
    const H = window.HB;
    /* every week is read against the coach profile that was in force in that week (the latest profile written in
       that week or before it), so a finished week and its champion never change when a new profile is written */
    const weekOf = (m) => H.weekStart(m.day || H.gamingDay(m.timestamp));
    const profs = Object.keys((S && S.profiles) || {}).sort((a, b) => Number(a) - Number(b)).map((k) => S.profiles[k])
      .filter((p) => p && p.generatedAt)
      .map((p) => ({ profile: p, from: H.weekStart(H.gamingDay(Math.floor(Date.parse(p.generatedAt) / 1000))) }));
    if (!profs.length) return [];
    const forWeek = (wk) => { let hit = null; profs.forEach((x) => { if (x.from <= wk) hit = x; }); return hit; };
    const goalsOf = new Map();
    const playersOf = (profile) => {
      if (!goalsOf.has(profile)) goalsOf.set(profile, (profile.players || []).map((p) => ({ ...p, goals: fullGoals(all, profile, p) })).filter((p) => p.goals.length));
      return goalsOf.get(profile);
    };
    const { readFor } = readers(H);
    const aw = H.buildAwards(all);
    const done = Object.fromEntries(aw.weeks.map((w) => [w.key, !!w.done]));
    const keys = [...new Set(all.map(weekOf))].filter((k) => forWeek(k) && playersOf(forWeek(k).profile).length).sort().reverse();
    const TEAM = teamReaders();
    return keys.map((wk) => {
      const profile = forWeek(wk).profile; const withGoals = playersOf(profile);
      const tGoals = (profile.period && profile.period.teamGoals) || [];
      const games = all.filter((m) => weekOf(m) === wk);
      const team = tGoals.map((g) => {
        const T = TEAM[g.measure]; const v = T && games.length >= 3 ? T.read(games) : null;
        const now = shown(g.measure, v); const down = T ? !T.up : false; const wt = weekStep(g);
        const met = now === null ? null : (down ? now <= wt : now >= wt);
        const span = Math.abs(wt - g.from) || 1;
        return { ...g, now, down, wt, wtNext: weekStep(g, 2), met, n: games.length, part: now === null ? 0 : met ? 1 : Math.max(0, Math.min(1, (down ? g.from - now : now - g.from) / span)) };
      });
      const rows = withGoals.map((p) => {
        const lines = games.map((m) => ({ m, l: m.ourPlayers.find((x) => x.name === p.name && (x.secondsPlayed || 0) > 0) })).filter((x) => x.l);
        const list = p.goals.map((g) => {
          const mine = ROLE_OF[g.role] ? lines.filter((x) => H.roleOf(x.l) === ROLE_OF[g.role]) : lines;
          const read = readFor(g, profile);
          const v = read && mine.length >= WEEK_MIN ? read(mine) : null;
          const now = shown(g.measure, v);
          const down = DOWN.includes(g.measure);
          const wt = weekStep(g);
          const met = now === null ? null : (down ? now <= wt : now >= wt);
          const full = now === null ? null : (down ? now <= g.target : now >= g.target);
          /* how much of the way from where he stood to the week's step he covered (0 to 1) */
          const span = Math.abs(wt - g.from) || 1;
          const part = now === null ? 0 : met ? 1 : Math.max(0, Math.min(1, (down ? g.from - now : now - g.from) / span));
          return { ...g, now, down, n: mine.length, met, full, part, wt, wtNext: weekStep(g, 2) };
        });
        const measured = list.filter((g) => g.met !== null).length;
        return { tag: p.name, name: H.displayName(p.name), games: lines.length, list, total: list.length, measured, met: list.filter((g) => g.met).length,
          way: list.length ? list.reduce((n, g) => n + g.part, 0) / list.length : 0 };
      }).filter((r) => r.games > 0).sort((a, b) => b.met - a.met || b.way - a.way || b.games - a.games);
      /* the champion: most goals met; equal counts are split by how much of the way to the other goals was covered */
      const top = rows[0] && rows[0].met > 0 ? rows.filter((r) => r.met === rows[0].met && Math.abs(r.way - rows[0].way) < 0.005) : [];
      return { key: wk, done: !!done[wk], matches: games.length, rows, top, team };
    });
  }


  window.HB = Object.assign(window.HB, { goals: { readers, teamReaders, weekStep, goalWeeks, fullGoals, GOALS_EACH, ROLE_OF, DOWN, shown, WEEK_MIN, WEEK_STEP } });
})();
