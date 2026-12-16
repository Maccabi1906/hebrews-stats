/*
 * Goals for the period, not for the next match (at the owner's request): the team identity and the player profiles are an
 * assessment of a run of matches, so what the coach asks for is a trend he wants to see and a target to reach by the next
 * assessment (every PROFILE_EVERY matches). Code only, no model:
 *  - goalMenu: for each player and for the team, every measure with where it stands now, his best run of 5 matches, and a
 *    reachable target halfway between the two. The coach picks from this menu, so every target is a number from the data
 *    and has been reached in a stretch before.
 *    Goals follow the positions a player really plays (owner, 2026-12-14): a menu for his main position, a menu for a
 *    second position when he has at least MIN_ROLE_GAMES saved matches there, and for a player with two such positions
 *    "shared goals", measured over all his matches whatever the position. Shared goals do not count against the 1-2 goals.
 *  - goalCheck: at the next assessment, the targets set last time against what actually happened in the matches since.
 *    A goal set for a position is checked only on his matches in that position.
 */
const MIN_ROLE_GAMES = 5; /* saved matches in a position before it gets its own goals (also the length of a "best run") */
export const SHARED_ROLE = 'משותף';
export const MAX_MAIN_GOALS = 2, MAX_SECOND_GOALS = 1, MAX_SHARED_GOALS = 2;
export const GOALS_PER_PLAYER = 4; /* owner, 2026-12-15: every player gets the same number of goals; only the content is personal */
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
  /* Shared goals only: they mean the same thing in every position. */
  'מעורבות בשערים ל-90 דקות (שערים, בישולים ובישולים שניים)': { up: true, sharedOnly: true, read: per90((p) => (p.goals || 0) + (p.assists || 0) + (p.secondAssists || 0)) },
  'דיוק מסירות (אחוז המסירות המוצלחות)': { up: true, sharedOnly: true, read: (rows) => { const a = rows.reduce((n, { p }) => n + (p.passattempts || 0), 0); return a >= 30 ? (rows.reduce((n, { p }) => n + (p.passesmade || 0), 0) / a) * 100 : null; } },
};
/* What can be a shared goal: the same measure whether he plays up front or in midfield. */
const SHARED_MEASURES = ['דירוג ביצוע ממוצע', 'מעורבות בשערים ל-90 דקות (שערים, בישולים ובישולים שניים)', 'דיוק מסירות (אחוז המסירות המוצלחות)', 'איבודים בחלק ההגנתי שלנו ל-90 דקות'];
export const GOAL_ROLES = ['חלוץ', 'קשר', 'מגן', 'שוער', SHARED_ROLE];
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
  /* A target that rounds to where he already stands is not a target. */
  if (fmt(key, now + (best - now) / 2) === fmt(key, now)) return null;
  return { 'מדד': key, 'עכשיו': fmt(key, now), 'הכי טוב ב-5 משחקים רצופים': fmt(key, best), 'יעד אפשרי להערכה הבאה': fmt(key, now + (best - now) / 2) };
}

const SECOND_KEY = 'עמדה שנייה';
const SHARED_KEY = 'יעדים משותפים (נמדדים בכל העמדות שלו, לא נספרים במכסת היעדים)';
const ROLE_KEY = Object.fromEntries(Object.entries(ROLE_HE).map(([k, he]) => [he, k]));

