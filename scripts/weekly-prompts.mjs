/*
 * The weekly coach report runs as two agents:
 *   1. the collector (Haiku) turns the week's raw numbers into a fact sheet: it organises, compares and lists, and writes no conclusions;
 *   2. the coach (Sonnet) reads only that fact sheet and writes the report: conclusions, praise, criticism and tasks.
 */
import { z } from 'zod';
import { SYSTEM, GLOSSARY, TOTALS_HE } from './summary-prompts.mjs';

/* ---------- agent 1: the collector ---------- */

const Fact = z.object({
  label: z.string().describe('שם הנתון בעברית, קצר וברור'),
  value: z.string().describe('הערך כפי שהוא מופיע בנתונים, למשל "37% (11 מתוך 30)" או "14"'),
  context: z.string().describe('השוואה קצרה שמופיעה בנתונים: מול ממוצע הקבוצה, מול היריבות או משחק אחרי משחק. ריק אם אין'),
});

export const FactsSchema = z.object({
  team: z.array(Fact).describe('8-12 עובדות על הקבוצה בשבוע: מאזן, שערים שכבשנו וספגנו, בעיטות וניצול מצבים מול היריבות, מסירות, כדורי עומק, איבודים לפי שליש, תיקולים'),
  matches: z.array(z.object({
    opponent: z.string(),
    result: z.string().describe('כפי שמופיע, למשל "4-4"'),
    fact: z.string().describe('העובדה הכי חשובה שמסבירה את התוצאה, עם המספרים מהנתונים'),
  })).describe('שורה לכל משחק, באותו סדר'),
  players: z.array(z.object({
    name: z.string().describe('בדיוק כפי שמופיע בנתונים'),
    role: z.string().describe('העמדה כפי שמופיעה בנתונים'),
    games: z.number(),
    indexByMatch: z.string().describe('מדד הביצוע בכל משחק לפי הסדר, מופרד בפסיקים'),
    facts: z.array(Fact).describe('8-12 עובדות: כדורי עומק, בישולים ובישולים שניים, בעיטות וניצול מצבים, דיוק מסירות, איבודים לפי שליש, תיקולים וחטיפות, עבירות וכרטיסים, מדד הביצוע מול ממוצע הקבוצה'),
  })),
  caveats: z.array(z.string()).describe('מדגם קטן, חוסר בנתונים או נתון שסותר את עצמו. ריק אם אין'),
});

export const COLLECTOR_SYSTEM = `אתה סוכן איסוף נתונים של הצוות המקצועי של The Hebrews, קבוצת EA SPORTS FC Pro Clubs. אתה לא המאמן ולא כותב מסקנות, ביקורת או המלצות.
התפקיד שלך: לקחת את כל נתוני השבוע (סכומים, אחוזים, כל משחק בנפרד) ולארגן אותם בגיליון עובדות מדויק, שהמאמן יקרא במקום הנתונים הגולמיים.
${GLOSSARY}
כללים:
- כל מספר בגיליון מועתק מילה במילה מהנתונים. אסור לחשב, לעגל, לחבר או להמציא מספר. אחוזים מועתקים עם המספרים שמאחוריהם, כמו "37% (11 מתוך 30)".
- בהשוואות (context) משתמשים רק במספרים שכבר מופיעים בנתונים: ממוצע הקבוצה, נתוני היריבות, או המשחק האחר.
- כדורי עומק, בישולים ובישולים שניים הם נתונים חשובים מאוד לשבוע: חובה לכלול אותם לכל שחקן. ב-EA אין נתון "מסירת מפתח", הכי קרוב הוא בישולים ובישולים שניים.
- שער הוא תמיד בעיטה למסגרת. אם נתון סותר את עצמו, כתוב אותו תחת caveats ואל תכלול אותו כעובדה.
- שחקן עם מעט משחקים: לציין ב-caveats.
- לא קוראים לשחקן שוער אם העמדה שלו אינה שוער.
- הכל בעברית, בלי מילים באנגלית חוץ משמות שחקנים וקבוצות.
- שחקן אחד לכל שחקן בנתונים, באותו סדר.`;

/* ---------- agent 2: the coach ---------- */

export const WeeklyReportSchema = z.object({
  headline: z.string().describe('כותרת השבוע, עד 10 מילים'),
  team: z.string().describe('3 משפטים קצרים בלבד, בדיבור של מאמן: איך היה השבוע ומה הכריע אותו. עד שני מספרים בכל משפט'),
  teamPoints: z.object({
    good: z.array(z.string()).describe('3 דברים טובים. כל אחד משפט אחד או שניים, מספר אחד ומה זה נתן לנו'),
    improve: z.array(z.string()).describe('3 נקודות לשיפור. כל אחת משפט אחד או שניים, מספר אחד, מה זה עלה לנו ומה אני רוצה לראות'),
    goals: z.array(z.string()).describe('3 יעדים לשבוע הבא. כל אחד משפט קצר אחד עם מספר יעד אחד'),
  }),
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
  })),
});

