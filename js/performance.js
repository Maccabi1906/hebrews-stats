/*
 * Our own performance index ("מדד ביצוע") and the daily / weekly standouts built from it.
 * EA's match rating is deliberately ignored. Every point comes from a counted action, so the
 * breakdown can be shown and argued with. Runs in the page and in Node (scripts/daily-summary.mjs).
 */
(function () {
  'use strict';

  /* [stat key, points per unit, group]. Groups are what the page shows as the breakdown. */
  const WEIGHTS = [
    ['goals', 4, 'attack'], ['assists', 3, 'attack'], ['secondAssists', 1, 'attack'],
    ['shotsOn', 0.5, 'attack'], ['shotsOff', -0.5, 'attack'], ['beats', 0.5, 'attack'], ['dribbles', 0.2, 'attack'],
    ['passOk', 0.2, 'passing'], ['passFail', -0.4, 'passing'], ['throughBalls', 0.5, 'passing'],
    ['crossOk', 0.5, 'passing'], ['wrongPass', -0.3, 'passing'],
    ['tacklesWon', 1.5, 'defense'], ['tacklesLost', -0.3, 'defense'], ['interceptions', 1.5, 'defense'],
    ['possessionWon', 0.5, 'defense'], ['crossesBlocked', 0.5, 'defense'], ['saves', 1.5, 'defense'],
    ['lostDef', -1.5, 'possession'], ['lostMid', -0.8, 'possession'], ['lostAtt', -0.4, 'possession'],
    ['foulsConceded', -0.5, 'discipline'], ['yellows', -2, 'discipline'], ['redcards', -5, 'discipline'],
    ['pensConceded', -3, 'discipline'],
  ];

  const GROUPS = [
    { key: 'attack', label: 'התקפה' },
    { key: 'passing', label: 'מסירות' },
    { key: 'defense', label: 'הגנה' },
    { key: 'possession', label: 'איבודים' },
    { key: 'discipline', label: 'משמעת' },
    { key: 'team', label: 'תוצאה ושער נקי' },
  ];

  const WIN_BONUS = 2;
  const DRAW_BONUS = 0.5;
  const CLEAN_SHEET_BONUS = 3; /* defenders and goalkeepers only */
  const GK_CONCEDED = -1;
  /* Sessions run past midnight, so a "day" ends at 06:00 Israel time. */
  const DAY_CUTOFF_HOURS = 6;
  const MIN_SHARE_OF_DAY = 0.5; /* to be day's standout, play at least half the club's matches that day */

  const round1 = (n) => Math.round(n * 10) / 10;
  /*
   * EA sometimes lists an outfield player as "goalkeeper" for a match he barely played (0 saves, rating 3.0).
   * Count a line as a real keeper only when he made a save.
   */
  const isRealKeeper = (line) => String(line.pos).toLowerCase() === 'goalkeeper' && (line.saves || 0) > 0;
  const isBack = (line) => String(line.pos).toLowerCase() === 'defender' || isRealKeeper(line);

  /* The position a player played most in a set of lines; placeholder keeper lines don't count. */
  function mainPosition(lines) {
    const counts = lines.reduce((acc, l) => {
      const pos = String(l.pos).toLowerCase() === 'goalkeeper' && !isRealKeeper(l) ? null : l.pos;
      return pos ? { ...acc, [pos]: (acc[pos] || 0) + 1 } : acc;
    }, {});
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return top ? top[0] : lines[0]?.pos;
  }

  /** Index for one player line in one match, with points per group. */
  function performanceIndex(line, match) {
    const parts = Object.fromEntries(GROUPS.map((g) => [g.key, 0]));
    WEIGHTS.forEach(([key, pts, group]) => { parts[group] += (line[key] || 0) * pts; });
    const resultBonus = match.result === 'W' ? WIN_BONUS : match.result === 'D' ? DRAW_BONUS : 0;
    const cleanSheet = isBack(line) && match.ga === 0 ? CLEAN_SHEET_BONUS : 0;
    const gk = isRealKeeper(line) ? (line.goalsconceded || 0) * GK_CONCEDED : 0;
    parts.team = resultBonus + cleanSheet + gk;
    const rounded = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, round1(v)]));
    return { score: round1(Object.values(parts).reduce((s, v) => s + v, 0)), parts: rounded };
  }

  /** "YYYY-MM-DD" of the gaming day a timestamp (seconds) belongs to, in Israel time. */
  function gamingDay(ts) {
    const shifted = new Date((ts - DAY_CUTOFF_HOURS * 3600) * 1000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(shifted);
  }

  /** Sunday that starts the Israeli week containing a "YYYY-MM-DD" day. */
  function weekStart(day) {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - d.getUTCDay());
    return d.toISOString().slice(0, 10);
  }

  /** Ratios that make the summary fair to players with different volumes. */
  function efficiency(t) {
    const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
    return {
      shotConversion: pct(t.goals, t.shots),
      shotAccuracy: pct(t.shotsOn, t.shots),
      passAccuracy: pct(t.passesmade, t.passattempts),
      tackleSuccess: pct(t.tacklesmade, t.tackleattempts),
      lossesPerMatch: t.games ? round1(t.possessionLost / t.games) : null,
    };
  }

  /** One row per player for a set of matches: totals, average index, average breakdown. */
  function playerPeriod(matches) {
    const { SUM_KEYS = [] } = window.HB;
    const byName = new Map();
    matches.forEach((m) => m.ourPlayers.forEach((line) => {
      const pi = performanceIndex(line, m);
      byName.set(line.name, [...(byName.get(line.name) || []), { line, pi, match: m }]);
    }));
    return [...byName.entries()].map(([name, log]) => {
      const keys = [...new Set([...SUM_KEYS, ...WEIGHTS.map(([k]) => k), 'possessionLost'])];
      const totals = Object.fromEntries(keys.map((k) => [k, log.reduce((s, e) => s + (e.line[k] || 0), 0)]));
      const games = log.length;
      const avgParts = Object.fromEntries(GROUPS.map((g) => [g.key, round1(log.reduce((s, e) => s + e.pi.parts[g.key], 0) / games)]));
      const t = { ...totals, games };
      return {
        name,
        pos: mainPosition(log.map((e) => e.line)),
        games,
        wins: log.filter((e) => e.match.result === 'W').length,
        index: round1(log.reduce((s, e) => s + e.pi.score, 0) / games),
        best: Math.max(...log.map((e) => e.pi.score)),
        parts: avgParts,
        totals: t,
        efficiency: efficiency(t),
      };
    }).sort((a, b) => b.index - a.index || b.games - a.games);
  }

  function standout(matches) {
    if (!matches.length) return null;
    const rows = playerPeriod(matches);
    const minGames = Math.max(1, Math.ceil(matches.length * MIN_SHARE_OF_DAY));
    const eligible = rows.filter((r) => r.games >= minGames);
    return { winner: eligible[0] || rows[0] || null, rows, matches: matches.length, minGames };
  }

  /** Standouts for every gaming day and every week in the stored history, newest first. */
  function buildAwards(matches) {
    const group = (keyOf) => matches.reduce((acc, m) => {
      const k = keyOf(m);
      return { ...acc, [k]: [...(acc[k] || []), m] };
    }, {});
    const days = group((m) => gamingDay(m.timestamp));
    const weeks = group((m) => weekStart(gamingDay(m.timestamp)));
    const toList = (obj) => Object.keys(obj).sort().reverse().map((key) => ({ key, ...standout(obj[key]) }));
    return { days: toList(days), weeks: toList(weeks) };
  }

  const BLOCK_SIZE = 10;

  /**
   * The archive cut into blocks of 10 matches, counted from the oldest match. Block n holds matches
   * 10(n-1)+1 .. 10n. Only full blocks are "complete"; the last one may still be filling. Newest first.
   */
  function buildBlocks(matches) {
    const oldestFirst = [...matches].sort((a, b) => a.timestamp - b.timestamp);
    const count = Math.ceil(oldestFirst.length / BLOCK_SIZE);
    return Array.from({ length: count }, (_, i) => {
      const chunk = oldestFirst.slice(i * BLOCK_SIZE, (i + 1) * BLOCK_SIZE);
      return {
        key: String(i + 1),
        first: i * BLOCK_SIZE + 1,
        last: i * BLOCK_SIZE + chunk.length,
        complete: chunk.length === BLOCK_SIZE,
        from: chunk[0].timestamp,
        to: chunk[chunk.length - 1].timestamp,
        games: chunk,
        ...standout(chunk),
      };
    }).reverse();
  }

  window.HB = Object.assign(window.HB || {}, {
    BLOCK_SIZE, buildBlocks,
    PERF_WEIGHTS: WEIGHTS, PERF_GROUPS: GROUPS, PERF_BONUS: { WIN_BONUS, DRAW_BONUS, CLEAN_SHEET_BONUS, GK_CONCEDED },
    performanceIndex, playerPeriod, buildAwards, gamingDay, weekStart,
  });
})();