/** What the coach can set as targets: per player in each position he really plays plus shared goals, and for the team, over the last `window` matches. */
export function goalMenu(HB, matches, window) {
  const all = [...matches].sort((a, b) => a.timestamp - b.timestamp);
  const names = [...new Set(all.flatMap((m) => m.ourPlayers.filter((p) => p.secondsPlayed > 0).map((p) => p.name)))];
  const players = names.map((name) => {
    const mine = all.filter((m) => lineOf(m, name)).map((m) => ({ m, p: lineOf(m, name) }));
    if (mine.length < 3) return null;
    const counts = mine.reduce((o, { p }) => { const r = HB.roleOf(p); return { ...o, [r]: (o[r] || 0) + 1 }; }, {});
    const [role, second] = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([r]) => r);
    const optionsOf = (rows, measures) => {
      const runs = (read) => rows.length >= RUN ? rows.slice(0, rows.length - RUN + 1).map((_, i) => read(rows.slice(i, i + RUN), HB)) : [];
      return measures.map(([k, s]) => option(k, s, s.read(rows, HB), runs(s.read))).filter(Boolean);
    };
    const roleMenu = (r) => {
      const rows = mine.filter(({ p }) => HB.roleOf(p) === r).slice(-window);
      return { 'עמדה': ROLE_HE[r] || r, 'משחקים שנמדדו בעמדה': rows.length,
        'יעדים אפשריים': optionsOf(rows, Object.entries(PLAYER_MEASURES).filter(([, s]) => !s.sharedOnly && (!s.roles || s.roles.includes(r)))) };
    };
    /* A second position only when he really plays there. Shared goals for every player (owner, 2026-12-15: the same number of goals for everyone). */
    const two = second && counts[second] >= MIN_ROLE_GAMES && counts[role] >= MIN_ROLE_GAMES;
    return { 'שם': name, ...roleMenu(role),
      ...(two ? { [SECOND_KEY]: roleMenu(second) } : {}), [SHARED_KEY]: optionsOf(mine.slice(-window), SHARED_MEASURES.map((k) => [k, PLAYER_MEASURES[k]])) };
  }).filter(Boolean);
  const recent = all.slice(-window);
  const teamRuns = (read) => recent.slice(0, Math.max(0, recent.length - RUN + 1)).map((_, i) => read(recent.slice(i, i + RUN)));
  const team = Object.entries(TEAM_MEASURES).map(([k, s]) => option(k, s, s.read(recent), teamRuns(s.read))).filter(Boolean);
  return { 'משחקים שנמדדו': recent.length, 'קבוצה': team, 'שחקנים': players };
}

/** The menu line of a player's goal: by its role (his main position, his second one, or shared). No role means the main position. */
export function goalOption(menu, name, measure, role) {
  const pl = menu['שחקנים'].find((p) => p['שם'] === name);
  if (!pl) return null;
  const list = role === SHARED_ROLE ? pl[SHARED_KEY] : role && role !== pl['עמדה'] ? (pl[SECOND_KEY]?.['עמדה'] === role ? pl[SECOND_KEY]['יעדים אפשריים'] : null) : pl['יעדים אפשריים'];
  return (list || []).find((o) => o['מדד'] === measure) || null;
}

/** The value of a measure now, to store next to a target the coach set (so the next assessment knows where it started). */
export function measureNow(menu, name, measure, role) {
  if (!name) return menu['קבוצה'].find((o) => o['מדד'] === measure)?.['עכשיו'] ?? null;
  return goalOption(menu, name, measure, role)?.['עכשיו'] ?? null;
}

/** Code check of the goals the coach set against the menu: the measure is on the right list, the target is the menu's number, and the counts hold. */
export function goalChecks(data, menu) {
  const out = [];
  for (const p of data.players || []) {
    const pl = menu['שחקנים'].find((x) => x['שם'] === p.name);
    const goals = p.goals || [];
    for (const g of goals) {
      const where = g.role === SHARED_ROLE ? 'ביעדים המשותפים שלו' : `ב"יעדים אפשריים" שלו${g.role ? ` כ${g.role}` : ''}`;
      const opt = goalOption(menu, p.name, g.measure, g.role);
      if (!opt) out.push(`אצל ${p.name} היעד "${g.measure}" לא נמצא ${where}. בחר מדד מהרשימה הזו, עם העמדה שלה`);
      else if (opt['יעד אפשרי להערכה הבאה'] !== g.target) out.push(`אצל ${p.name} היעד ב"${g.measure}" צריך להיות בדיוק ${opt['יעד אפשרי להערכה הבאה']}`);
    }
    if (!pl) continue;
    const count = (f) => goals.filter(f).length;
    const main = count((g) => !g.role || g.role === pl['עמדה']);
    if (main > MAX_MAIN_GOALS) out.push(`אצל ${p.name} יש יותר משני יעדים לעמדה העיקרית שלו (${pl['עמדה']})`);
    if (!main && pl['יעדים אפשריים'].length) out.push(`אצל ${p.name} חסר יעד לעמדה העיקרית שלו (${pl['עמדה']})`);
    if (count((g) => g.role && g.role !== pl['עמדה'] && g.role !== SHARED_ROLE) > MAX_SECOND_GOALS) out.push(`אצל ${p.name} יש יותר מיעד אחד לעמדה השנייה שלו`);
    if (count((g) => g.role === SHARED_ROLE) > MAX_SHARED_GOALS) out.push(`אצל ${p.name} יש יותר משני יעדים משותפים`);
    /* The same number of goals for every player, as far as his menus allow. */
    const room = Math.min(MAX_MAIN_GOALS, pl['יעדים אפשריים'].length) + Math.min(MAX_SECOND_GOALS, pl[SECOND_KEY]?.['יעדים אפשריים']?.length || 0) + Math.min(MAX_SHARED_GOALS, (pl[SHARED_KEY] || []).length);
    const want = Math.min(GOALS_PER_PLAYER, room);
    if (goals.length !== want) out.push(`אצל ${p.name} צריכים להיות בדיוק ${want} יעדים, כמו לכל שחקן (יש ${goals.length}). השלם מהרשימות שלו: העמדה העיקרית, העמדה השנייה אם יש, והיעדים המשותפים`);
  }
  for (const g of data.period?.teamGoals || []) {
    const opt = menu['קבוצה'].find((o) => o['מדד'] === g.measure);
    if (!opt) out.push(`היעד הקבוצתי "${g.measure}" לא נמצא ב"יעדים אפשריים" של הקבוצה`);
    else if (opt['יעד אפשרי להערכה הבאה'] !== g.target) out.push(`היעד הקבוצתי ב"${g.measure}" צריך להיות בדיוק ${opt['יעד אפשרי להערכה הבאה']}`);
  }
  return out;
}

