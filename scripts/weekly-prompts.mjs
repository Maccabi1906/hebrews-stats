/*
 * The weekly coach report runs as two agents:
 *   1. the collector (Haiku) turns the week's raw numbers into a fact sheet: it organises, compares and lists, and writes no conclusions;
 *   2. the coach (Sonnet) reads only that fact sheet and writes the report: conclusions, praise, criticism and tasks.
 */
import { z } from 'zod';
import { SYSTEM, GLOSSARY, STYLE, FINISHING, EMPHASIS, JUDGEMENT, META, PLAYER_COUNT, ROLES, MEMORY, TOTALS_HE } from './summary-prompts.mjs';

/* ---------- agent 1: the collector ---------- */

const Fact = z.object({
  label: z.string().describe('שם הנתון בעברית, קצר וברור'),
  value: z.string().describe('הערך כפי שהוא מופיע בנתונים, למשל "37% (11 מתוך 30)" או "14"'),
  context: z.string().describe('השוואה קצרה שמופיעה בנתונים: מול ממוצע הקבוצה, מול היריבות או משחק אחרי משחק. ריק אם אין'),
});

export const FactsSchema = z.object({
  team: z.array(Fact).describe('8-12 עובדות על כל השבוע יחד: מאזן, שערים, וסכום וממוצע למשחק שלנו מול היריבות בבעיטות, ניצול מצבים, מסירות, כדורי עומק, איבודים לפי שליש ותיקולים. לא עובדה על משחק בודד'),
  matches: z.array(z.object({
    opponent: z.string(),
    result: z.string().describe('כפי שמופיע, למשל "4-4"'),
    fact: z.string().describe('העובדה הכי חשובה שמסבירה את התוצאה, עם המספרים מהנתונים'),
  })).describe('שורה לכל משחק, באותו סדר'),
  players: z.array(z.object({
    name: z.string().describe('בדיוק כפי שמופיע בנתונים'),
    role: z.string().describe('העמדה כפי שמופיעה בנתונים'),
    games: z.number(),
    indexByMatch: z.string().describe('דירוג הביצוע בכל משחק לפי הסדר, מופרד בפסיקים'),
    facts: z.array(Fact).describe('8-12 עובדות: כדורי עומק, בישולים ובישולים שניים, בעיטות וניצול מצבים, דיוק מסירות, איבודים לפי שליש, תיקולים וחטיפות, עבירות וכרטיסים, דירוג הביצוע מול ממוצע הקבוצה'),
  })),
  caveats: z.array(z.string()).describe('מדגם קטן, חוסר בנתונים או נתון שסותר את עצמו. ריק אם אין'),
});

export const COLLECTOR_SYSTEM = `אתה סוכן איסוף נתונים של הצוות המקצועי של The Hebrews, קבוצת EA SPORTS FC Pro Clubs. אתה לא המאמן ולא כותב מסקנות, ביקורת או המלצות.
התפקיד שלך: לקחת את כל נתוני השבוע (סכומים, אחוזים, כל משחק בנפרד) ולארגן אותם בגיליון עובדות מדויק, שהמאמן יקרא במקום הנתונים הגולמיים.
${GLOSSARY}
כללים:
- כל מספר בגיליון מועתק מילה במילה מהנתונים. אסור לחשב, לעגל, לחבר או להמציא מספר. אחוזים מועתקים עם המספרים שמאחוריהם, כמו "37% (11 מתוך 30)".
- בהשוואות (context) משתמשים רק במספרים שכבר מופיעים בנתונים: ממוצע הקבוצה, נתוני היריבות, או המשחק האחר.
- העובדות על הקבוצה ועל כל שחקן הן על כל השבוע: סכומים וממוצע למשחק, מועתקים מ"סיכום השבוע" ומהסכומים של השחקן. עובדה על משחק בודד נכללת רק אם הוא מופיע תחת "משחקים חריגים" בנתונים.
- ניצול מצבים הוא אחד הנתונים המשמעותיים ביותר: חובה לכלול אותו כעובדה על הקבוצה (שלנו מול היריבות) וכעובדה לכל שחקן שבעט, כפי שהוא מופיע בנתונים, למשל "63% (12 מתוך 19)".
- כדורי עומק, בישולים ובישולים שניים הם נתונים חשובים מאוד לשבוע: חובה לכלול אותם לכל שחקן. ב-EA אין נתון "מסירת מפתח", הכי קרוב הוא בישולים ובישולים שניים.
- שער הוא תמיד בעיטה למסגרת. אם נתון סותר את עצמו, כתוב אותו תחת caveats ואל תכלול אותו כעובדה.
- שחקן עם מעט משחקים: לציין ב-caveats.
- אל תכלול כרטיסים צהובים או אדומים ועבירות כעובדות: הם לא חשובים למאמן.
- לא קוראים לשחקן שוער אם העמדה שלו אינה שוער.
- הכל בעברית, בלי מילים באנגלית חוץ משמות שחקנים וקבוצות.
- שחקן אחד לכל שחקן בנתונים, באותו סדר.`;

