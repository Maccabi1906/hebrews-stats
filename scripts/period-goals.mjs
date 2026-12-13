/*
 * Goals for the period, not for the next match (at the owner's request): the team identity and the player profiles are an
 * assessment of a run of matches, so what the coach asks for is a trend he wants to see and a target to reach by the next
 * assessment (every PROFILE_EVERY matches). Code only, no model:
 *  - goalMenu: for each player (in his main position, over his last matches there) and for the team, every measure with
 *    where it stands now, his best run of 5 matches, and a reachable target halfway between the two. The coach picks from
 *    this menu, so every target is a number from the data and has been reached in a stretch before.
 *  - goalCheck: at the next assessment, the targets set last time against what actually happened in the matches since.
 */
const RUN = 5; /* matches in the "best run" a target is taken from */
const round1 = (n) => Math.round(n * 10) / 10;
const ROLE_HE = { forward: 'חלוץ', midfielder: 'קשר', defender: 'מגן', goalkeeper: 'שוער' };

/* Each measure: how to read it from a player's lines in a set of matches, and which way is better. */
const per90 = (f) => (rows) => {
  const sec = rows.reduce((n, { p }) => n + (p.secondsPlayed || 0), 0);
  return sec ? (rows.reduce((n, { p }) => n + f(p), 0) / sec) * 5400 : null;
};
export const PLAYER_MEASURES = {
  'דירוג ביצוע ממוצע': { up: true, read: (rows, HB) => (rows.length ? HB.toRating(rows.reduce((n, { p, m }) => n + HB.performanceIndex(p, m, { version: HB.CURRENT_RATING_VERSION }).score, 0) / rows.length) : null) },
  'ניצול מצבים (אחוז השערים מתוך הבעיטות)': { up: true, minShots: 8, read: (rows) => { const s = rows.reduce((n, { p }) => n + (p.shots || 0), 0); return s >= 8 ? (rows.reduce((n, { p }) => n + (p.goals || 0), 0) / s) * 100 : null; } },
  'שערים ל-90 דקות': { up: true, roles: ['forward', 'midfielder'], read: per90((p) => p.goals || 0) },
  'בישולים ובישולים שניים ל-90 דקות': { up: true, read: per90((p) => (p.assists || 0) + (p.secondAssists || 0)) },
  'כדורי עומק ל-90 דקות': { up: true, roles: ['midfielder', 'defender'], read: per90((p) => p.throughBalls || 0) },
  'תיקולים, חטיפות וזכיות בכדור ל-90 דקות': { up: true, roles: ['midfielder', 'defender'], read: per90((p) => (p.tacklesWon || 0) + (p.interceptions || 0) + (p.possessionWon || 0)) },
  'איבודים ל-90 דקות': { up: false, read: per90((p) => p.possessionLost || 0) },
  'איבודים בחלק ההגנתי שלנו ל-90 דקות': { up: false, read: per90((p) => p.lostDef || 0) },
};
const teamLost = (m) => m.ourPlayers.reduce((n, p) => n + (p.lostDef || 0), 0);
export const TEAM_MEASURES = {
  'אחוז ניצחונות': { up: true, read: (ms) => (ms.length ? (ms.filter((m) => m.result === 'W').length / ms.length) * 100 : null) },
  'שערים שלנו למשחק': { up: true, read: (ms) => (ms.length ? ms.reduce((n, m) => n + m.gf, 0) / ms.length : null) },
  'שערים שספגנו למשחק': { up: false, read: (ms) => (ms.length ? ms.reduce((n, m) => n + m.ga, 0) / ms.length : null) },
  'ניצול מצבים של הקבוצה (אחוז)': { up: true, read: (ms) => { const s = ms.reduce((n, m) => n + m.ourPlayers.reduce((k, p) => k + (p.shots || 0), 0), 0); return s ? (ms.reduce((n, m) => n + m.gf, 0) / s) * 100 : null; } },
  'איבודים בחלק ההגנתי שלנו למשחק': { up: false, read: (ms) => (ms.length ? ms.reduce((n, m) => n + teamLost(m), 0) / ms.length : null) },
};
export const PLAYER_MEASURE_NAMES = Object.keys(PLAYER_MEASURES);
export const TEAM_MEASURE_NAMES = Object.keys(TEAM_MEASURES);

const lineOf = (m, name) => m.ourPlayers.find((p) => p.name === name && (p.secondsPlayed || 0) > 0);
const fmt = (key, v) => (v === null ? null : key.includes('אחוז') ? Math.round(v) : round1(v));

/* Now, the best run of RUN in a row, and the target halfway from now to that run (only where the run is better). */
function option(key, spec, now, runs) {
  if (now === null) return null;
  const vals = runs.filter((v) => v !== null);
  if (!vals.length) return null;
  const best = spec.up ? Math.max(...vals) : Math.min(...vals);
  if (spec.up ? best <= now : best >= now) return null;
  return { 'מדד': key, 'עכשיו': fmt(key, now), 'הכי טוב ב-5 משחקים רצופים': fmt(key, best), 'יעד אפשרי להערכה הבאה': fmt(key, now + (best - now) / 2) };
}