/** The targets of the previous assessment against the matches played since it (code only). */
export function goalCheck(HB, matches, prev) {
  if (!prev) return null;
  const all = [...matches].sort((a, b) => a.timestamp - b.timestamp);
  const since = all.slice(prev.matches || 0);
  if (!since.length) return null;
  const judge = (spec, target, actual) => (actual === null ? 'אין מספיק נתונים' : (spec.up ? actual >= target : actual <= target) ? 'הושג' : 'לא הושג');
  const team = (prev.period?.teamGoals || []).map((g) => {
    const spec = TEAM_MEASURES[g.measure];
    if (!spec) return null;
    const actual = fmt(g.measure, spec.read(since));
    return { 'מדד': g.measure, 'התחלה': g.from ?? null, 'יעד': g.target, 'בפועל': actual, 'תוצאה': judge(spec, g.target, actual) };
  }).filter(Boolean);
  const players = (prev.players || []).flatMap((pl) => (pl.goals || []).map((g) => {
    const spec = PLAYER_MEASURES[g.measure];
    if (!spec) return null;
    /* A goal set for a position counts only his matches in that position; a shared goal, or an older goal with no position, counts them all. */
    const inRole = ROLE_KEY[g.role];
    const rows = since.filter((m) => lineOf(m, pl.name)).map((m) => ({ m, p: lineOf(m, pl.name) })).filter(({ p }) => !inRole || HB.roleOf(p) === inRole);
    /* One or two matches in a position say nothing about a goal set for it. */
    /* A rating goal set before every match moved to rating version 9 (2026-12-16) is on the version 8 scale: read it there. */
    const legacy = g.measure === 'דירוג ביצוע ממוצע' && Date.parse(prev.generatedAt || 0) < Date.parse('2026-12-16T04:00:00Z');
    const read = legacy ? (r) => HB.toRating(r.reduce((n, { p, m }) => n + HB.performanceIndex(p, m, { version: 8 }).score, 0) / r.length) : (r) => spec.read(r, HB);
    const actual = rows.length && !(inRole && rows.length < 3) ? fmt(g.measure, read(rows)) : null;
    return { 'שם': pl.name, ...(g.role ? { 'עמדה': g.role } : {}), 'מדד': g.measure, 'התחלה': g.from ?? null, 'יעד': g.target, 'בפועל': actual, 'משחקים מאז': rows.length, 'תוצאה': judge(spec, g.target, actual) };
  }).filter(Boolean));
  return { 'משחקים מאז ההערכה הקודמת': since.length, 'קבוצה': team, 'שחקנים': players };
}