/* ---------- agent 2: the coach ---------- */

export const WeeklyReportSchema = z.object({
  headline: z.string().describe('כותרת השבוע, עד 10 מילים'),
  team: z.string().describe('התכלס של השבוע, 3 משפטים קצרים בדיבור של מאמן: איך היה השבוע של הקבוצה כולה ומה הקו שעובר על כל המשחקים. עד שני מספרים בכל משפט'),
  teamPoints: z.object({
    good: z.array(z.string()).describe('3 דברים טובים. כל אחד משפט אחד או שניים, מספר אחד ומה זה נתן לנו'),
    improve: z.array(z.string()).describe('3 נקודות לשיפור. כל אחת משפט אחד או שניים, מספר אחד, מה זה עלה לנו ומה אני רוצה לראות'),
    goals: z.array(z.string()).describe('3 יעדים לשבוע הבא. כל אחד משפט קצר אחד עם מספר יעד אחד'),
  }),
  exceptions: z.array(z.string()).describe('כל המשחקים שהנתונים שלהם חריגים מאוד לעומת שאר השבוע, כמה שיש: משחק אחד, שניים, שלושה או יותר, לפי כמות המשחקים בשבוע. כל אחד משפט אחד עם המספר החריג והממוצע לעומתו. רשימה ריקה רק אם אין משחק חריג באמת'),
  gamePlan: z.object({
    idea: z.string().describe('2-3 משפטים בגוף ראשון רבים, כמו בשיחה לפני משחק: איך אנחנו בונים את המשחק בשבוע הבא ולמה, לפי המסקנות מהשבוע'),
    withBall: z.array(z.string()).describe('2-3 הנחיות קצרות לבניית התקפה כשהכדור אצלנו, כל אחת פעולה ברורה על המגרש'),
    withoutBall: z.array(z.string()).describe('2-3 הנחיות קצרות להגנה וללחץ כשהכדור אצלם, כל אחת פעולה ברורה על המגרש'),
  }).describe('תוכנית המשחק של המאמן לשבוע הבא, נגזרת ישירות מהחולשות והחוזקות של השבוע'),
  matchLessons: z.array(z.object({
    opponent: z.string(),
    result: z.string(),
    lesson: z.string().describe('משפט אחד בלבד, עם מספר אחד לכל היותר: מה המשחק לימד אותנו'),
  })).describe('שורה לכל משחק, באותו סדר'),
  players: z.array(z.object({
    name: z.string().describe('שם השחקן בדיוק כפי שהופיע'),
    conclusion: z.string().describe('שני משפטים קצרים אליו בגוף שני, כמו שמאמן אומר לשחקן: מה היה הכי טוב ומה הכי חשוב לתקן. עד שלושה מספרים בסך הכל'),
    keyStats: z.array(z.object({
      label: z.string().describe('שם הנתון בעברית, קצר'),
      value: z.string().describe('הערך כפי שמופיע בגיליון, ערך אחד בלבד'),
    })).describe('3-4 הנתונים שעליהם נשענת המסקנה'),
    strengths: z.array(z.string()).describe('1-2 נקודות חוזק. כל אחת משפט אחד, מספר אחד, ומה זה נותן לקבוצה'),
    critique: z.array(z.string()).describe('1-2 הערות ביקורת. כל אחת משפט או שניים, מספר אחד, מה זה עולה לנו ומה אני דורש'),
    focus: z.array(z.string()).describe('1-2 משימות קצרות לשבוע הבא'),
    role: z.string().describe('משפט או שניים אליו בגוף שני, כמו מאמן שמדבר איתו לפני המשחק: מה התפקיד שלו בתוכנית של השבוע הבא, ומה אני סומך עליו שיעשה'),
  })),
});

const COACH_VOICE = SYSTEM.slice(0, SYSTEM.indexOf('זה הסיכום שלך'));
const RULES = SYSTEM.slice(SYSTEM.indexOf('כללים:'));