/** What the coach can set as targets: per player in his main position, and for the team, over the last `window` matches. */
export function goalMenu(HB, matches, window) {
  const all = [...matches].sort((a, b) => a.timestamp - b.timestamp);
  const names = [...new Set(all.flatMap((m) => m.ourPlayers.filter((p) => p.secondsPlayed > 0).map((p) => p.name)))];
  const players = names.map((name) => {
    const mine = all.filter((m) => lineOf(m, name)).map((m) => ({ m, p: lineOf(m, name) }));
    if (mine.length < 3) return null;
    const counts = mine.reduce((o, { p }) => { const r = HB.roleOf(p); return { ...o, [r]: (o[r] || 0) + 1 }; }, {});
    const role = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    const rows = mine.filter(({ p }) => HB.roleOf(p) === role).slice(-window);
    const runs = (read) => rows.length >= RUN ? rows.slice(0, rows.length - RUN + 1).map((_, i) => read(rows.slice(i, i + RUN), HB)) : [];
    const options = Object.entries(PLAYER_MEASURES)
      .filter(([, s]) => !s.roles || s.roles.includes(role))
      .map(([k, s]) => option(k, s, s.read(rows, HB), runs(s.read))).filter(Boolean);
    return { 'שם': name, 'עמדה': ROLE_HE[role] || role, 'משחקים שנמדדו בעמדה': rows.length, 'יעדים אפשריים': options };
  }).filter(Boolean);
  const recent = all.slice(-window);
  const teamRuns = (read) => recent.slice(0, Math.max(0, recent.length - RUN + 1)).map((_, i) => read(recent.slice(i, i + RUN)));
  const team = Object.entries(TEAM_MEASURES).map(([k, s]) => option(k, s, s.read(recent), teamRuns(s.read))).filter(Boolean);
  return { 'משחקים שנמדדו': recent.length, 'קבוצה': team, 'שחקנים': players };
}

/** The value of a measure now, to store next to a target the coach set (so the next assessment knows where it started). */
export function measureNow(menu, name, measure) {
  if (!name) return menu['קבוצה'].find((o) => o['מדד'] === measure)?.['עכשיו'] ?? null;
  return menu['שחקנים'].find((p) => p['שם'] === name)?.['יעדים אפשריים'].find((o) => o['מדד'] === measure)?.['עכשיו'] ?? null;
}

/** The targets of the previous assessment against the matches played since it (code only). */
export function goalCheck(HB, matches, prev) {
  if (!prev) return null;
  const all = [...matches].sort((a, b) => a.timestamp - b.timestamp);
  const since = all.slice(prev.matches || 0);
  if (!since.length) return null;
  const judge = (spec, target, actual) => (actual === null ? 'אין מספיק נתונים' : (spec.up ? actual >= target : actual <= target) ? 'הושג' : 'לא הושג');
  const team = (prev.identity?.teamGoals || []).map((g) => {
    const spec = TEAM_MEASURES[g.measure];
    if (!spec) return null;
    const actual = fmt(g.measure, spec.read(since));
    return { 'מדד': g.measure, 'התחלה': g.from ?? null, 'יעד': g.target, 'בפועל': actual, 'תוצאה': judge(spec, g.target, actual) };
  }).filter(Boolean);
  const players = (prev.players || []).flatMap((pl) => (pl.goals || []).map((g) => {
    const spec = PLAYER_MEASURES[g.measure];
    if (!spec) return null;
    const rows = since.filter((m) => lineOf(m, pl.name)).map((m) => ({ m, p: lineOf(m, pl.name) }));
    const actual = rows.length ? fmt(g.measure, spec.read(rows, HB)) : null;
    return { 'שם': pl.name, 'מדד': g.measure, 'התחלה': g.from ?? null, 'יעד': g.target, 'בפועל': actual, 'משחקים מאז': rows.length, 'תוצאה': judge(spec, g.target, actual) };
  }).filter(Boolean));
  return { 'משחקים מאז ההערכה הקודמת': since.length, 'קבוצה': team, 'שחקנים': players };
}

export const PERIOD_GOALS = `הערכה של תקופה, לא של משחק (כלל של בעל הפרויקט):
- זו הערכה של מקבץ משחקים. אין כאן "במשחק הבא" או "במשחק הקרוב". לכל שחקן ולקבוצה כותבים איזו מגמה אתה רוצה לראות עד ההערכה הבאה, ומה היעדים שלה.
- יעד הוא מספר שאפשר למדוד: בוחרים מתוך "יעדים אפשריים" (מדד, איפה הוא עכשיו, הרצף הכי טוב של 5 משחקים, ויעד אפשרי באמצע). היעד הוא בדיוק "יעד אפשרי להערכה הבאה" מהנתונים, לא מספר אחר. בוחרים את המדד שהכי חשוב לתפקיד שלו ולקבוצה, לא את הקל ביותר.
- "היעדים מההערכה הקודמת" (אם יש): מה קבעת בפעם שעברה ומה קרה בפועל. מתייחסים לזה בהערכה: מי עמד ביעד ומגיע לו פרגון, מי לא ולמה זה חשוב, ואם כדאי להמשיך עם אותו יעד או להחליף.`;