export const PERIOD_GOALS = `הערכה של תקופה, לא של משחק (כלל של בעל הפרויקט):
- זו הערכה של מקבץ משחקים. אין כאן "במשחק הבא" או "במשחק הקרוב". לכל שחקן ולקבוצה כותבים איזו מגמה אתה רוצה לראות עד ההערכה הבאה, ומה היעדים שלה.
- יעד הוא מספר שאפשר למדוד: בוחרים מתוך "יעדים אפשריים" (מדד, איפה הוא עכשיו, הרצף הכי טוב של 5 משחקים, ויעד אפשרי באמצע). היעד הוא בדיוק "יעד אפשרי להערכה הבאה" מהנתונים, לא מספר אחר. בוחרים את המדד שהכי חשוב לתפקיד שלו ולקבוצה, לא את הקל ביותר.
- יעדים לפי העמדות שהשחקן באמת משחק בהן (כלל של בעל הפרויקט): לכל שחקן 1-2 יעדים לעמדה העיקרית שלו, מתוך "יעדים אפשריים" שלו. לשחקן שיש לו "עמדה שנייה" בנתונים (מספיק משחקים שמורים גם בה) אפשר להוסיף יעד אחד לעמדה השנייה, מתוך הרשימה שלה. לשחקן כזה יש גם "יעדים משותפים": יעדים שנמדדים בכל העמדות שלו יחד. הם לא נספרים במכסת היעדים, ואפשר לבחור עד שניים מהם. לכל יעד כותבים את העמדה שלו ("חלוץ", "קשר", "מגן", "שוער") או "משותף", והמדד והמספר חייבים לבוא מהרשימה של אותה עמדה.
- אותו מספר יעדים לכל שחקן (כלל של בעל הפרויקט): לכל שחקן אותה כמות יעדים בסך הכל, ורק התוכן אישי. משלימים אותה מהרשימות שלו: עד שניים לעמדה העיקרית, עד אחד לעמדה השנייה אם יש, והשאר מה"יעדים המשותפים", שיש עכשיו לכל שחקן. הכמות המדויקת נבדקת בקוד, ואם חסר או עודף תקבל הערה.
- יעד הוא מה שדוחף את השחקן קדימה: מנסחים אותו בשדה המגמה כמשהו שהוא יכול להשיג, ואומרים שהוא כבר עשה את זה ברצף של משחקים.
- יעדים ריאליים (כלל של בעל הפרויקט): "המשימות השבועיות" (אם יש) מראות, לכל שחקן ולכל יעד שקבעת לו, בכמה שבועות הוא עמד בצעד השבועי אל היעד (רבע מהדרך), מתוך השבועות שנמדדו. שחקן שלא עמד בצעד השבועי של יעד באף שבוע: היעד היה רחוק מדי או שהמדד לא מתאים לו. לא מעלים לו את הרף באותו מדד, אלא ממשיכים עם היעד האפשרי מהתפריט או בוחרים מדד אחר שמתאים לעמדה שלו, ואומרים לו את זה בפשטות. שחקן שעמד בצעד ברוב השבועות מקבל פרגון, והיעד הבא שלו יכול להמשיך באותו מדד. יעד שאף אחד בקבוצה לא התקרב אליו לא חוזר כמו שהוא.
- "היעדים מההערכה הקודמת" (אם יש): מה קבעת בפעם שעברה ומה קרה בפועל. מתייחסים לזה בהערכה: מי עמד ביעד ומגיע לו פרגון, מי לא ולמה זה חשוב, ואם כדאי להמשיך עם אותו יעד או להחליף.`;


/** The weekly missions since the previous assessment, for the coach and the assistant (owner, 2026-12-15: the goals system
 *  feeds the coaches, so the next goals are realistic). Counted by js/goal-weeks.js, the same code the site shows. */
export function weeklyMissions(HB, matches, prev) {
  if (!prev || !HB.goals) return null;
  const weeks = HB.goals.goalWeeks(matches, { profiles: { [prev.key ?? prev.matches]: prev } });
  if (!weeks.length) return null;
  const players = {};
  weeks.forEach((w) => w.rows.forEach((r) => {
    const p = (players[r.tag] ||= { 'שם': r.tag, 'שבועות ששיחק': 0, 'יעדים': {} });
    p['שבועות ששיחק'] += 1;
    r.list.forEach((g) => {
      const k = `${g.measure}${g.role ? ` (${g.role})` : ''}`;
      const e = (p['יעדים'][k] ||= { 'יעד התקופה': g.target, 'צעד שבועי': g.wt, 'שבועות שנמדדו': 0, 'שבועות שעמד בצעד': 0, 'שבועות שעמד ביעד המלא': 0 });
      if (g.met !== null) { e['שבועות שנמדדו'] += 1; if (g.met) e['שבועות שעמד בצעד'] += 1; if (g.full) e['שבועות שעמד ביעד המלא'] += 1; }
    });
  }));
  const team = {};
  weeks.forEach((w) => w.team.forEach((g) => {
    const e = (team[g.measure] ||= { 'יעד התקופה': g.target, 'צעד שבועי': g.wt, 'שבועות שנמדדו': 0, 'שבועות שעמדנו בצעד': 0 });
    if (g.met !== null) { e['שבועות שנמדדו'] += 1; if (g.met) e['שבועות שעמדנו בצעד'] += 1; }
  }));
  const champs = weeks.filter((w) => w.done && w.top.length).map((w) => ({ 'שבוע': w.key, 'אלוף היעדים': w.top.map((t) => t.tag) }));
  return { 'שבועות': weeks.length, 'שחקנים': Object.values(players), 'קבוצה': team, ...(champs.length ? { 'אלופי היעדים': champs } : {}) };
}