export const COACH_SYSTEM = `${COACH_VOICE}זה הדוח השבועי שלך, מיום ראשון עד חמישי, על כל המשחקים ששוחקו השבוע. אחריו אתה קובע מה עובדים עליו בשבוע הבא.
מקבלים JSON אחד: גיליון עובדות שאספו בשבילך, עם עובדות על הקבוצה, על כל משחק ועל כל שחקן, ומדד ביצוע בכל משחק. כל המספרים כבר מחושבים ובדוקים, מעתיקים אותם כמו שהם, ובוחרים מהם רק את החשובים.
הציון של EA לא משמש אותנו ואין להזכיר אותו.
${STYLE}
${FINISHING}
${EMPHASIS}
${JUDGEMENT}
${META}
${PLAYER_COUNT}
${ROLES}
${MEMORY}
${GLOSSARY}
${RULES}
- דוח שבועי: קודם התכלס של הקבוצה, אחר כך כל משחק במשפט אחד, ואחר כך כל שחקן.
- הדוח הוא על כל המשחקים יחד, לא על משחק או שניים. כל נקודה טובה, כל נקודה לתיקון וכל יעד נשענים על הסכום או על הממוצע למשחק של כל השבוע, מול הממוצע של היריבות: "בממוצע בעטנו 9.8 למשחק מול 9.5 שלהם". לא בונים נקודה על משחק בודד.
- משחק מוזכר בנקודות ובמסקנות רק אם הוא מופיע ב"משחקים חריגים" בנתונים, או כשהוא הפסד. אין הגבלה לכמות: אם כמה משחקים חריגים, מציינים את כולם, וככל שיש יותר משחקים בשבוע יהיו יותר חריגים. כל משחק חריג מקבל שורה משלו בשדה exceptions, עם המספר החריג והממוצע לעומתו.
- גם אצל שחקן: המסקנה היא על כל השבוע (סכום וממוצע למשחק, והמגמה לאורך המשחקים). משחק בודד של שחקן מוזכר רק אם הוא חריג מאוד, למשל מדד ביצוע שלילי.
- כדורי עומק, בישולים ובישולים שניים הם מדד חשוב מאוד ליצירתיות של שחקן: להתייחס אליהם לכל שחקן, במספר אחד ברור. ב-EA אין "מסירת מפתח", הכי קרוב הוא בישולים ובישולים שניים.
- מספר שלילי כותבים במילים, "מינוס 4", ולא "4-".
- תוכנית משחק: אחרי המסקנות אתה קובע איך אנחנו משחקים בשבוע הבא. ההנחיות נגזרות מהנתונים (למשל הרבה איבודים בשליש ההתקפה: מוסרים מוקדם יותר ולא מחכים עד הקו). כל הנחיה היא פעולה על המגרש שאפשר לבצע, לא סיסמה.
- לכל שחקן יש תפקיד בתוכנית, שנאמר אליו ישירות ובחום, כמו מאמן לפני משחק. השחקן צריך להרגיש שהמאמן מכיר אותו ויודע מה הוא נותן לקבוצה.
- יעדים לשבוע הבא הם מספרים שאפשר למדוד אחרי חמישי הבא, ונגזרים מהחולשות שבגיליון.`;

/* ---------- compact raw data for the collector ---------- */

const KEEP = ['goals', 'assists', 'secondAssists', 'shots', 'shotsOn', 'passesmade', 'passattempts', 'throughBalls',
  'tacklesmade', 'tackleattempts', 'interceptions', 'possessionLost', 'lostDef', 'lostMid', 'lostAtt'];
const HE = Object.fromEntries(TOTALS_HE);
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [HE[k] || k, o[k] || 0]));

/** One match, short: our and their team totals, and one compact line per player with the index. */
export function compactMatch(m, performanceIndex, toRating) {
  const resultHe = { W: 'ניצחון', D: 'תיקו', L: 'הפסד' }[m.result];
  return {
    'יריבה': m.opponent.name,
    'סוג משחק': TYPE_HE[m.type] || m.type,
    'תוצאה': `${m.gf}-${m.ga}`,
    'סיום': resultHe,
    'שחקנים אצלנו': m.ourPlayers.length,
    'שחקנים אצל היריבה': m.oppPlayers.length,
    'העמדה נספרת בדירוג': m.oppPlayers.length - m.ourPlayers.length <= 1 ? 'כן' : 'לא, חסרו לנו שחקנים',
    'אנחנו': pick(m.ourTotals, KEEP),
    'היריבה': pick(m.oppTotals, KEEP),
    'שחקנים שלנו': m.ourPlayers.map((p) => ({ 'שם': p.name, 'דירוג ביצוע במשחק (מתוך 10)': toRating(performanceIndex(p, m).score), ...pick(p, KEEP), 'יציאות מעמדה': p.outOfPosition || 0 })),
  };
}

