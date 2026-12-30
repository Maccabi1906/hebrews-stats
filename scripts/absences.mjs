/*
 * Who is here, who is missing, and what it does to the team (owner, 2026-12-30: the coach read a regular who had not played for
 * a long stretch as if he had just played, and never said who grew into the gap or how the team copes without him).
 * Code only, no model: for every regular, when he was away, the team with and without him against what the opponents' strength
 * alone would give, what he brings when he plays, and who rises or drops (in the same role) while he is out. For the squad:
 * who is on the rise and who leads in the latest matches. "before" limits it to what the coach knew before a match or a day.
 * The thresholds are chosen by hand. A difference with and without a player is a link, not proof of a cause.
 * Needs no packages.
 */
import { RATING_LINES } from './rating-lines.mjs';

export const ABSENCE_KEY = 'נוכחות והיעדרות';
export const SQUAD_KEY = 'מי משחק, מי חסר ומי לוקח אחריות';
const REGULAR_GAMES = 10;     /* a regular: at least this many matches */
const REGULAR_SHARE = 0.25;   /* and this share of the matches since his first one */
const LONG_RUN = 8;           /* this many matches missed in a row is an absence: less than that is part of one evening */
const OCCASIONAL_GAMES = 3;   /* a player with fewer matches than a regular still gets a text in the profile and the plan: he is told apart when he is away */
const RECENT = 15;            /* "now": the latest matches, the length of a profile period */
const SIDE_MIN = 10;          /* matches on each side before the team with and without a player is judged */
const PEER_MIN = 5;           /* matches on each side, in the same role, before a teammate is said to rise or drop */
const EDGE = 0.15;            /* wins per match, like the pairs' verdict */
const STEP = RATING_LINES.trendStep;
const STRONGER_GAP = 75;      /* same line as the rest of the coach's data for "stronger than us" */
const ROLE_HE = { forward: 'חלוץ', midfielder: 'קשר', defender: 'מגן', goalkeeper: 'שוער' };

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const round1 = (n) => Math.round(n * 10) / 10;
const pct = (n) => Math.round(n * 100);
const lineOf = (m, name) => m.ourPlayers.find((p) => p.name === name && (p.secondsPlayed || 0) > 0);
const stronger = (m) => Boolean(m.opponent.strength && m.opponent.strength.gap > STRONGER_GAP);
const AREAS = [
  ['שערים', (p) => p.goals || 0],
  ['יצירה (כדורי עומק, בישולים ובישולים שניים)', (p) => (p.throughBalls || 0) + (p.assists || 0) + (p.secondAssists || 0)],
  ['עבודה הגנתית (תיקולים, חטיפות וזכיות בכדור)', (p) => (p.tacklesWon || 0) + (p.interceptions || 0) + (p.possessionWon || 0)],
];