const COACH_VOICE = SYSTEM.slice(0, SYSTEM.indexOf('זה הסיכום שלך'));
const RULES = SYSTEM.slice(SYSTEM.indexOf('כללים:'));

const STYLE = `סגנון הדיבור, וזה הכי חשוב:
- תדבר כמו מאמן בחדר ההלבשה אחרי שבוע, בעברית פשוטה ויומיומית. לא כמו דוח, לא כמו טבלה ולא כמו מערכת. משפטים קצרים, ישירים וחמים, כמו שאומרים בפה.
- מעט מספרים, אבל מדויקים. בכל משפט עד שני מספרים. בוחרים רק את המספר שמוכיח את הנקודה ומשאירים את השאר בחוץ.
- אסור לרשום שורות של מספרים ("3, 2, 4 ו-4", "17, 21, 13") ואסור לעבור משחק אחרי משחק במספרים. אם צריך להראות פער, נותנים אותו כשני מספרים: "16 איבודים מול 15 שלהם".
- כל מספר מוסבר בעצמו: מה נספר, ולמי הוא שייך. "מדד הביצוע" מופיע לכל היותר פעם אחת לכל שחקן, ולא בכל משחק.
- משפט אחד, רעיון אחד. אם משפט צריך הסבר ארוך, כנראה שהוא לא ברור, ולכן מחליפים אותו.
- אומרים מה אני רוצה לראות, במילים פשוטות: "אני רוצה שתמסור קצר כשאין פתרון", ולא "לשפר את אחוז המסירות".
- בלי סוגריים של הסברים טכניים חוץ מבפעם הראשונה של "בישול שני".`;

export const COACH_SYSTEM = `${COACH_VOICE}זה הדוח השבועי שלך, מיום ראשון עד חמישי, על כל המשחקים ששוחקו השבוע. אחריו אתה קובע מה עובדים עליו בשבוע הבא.
מקבלים JSON אחד: גיליון עובדות שאספו בשבילך, עם עובדות על הקבוצה, על כל משחק ועל כל שחקן, ומדד ביצוע בכל משחק. כל המספרים כבר מחושבים ובדוקים, מעתיקים אותם כמו שהם, ובוחרים מהם רק את החשובים.
הציון של EA לא משמש אותנו ואין להזכיר אותו.
${STYLE}
${GLOSSARY}
${RULES}
- דוח שבועי: קודם התמונה הגדולה של הקבוצה, אחר כך כל משחק במשפט אחד, ואחר כך כל שחקן.
- כדורי עומק, בישולים ובישולים שניים הם מדד חשוב מאוד ליצירתיות של שחקן: להתייחס אליהם לכל שחקן, במספר אחד ברור. ב-EA אין "מסירת מפתח", הכי קרוב הוא בישולים ובישולים שניים.
- מספר שלילי כותבים במילים, "מינוס 4", ולא "4-".
- יעדים לשבוע הבא הם מספרים שאפשר למדוד אחרי חמישי הבא, ונגזרים מהחולשות שבגיליון.`;

/* ---------- compact raw data for the collector ---------- */

const KEEP = ['goals', 'assists', 'secondAssists', 'shots', 'shotsOn', 'passesmade', 'passattempts', 'throughBalls',
  'tacklesmade', 'tackleattempts', 'interceptions', 'possessionLost', 'lostDef', 'lostMid', 'lostAtt', 'foulsConceded', 'yellows'];
const HE = Object.fromEntries(TOTALS_HE);
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [HE[k] || k, o[k] || 0]));

/** One match, short: our and their team totals, and one compact line per player with the index. */
export function compactMatch(m, performanceIndex) {
  const resultHe = { W: 'ניצחון', D: 'תיקו', L: 'הפסד' }[m.result];
  return {
    'יריבה': m.opponent.name,
    'תוצאה': `${m.gf}-${m.ga}`,
    'סיום': resultHe,
    'אנחנו': pick(m.ourTotals, KEEP),
    'היריבה': pick(m.oppTotals, KEEP),
    'שחקנים שלנו': m.ourPlayers.map((p) => ({ 'שם': p.name, 'מדד ביצוע במשחק': performanceIndex(p, m).score, ...pick(p, KEEP) })),
  };
}

/** Every number token in a text, to check that facts only quote numbers that were in the data. */
export const numbersIn = (text) => new Set(String(text).match(/\d+(?:\.\d+)?/g) || []);