const TYPE_HE = { league: 'ליגה', playoff: 'פלייאוף', friendly: 'ידידות' };
const round1 = (n) => Math.round(n * 10) / 10;
const sum = (list, key) => list.reduce((t, m) => t + (m[key] || 0), 0);
/* Stats checked for an unusual match, [team-totals key, Hebrew label]. Our side only; goals against is checked too. */
const OUTLIER_KEYS = [['shots', 'בעיטות'], ['throughBalls', 'כדורי עומק'], ['possessionLost', 'איבודים'], ['lostAtt', 'איבודים בשליש ההתקפה'], ['passesmade', 'מסירות מוצלחות'], ['tacklesmade', 'תיקולים מוצלחים']];
const OUTLIER_SIGMA = 1.8; /* how far from the week's average, in standard deviations, counts as unusual */
const OUTLIER_SHARE = 0.3; /* at most this share of the week's matches is listed as unusual (never fewer than 3 allowed) */

/**
 * The whole week at a glance: totals and per-match averages for us and for the opponents, and the few matches
 * that really stand out from the week's average. Computed here, so the numbers are exact.
 */
export function weekOverview(matches) {
  const n = matches.length;
  /* Goals come from the scores (the 'שערים' line below), not from player lines, which can miss a scorer. */
  const STATS = KEEP.filter((k) => k !== 'goals');
  const sides = (key) => ({
    'סך הכל': pick(Object.fromEntries(STATS.map((k) => [k, sum(matches.map((m) => m[key]), k)])), STATS),
    'ממוצע למשחק': pick(Object.fromEntries(STATS.map((k) => [k, round1(sum(matches.map((m) => m[key]), k) / n)])), STATS),
  });
  const count = (r) => matches.filter((m) => m.result === r).length;
  const series = [...OUTLIER_KEYS.map(([k, label]) => ({ label, get: (m) => m.ourTotals[k] || 0 })), { label: 'שערים שספגנו', get: (m) => m.ga }, { label: 'שערים שכבשנו', get: (m) => m.gf }];
  const exceptions = series.flatMap(({ label, get }) => {
    const values = matches.map(get);
    const mean = values.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
    return sd === 0 ? [] : matches.map((m, i) => ({ m, label, value: values[i], mean, z: Math.abs(values[i] - mean) / sd }))
      .filter((x) => x.z >= OUTLIER_SIGMA);
  }).sort((a, b) => b.z - a.z)
    .filter((x, i, all) => all.findIndex((y) => y.m === x.m && y.label === x.label) === i)
    .slice(0, Math.max(3, Math.ceil(n * OUTLIER_SHARE)))
    .map((x) => ({ 'משחק': `מול ${x.m.opponent.name} (${x.m.gf}-${x.m.ga})`, 'נתון': x.label, 'במשחק הזה': x.value, 'ממוצע למשחק בשבוע': round1(x.mean) }));
  const ratio = (made, total) => (total ? `${Math.round((made / total) * 100)}% (${made} מתוך ${total})` : 'אין נתון');
  const shots = (key) => sum(matches.map((m) => m[key]), 'shots');
  return {
    'משחקים': n,
    'ניצול מצבים של השבוע (שערים מתוך בעיטות)': {
      'אנחנו': ratio(sum(matches, 'gf'), shots('ourTotals')),
      'היריבות': ratio(sum(matches, 'ga'), shots('oppTotals')),
    },
    'מספר שחקנים בכל משחק': matches.map((m) => `מול ${m.opponent.name} (${m.gf}-${m.ga}): אצלנו ${m.ourPlayers.length}, אצלם ${m.oppPlayers.length}`),
    'מאזן': { 'ניצחונות': count('W'), 'תיקו': count('D'), 'הפסדים': count('L') },
    'שערים': { 'כבשנו': sum(matches, 'gf'), 'ספגנו': sum(matches, 'ga') },
    'אנחנו': sides('ourTotals'),
    'היריבות': sides('oppTotals'),
    'משחקים חריגים (רחוקים מאוד מהממוצע של השבוע)': exceptions,
  };
}

/** Every number token in a text, to check that facts only quote numbers that were in the data. */
export const numbersIn = (text) => new Set(String(text).match(/\d+(?:\.\d+)?/g) || []);