export function buildAbsences(HB, allMatches, before = Infinity, call = (n) => n) {
  const known = allMatches.filter((m) => m.timestamp < before).sort((a, b) => a.timestamp - b.timestamp);
  if (known.length < RECENT) return null;
  const rating = (list) => (list.length ? HB.toRating(avg(list.map(([p, m]) => HB.performanceIndex(p, m, { version: HB.CURRENT_RATING_VERSION }).score))) : null);
  const dateOf = (m) => HB.dayOf(m);
  const names = [...new Set(known.flatMap((m) => m.ourPlayers.map((p) => p.name)))];
  const linesOf = (name, ms) => ms.map((m) => [lineOf(m, name), m]).filter(([p]) => p);
  const inRole = (list, role) => list.filter(([p]) => HB.roleOf(p) === role);
  const mainRole = (list) => { const c = {}; list.forEach(([p]) => { const r = HB.roleOf(p); c[r] = (c[r] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const winShare = (ms) => (ms.length ? ms.filter((m) => m.result === 'W').length / ms.length : 0);
  /* Only the opponent's strength goes into the expectation: being short of players is part of what an absence does. */
  const base = { strong: winShare(known.filter(stronger)), other: winShare(known.filter((m) => !stronger(m))) };
  const edgeOf = (ms) => winShare(ms) - avg(ms.map((m) => (stronger(m) ? base.strong : base.other)));
  const team = (ms) => {
    const t = (k) => round1(avg(ms.map((m) => m.ourTotals[k] || 0)));
    const shots = ms.reduce((n, m) => n + (m.ourTotals.shots || 0), 0);
    return {
      'משחקים': ms.length, 'ניצחונות': ms.filter((m) => m.result === 'W').length, 'הפסדים': ms.filter((m) => m.result === 'L').length,
      'אחוז ניצחונות': pct(winShare(ms)),
      'שערים בעד למשחק': round1(avg(ms.map((m) => m.gf))), 'שערים נגד למשחק': round1(avg(ms.map((m) => m.ga))),
      'כדורי עומק למשחק': t('throughBalls'), 'בישולים שניים למשחק': t('secondAssists'), 'בעיטות למשחק': t('shots'),
      'ניצול מצבים באחוזים': shots ? pct(ms.reduce((n, m) => n + m.gf, 0) / shots) : 0,
      'זכיות בכדור למשחק': t('possessionWon'), 'איבודים ליד השער שלנו למשחק': t('lostDef'),
      'שחקנים אצלנו בממוצע': round1(avg(ms.map((m) => m.ourPlayers.length))), 'שחקנים אצל היריבה בממוצע': round1(avg(ms.map((m) => m.oppPlayers.length))),
    };
  };

  const first = Object.fromEntries(names.map((n) => [n, known.findIndex((m) => lineOf(m, n))]));
  const regulars = names.filter((n) => first[n] >= 0).filter((n) => { const g = linesOf(n, known).length; return g >= REGULAR_GAMES && g / (known.length - first[n]) >= REGULAR_SHARE; });
  const recentMs = known.slice(-RECENT);

  /** How teammates did in matches he missed against matches he played, each in the same role. */
  const mates = (name, withHim, without) => {
    const up = [], down = [];
    names.filter((o) => o !== name).forEach((o) => {
      const out = linesOf(o, without), role = mainRole(out);
      const a = inRole(out, role), b = inRole(linesOf(o, withHim), role);
      if (a.length < PEER_MIN || b.length < PEER_MIN) return;
      const [ra, rb] = [rating(a), rating(b)];
      const ga = (l) => round1(avg(l.map(([p]) => (p.goals || 0) + (p.assists || 0))));
      const row = { 'שחקן': call(o), 'עמדה': ROLE_HE[role], 'דירוג כשהוא חסר': ra, 'דירוג כשהוא משחק': rb, 'שערים ובישולים למשחק כשהוא חסר': ga(a), 'שערים ובישולים למשחק כשהוא משחק': ga(b), 'משחקים כשהוא חסר': a.length };
      if (round1(ra - rb) >= STEP) up.push(row); else if (round1(ra - rb) <= -STEP) down.push(row);
    });
    return { up, down };
  };

  const players = {}, byName = {};
  regulars.forEach((name) => {
    const span = known.slice(first[name]);
    const withHim = span.filter((m) => lineOf(m, name)), without = span.filter((m) => !lineOf(m, name));
    /* Runs of matches he missed. */
    const runs = []; let run = [];
    span.forEach((m) => { if (lineOf(m, name)) { if (run.length) runs.push(run); run = []; } else run.push(m); });
    const current = run;
    const long = [...runs, ...(current.length ? [current] : [])].filter((r) => r.length >= LONG_RUN);
    const awayNow = current.length >= LONG_RUN;
    const lastLong = runs.filter((r) => r.length >= LONG_RUN).slice(-1)[0];
    const sinceBack = lastLong ? withHim.filter((m) => m.timestamp > lastLong[lastLong.length - 1].timestamp) : [];
    const back = !awayNow && lastLong && sinceBack.length <= 10;
    const inRecent = recentMs.filter((m) => lineOf(m, name)).length;
    const status = awayNow ? 'לא משחק כרגע' : back ? 'חזר אחרי היעדרות' : 'משחק כרגע';
    const presence = {
      'מצב': status,
      [`שיחק ב-${RECENT} המשחקים האחרונים של הקבוצה`]: `${inRecent} מתוך ${RECENT}`,
      ...(awayNow ? { 'משחקים ברצף שהוא לא שיחק': current.length, 'המשחק האחרון שלו': dateOf(withHim[withHim.length - 1]),
        'שים לב': '"לאחרונה" ו"המשחקים האחרונים" בנתונים שלו הם מלפני ההיעדרות, לא ממה שקורה עכשיו' } : {}),
      ...(back ? { 'כמה משחקים הוא החסיר ברצף': lastLong.length, 'משחקים מאז שחזר': sinceBack.length, 'דירוג מאז שחזר': rating(linesOf(name, sinceBack)),
        'דירוג לפני ההיעדרות (10 משחקים)': rating(linesOf(name, withHim.filter((m) => m.timestamp < lastLong[0].timestamp).slice(-10))) } : {}),
      ...(long.length ? { [`היעדרויות של ${LONG_RUN} משחקים ומעלה`]: long.map((r) => ({ 'מתאריך': dateOf(r[0]), 'עד': dateOf(r[r.length - 1]), 'משחקים': r.length, 'ניצחונות של הקבוצה': r.filter((m) => m.result === 'W').length, 'הפסדים של הקבוצה': r.filter((m) => m.result === 'L').length })) } : {}),
    };
    let effect = null;
    if (withHim.length >= SIDE_MIN && without.length >= SIDE_MIN) {
      const edge = edgeOf(withHim) - edgeOf(without);
      const { up, down } = mates(name, withHim, without);
      const share = (f) => { const all = withHim.reduce((n, m) => n + m.ourPlayers.reduce((k, p) => k + f(p), 0), 0); return all ? pct(withHim.reduce((n, m) => n + f(lineOf(m, name)), 0) / all) : 0; };
      effect = {
        'הערכה (מול חוזק היריבות, חושבה בקוד)': edge >= EDGE ? 'חסר לנו: בלעדיו אנחנו מנצחים פחות' : edge <= -EDGE ? 'הקבוצה מנצחת יותר בתקופות שבלעדיו' : 'אין הבדל ברור בניצחונות',
        'הקבוצה איתו': team(withHim), 'הקבוצה בלעדיו': team(without),
        'החלק שלו כשהוא משחק (אחוז מכל הקבוצה)': Object.fromEntries(AREAS.map(([he, f]) => [he, share(f)])),
        'מי עולה כשהוא חסר': up, 'מי יורד כשהוא חסר': down,
      };
    }
    byName[name] = presence;
    players[name] = { presence, effect, awayNow, back, inRecent };
  });

  /* A player who is not a regular (few matches) and has not played for a long stretch: only his presence, no with-and-without. */
  const occasional = names.filter((n) => !regulars.includes(n) && linesOf(n, known).length >= OCCASIONAL_GAMES);
  occasional.forEach((name) => {
    const last = known.findLastIndex((m) => lineOf(m, name)), missed = known.length - 1 - last;
    if (missed < LONG_RUN) return;
    byName[name] = { 'מצב': 'לא משחק כרגע', 'משחקים בסך הכל': linesOf(name, known).length, 'משחקים ברצף שהוא לא שיחק': missed, 'המשחק האחרון שלו': dateOf(known[last]),
      'שים לב': '"לאחרונה" ו"המשחקים האחרונים" בנתונים שלו הם מלפני ההיעדרות, לא ממה שקורה עכשיו' };
    players[name] = { presence: byName[name], effect: null, awayNow: true, back: false, inRecent: linesOf(name, recentMs).length };
  });

  /* Now: who is on the rise, who leads each area, and whether that lead changed hands. */
  const active = names.filter((n) => linesOf(n, recentMs).length >= PEER_MIN);
  const earlierMs = known.slice(0, -RECENT);
  const form = active.map((n) => {
    const now = linesOf(n, recentMs), role = mainRole(now);
    const a = inRole(now, role), b = inRole(linesOf(n, earlierMs), role);
    if (a.length < PEER_MIN || b.length < PEER_MIN) return null;
    const step = round1(rating(a) - rating(b));
    const backed = (up) => a.filter((l) => (up ? rating([l]) > rating(b) : rating([l]) < rating(b))).length / a.length >= 0.6;
    return { 'שחקן': call(n), 'עמדה': ROLE_HE[role], 'משחקים': a.length, 'דירוג עכשיו': rating(a), 'דירוג לפני כן': rating(b),
      'הערכה': step >= STEP && backed(true) ? 'פורח' : step <= -STEP && backed(false) ? 'בירידה' : 'בלי שינוי ברור' };
  }).filter(Boolean);
  const leader = (ms, f, min) => names.map((n) => [n, linesOf(n, ms)]).filter(([, l]) => l.length >= min).map(([n, l]) => [n, round1(avg(l.map(([p]) => f(p))))]).sort((x, y) => y[1] - x[1])[0];
  const leads = AREAS.map(([he, f]) => {
    const now = leader(recentMs, f, PEER_MIN), was = leader(earlierMs, f, REGULAR_GAMES);
    return now ? { 'תחום': he, 'מוביל עכשיו': call(now[0]), 'למשחק': now[1], ...(was && was[0] !== now[0] ? { 'מי הוביל לפני כן': call(was[0]), 'למה זה התחלף': players[was[0]]?.awayNow ? 'מי שהוביל לא משחק כרגע' : 'מי שהוביל ממשיך לשחק' } : {}) } : null;
  }).filter(Boolean);

  const squad = {
    [`${RECENT} המשחקים האחרונים מול כל מה שלפניהם`]: form,
    [`מי מוביל כל תחום ב-${RECENT} המשחקים האחרונים (בממוצע למשחק, מ-${PEER_MIN} משחקים)`]: leads,
    'לא משחקים כרגע': [...regulars, ...occasional].filter((n) => players[n]?.awayNow).map((n) => ({ 'שחקן': call(n), 'משחקים ברצף שהוא לא שיחק': byName[n]['משחקים ברצף שהוא לא שיחק'], ...(regulars.includes(n) ? {} : { 'שים לב': 'מעט משחקים, לא שחקן קבוע' }) })),
    'חזרו אחרי היעדרות': regulars.filter((n) => players[n].back).map(call),
    'הקבוצה עם כל שחקן קבוע ובלעדיו': Object.fromEntries(regulars.filter((n) => players[n].effect).map((n) => [call(n), players[n].effect])),
  };
  return { squad, byName, players, regulars };
}

/** One match or one day: which active regulars were missing, what the team looks like without them, and who is just back. */
export function missingNow(HB, allMatches, games, call = (n) => n) {
  const start = Math.min(...games.map((m) => m.timestamp));
  const a = buildAbsences(HB, allMatches, start, call);
  if (!a) return null;
  const played = (n) => games.filter((m) => lineOf(m, n)).length;
  const missing = a.regulars.filter((n) => played(n) === 0);
  const partly = games.length > 1 ? a.regulars.filter((n) => played(n) > 0 && played(n) < games.length) : [];
  const returned = a.regulars.filter((n) => played(n) > 0 && a.players[n].awayNow);
  const brief = (n) => {
    const e = a.players[n].effect;
    const small = (t) => ({ 'משחקים': t['משחקים'], 'אחוז ניצחונות': t['אחוז ניצחונות'], 'שערים בעד למשחק': t['שערים בעד למשחק'], 'שערים נגד למשחק': t['שערים נגד למשחק'] });
    return { 'שחקן': call(n), 'לפני כן': a.players[n].presence['מצב'], [`שיחק ב-${RECENT} המשחקים שלפני כן`]: a.players[n].inRecent,
      ...(e ? { 'הערכה': e['הערכה (מול חוזק היריבות, חושבה בקוד)'], 'איתו': small(e['הקבוצה איתו']), 'בלעדיו': small(e['הקבוצה בלעדיו']), 'החלק שלו כשהוא משחק (אחוז מכל הקבוצה)': e['החלק שלו כשהוא משחק (אחוז מכל הקבוצה)'], 'מי עולה כשהוא חסר': e['מי עולה כשהוא חסר'].map((x) => x['שחקן']) } : {}) };
  };
  return {
    'שחקנים קבועים שלא שיחקו': missing.map(brief),
    ...(partly.length ? { 'שיחקו רק בחלק מהמשחקים': partly.map((n) => ({ 'שחקן': call(n), 'משחקים': `${played(n)} מתוך ${games.length}`, 'ניצחונות איתו': games.filter((m) => lineOf(m, n) && m.result === 'W').length, 'ניצחונות בלעדיו': games.filter((m) => !lineOf(m, n) && m.result === 'W').length })) } : {}),
    ...(returned.length ? { 'חזרו אחרי היעדרות': returned.map((n) => ({ 'שחקן': call(n), 'משחקים שהחסיר ברצף': a.players[n].presence['משחקים ברצף שהוא לא שיחק'] })) } : {}),
  };
}

/** Puts the whole picture into a period's payload (profile, plan): the squad block, and each player's own presence. A player who
    is away keeps his numbers, but not a "trend": his last matches are from before he stopped playing. */
export function withAbsences(body, a) {
  if (!a) return body;
  const MEMORY = 'זיכרון המאמן עליו';
  const none = 'לא משחק כרגע: אין מגמה נוכחית';
  return { ...body, [SQUAD_KEY]: a.squad, 'שחקנים': (body['שחקנים'] || []).map((p) => {
    const presence = a.byName[p['שם']];
    if (!presence) return p;
    const away = a.players[p['שם']].awayNow && p[MEMORY];
    return { ...p, [ABSENCE_KEY]: presence, ...(away ? { [MEMORY]: { ...p[MEMORY], 'מגמה': none, 'מגמות אישיות (רק מהמשחקים בעמדה הזו)': [none] } } : {}) };
  }) };
}

/* The rules, shared by the coach, the assistant coach and the game plan. */
export const ABSENCES = `נוכחות, היעדרות ומי לוקח אחריות (כלל של בעל הפרויקט). הקבוצה משתנה לפי מי שמשחק, ומאמן יודע את זה. בנתונים יש "${SQUAD_KEY}", ובסיכום משחק או יום "מי חסר". הכל חושב בקוד:
- קודם בודקים מי באמת משחק עכשיו. שחקן שהמצב שלו "לא משחק כרגע": אומרים לו שהוא חסר בתקופה האחרונה ומה הוא נותן כשהוא משחק, ולא מתארים את "המשחקים האחרונים" שלו כאילו הם קרו עכשיו. אין לו מגמה נוכחית, לא "עלית" ולא "ירדת", והמסר אליו הוא לקראת החזרה. שחקן ש"חזר אחרי היעדרות" נשפט בסבלנות: מעט משחקים מאז שחזר הם לא ירידה.
- בונים את הקבוצה ואת תוכנית המשחק על מי שמשחק עכשיו. שחקן שלא משחק כרגע, גם אם המספרים שלו מצוינים, הוא אפשרות לכשיחזור: לא שמים אותו בכותרת, לא בהרכב הבסיסי ולא כמחליף של שחקן אחר, ואומרים לו שהוא לא שיחק בתקופה האחרונה.
- מה קורה לקבוצה כששחקן חסר: משווים "הקבוצה איתו" ל"הקבוצה בלעדיו" והולכים לפי ההערכה שחושבה בקוד. אומרים מה חסר לנו במשחק עצמו (יצירה, שערים, זכיות בכדור, שמירה על הכדור), לפי הנתון שבאמת השתנה, ולא רק שמנצחים פחות. בודקים גם אם בלעדיו שיחקנו עם פחות שחקנים מהיריבה, כי זה חלק מההסבר.
- לטוב ולרע: אומרים מי עולה כשהוא חסר ומי יורד. שחקן שגדל לתוך החלל מקבל על זה פרגון בשמו. כשההערכה היא "הקבוצה מנצחת יותר בתקופות שבלעדיו", אומרים מה עבד לנו בתקופות האלה ואיך משלבים את זה כשהוא חוזר. לא כותבים לשחקן או עליו שעדיף בלעדיו, ולא מציגים אותו כבעיה.
- מי פורח ומי מוביל: "פורח" ו"בירידה" רק לפי ההערכה שבנתונים. מי שמוביל תחום עכשיו לוקח אחריות, ואומרים במה. כשההובלה התחלפה כי מי שהוביל לא משחק, אומרים את זה כך, ולא כאילו ניצחו אותו.
- איך מתמודדים: כל התייחסות להיעדרות נגמרת במה אנחנו עושים: מי לוקח את התפקיד, מה משנים בבניית המשחק, ומה שומרים כשהוא חוזר. בשמות, ולפי מי שבאמת משחק עכשיו.
- אין לנו נתון למה שחקן לא שיחק. לא ממציאים סיבה, לא מבקרים אותו על זה ולא רומזים על חוסר מחויבות.
- הבדל בין משחקים איתו ובלעדיו הוא קשר ולא הוכחה: גם היריבות והחברים היו אחרים. אומרים "בתקופה שהוא לא שיחק", לא "בגלל שהוא לא שיחק". היעדרות של משחק אחד היא לא סיפור, אלא אם היא מסבירה משהו שרואים בנתונים של המשחק.
- בטקסט מספר אחד לכל היותר על כל היעדרות, במילים, בלי טבלה של ממוצעים.`;

const AWAY_WORDS = /לא שיחק|לא משחק|לא היית|לא היה|חסר|היעדר|נעדר|תחזור|כשתחזור|חזרה|חוזר|חזרת/;
const BLAME = /(?:עדיף|טובים יותר|חזקים יותר|מנצחים יותר) בלעדי|מחויבות|לא מגיע למשחקים|נעלמת|הברזת|לא אכפת/;
const NO_CAUSE = /בגלל ש(?:הוא |אתה )?(?:לא שיחק|לא היית|חסר|נעדר)/;
/**
 * Code checks for the rules above. A word list, so partial: a player who is away now must be told so, nobody is blamed for
 * being away, and an absence is not stated as the proven cause of a result.
 */
export function absenceChecks(data, body) {
  const out = [];
  (body?.['שחקנים'] || []).filter((x) => x[ABSENCE_KEY]?.['מצב'] === 'לא משחק כרגע').forEach((x) => {
    const p = (data?.players || []).find((y) => y.name === x['שם']);
    if (!p) return;
    const text = Object.entries(p).filter(([k]) => k !== 'name' && k !== 'goals').map(([, v]) => (Array.isArray(v) ? v.filter((t) => typeof t === 'string').join(' ') : String(v ?? ''))).join(' ');
    const n = x[ABSENCE_KEY]['משחקים ברצף שהוא לא שיחק'];
    if (!AWAY_WORDS.test(text)) out.push(`${x['שם לפנייה'] || p.name} לא שיחק ${n} משחקים ברצף, והטקסט שלו לא אומר את זה. אמור שהוא חסר בתקופה האחרונה, מה הוא נותן כשהוא משחק ומה מחכה לו כשיחזור`);
    if (/בחמשת המשחקים האחרונים|במשחקים האחרונים|בתקופה האחרונה (?:עלית|ירדת|איבדת|כבשת)|לאחרונה (?:עלית|ירדת|איבדת|כבשת)/.test(text) && !/לפני (?:ש|ה)/.test(text)) out.push(`${x['שם לפנייה'] || p.name} לא משחק כרגע, ו"המשחקים האחרונים" שלו הם מלפני ההיעדרות. מחק את המגמה או אמור שזה היה לפני שהפסיק לשחק`);
  });
  /* The plan says what we do without every regular (an occasional player's presence carries his match count, a regular's does not). */
  if (Array.isArray(data?.withoutPlayers)) {
    const covered = new Set(data.withoutPlayers.map((x) => x.name));
    const left = (body?.['שחקנים'] || []).filter((x) => x[ABSENCE_KEY] && !('משחקים בסך הכל' in x[ABSENCE_KEY]) && ![x['שם'], x['שם לפנייה'], x['שם במשחק']].some((n) => covered.has(n)));
    if (left.length) out.push(`ב"מה עושים כשמישהו חסר" אין התייחסות אל ${left.map((x) => `${x['שם לפנייה'] || x['שם']} (${x['שם']})`).join(', ')}. הוסף לכל אחד מי לוקח את התפקיד שלו ומה אנחנו משנים`);
  }
  const all = JSON.stringify(data || '');
  if (BLAME.test(all)) out.push('אל תכתוב שעדיף בלי שחקן, ואל תרמוז שהוא לא מחויב. אמור מה עבד בתקופה הזאת, ואיך משלבים אותו כשהוא חוזר');
  if (NO_CAUSE.test(all)) out.push('היעדרות של שחקן היא לא סיבה מוכחת לתוצאה. כתוב "כשהוא לא שיחק", לא "בגלל שהוא לא שיחק"');
  return out;
}
