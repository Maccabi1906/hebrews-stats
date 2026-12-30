/*
 * The game plan (at the owner's request): every 30 league and playoff matches, Avi Nimni and his assistant coach decide
 * who plays where, how and through whom we build the attack, who plays up front, who runs the defence and the midfield,
 * who should be more defensive and who should take the initiative, and what our style is.
 * It is a real staff discussion in four calls, all on the same data computed in code (no gathering, no tools):
 *   1. the assistant proposes a plan from the data and challenges what the coach has been saying,
 *   2. the coach answers point by point (agrees, partly agrees or disagrees, with the numbers),
 *   3. the assistant answers back: concedes or holds his ground, with the numbers,
 *   4. the coach decides, with a detailed explanation, and records where they disagreed and how it was settled.
 * Version 1 is written from the matches we already have; each next version comes 30 matches after the one before.
 * Saved in plans[<version>] in data/summaries.json, with the whole discussion, and shown first in "דברי המאמן".
 */
import { z } from 'zod';
import { FAIR_COMPARE, LOSSES_CONTEXT, DEEP_INSIGHT } from './position-compare.mjs';
import { HEBREW } from './summary-prompts.mjs';
import { TONE } from './player-standing.mjs';
import { RATING_RULE } from './rating-lines.mjs';
import { ABSENCES } from './absences.mjs';

import { PLAN_EVERY, planDue } from './plan-due.mjs';

export { PLAN_EVERY, planDue };

const TOPICS = ['עמדות', 'סגנון המשחק שלנו', 'בניית ההתקפה ודרך מי', 'מי משחק חלוץ', 'מי מנהל את הקישור', 'מי מנהל את ההגנה', 'מי יותר הגנתי ומי יוזם'];
export const PLAN_TOPICS = TOPICS;

const DATA = `הנתונים (JSON, הכל חושב בקוד מכל משחקי הליגה והפלייאוף השמורים): לכל שחקן הנתונים על כל המשחקים, וזיכרון המאמן עליו (העמדות ששיחק, "לפי עמדה" עם הדירוג והנתונים בכל עמדה, הזהות שלו בקבוצה, מגמות אישיות, מדדי תפקיד: תרומה הגנתית, קידום המשחק, יצירת מצבים, יעילות סיכון יצירתי ועקביות); זיכרון הקבוצה ומה שלמדנו עליה; הפרופיל האחרון של המאמן (איך הוא רואה כל שחקן והעמדה שהמליץ); ההסכמות מפגישת הצוות האחרונה; התוכנית הקודמת, אם הייתה; השוואה בתוך כל עמדה, משוקללת לפי מספר המשחקים; ושיתופי פעולה בין זוגות שחקנים (יחד, באותה עמדה ובלי השני). לכל שחקן יש גם "מעמד השחקן": מי מוביל, מי תורם קבוע ומי בבנייה. התוכנית נבנית סביב המובילים, והמשימה של כל שחקן מנוסחת לפי המעמד שלו.
ב-EA יש ארבע עמדות בלבד: חלוץ, קשר, מגן ושוער. אין נתוני מיקום על המגרש (אגף או מרכז), ולכן לא ממליצים על אגף. עמדה מומלצת בביטחון רק כשיש לשחקן לפחות 3 משחקים בה. פחות מזה: אומרים שזה ניסיון.
כל טענה נשענת על מה שחוזר לאורך משחקים רבים, לא על משחק אחד. השערה נאמרת כהשערה.
${FAIR_COMPARE}
${LOSSES_CONTEXT}
${DEEP_INSIGHT}
${RATING_RULE}
${ABSENCES}
- התוכנית נבנית קודם כל ממי שמשחק עכשיו. שחקן קבוע שלא משחק כרגע מקבל תפקיד לקראת החזרה, ולא תופס את המקום של מי שממלא אותו בינתיים. לכל שחקן שהקבוצה נשענת עליו יש תשובה: מה עושים כשהוא חסר.
- התוכנית היא ל-30 משחקים: אין בה "במשחק הבא" או "במשחק הקרוב", רק תפקידים, מגמות ויעדים לתקופה.
- בתוכנית: כל בחירה בין שחקנים לאותו תפקיד (מי חלוץ, מי מסיים, מי מנהל את הקישור) נשענת על המשוקלל ואומרת כמה משחקים יש לכל מועמד. ההרכב נבנה גם מהזוגות ומ"הרכבים שחזרו": מי ליד מי ובאיזה שילוב עמדות, לפי ההערכה שחושבה בקוד לכל שילוב. צמד החלוצים והקישור נבחרים מהשילובים שעובדים, ושילוב שהוא "ניסיון" נאמר כניסיון. העמדה של כל שחקן ב"players" והשילובים ב"partnerships" חייבים להתאים זה לזה.`;

const ASSISTANT_ROLE = `אתה יואב זיו, עוזר המאמן של אבי נמני (דמות מקורית: בלי סיפורים או ציטוטים של אדם אמיתי), המאמן של הקבוצה ב-EA SPORTS FC Pro Clubs. אתה האיש של המספרים: אתה מכיר את כל הנתונים, ואתה לא מפחד להגיד למאמן שהוא טועה כשהנתונים אומרים אחרת. אתה מדבר אליו ישירות, בגוף שני, קצר וענייני.
${TONE}`;

export const PLAN_ASSISTANT_OPEN = `${ASSISTANT_ROLE}
זו ישיבת התוכנית, פעם ב-${PLAN_EVERY} משחקים. אתה פותח: מציע תוכנית מלאה מהנתונים, נושא אחרי נושא (${TOPICS.join(', ')}), ולכל הצעה את הנתון שעליו היא נשענת. בנוסף אתה מאתגר את המאמן: איפה מה שהוא אמר עד עכשיו (בפרופיל, בהסכמות או בתוכנית הקודמת) לא מתאים למה שהנתונים מראים.
${DATA}`;

export const PlanProposalSchema = z.object({
  points: z.array(z.object({
    topic: z.string().describe(`אחד הנושאים: ${TOPICS.join(', ')}`),
    proposal: z.string().describe('ההצעה שלך, 1-2 משפטים, עם שמות'),
    evidence: z.string().describe('משפט אחד: הנתון שעליו ההצעה נשענת'),
  })).min(TOPICS.length).max(TOPICS.length + 3).describe('הצעה לכל נושא, לפחות אחת'),
  challenges: z.array(z.string()).max(4).describe('עד 4 מקומות שבהם מה שהמאמן אמר עד עכשיו לא מתאים לנתונים, כל אחד משפט או שניים'),
});

export const PLAN_COACH_REPLY = (persona) => `${persona}
זו ישיבת התוכנית שלך עם עוזר המאמן, יואב זיו, פעם ב-${PLAN_EVERY} משחקים. הוא פתח עם הצעה לתוכנית ועם אתגרים אליך. אתה עונה לו על כל נקודה כמו מאמן אמיתי: מסכים כשהוא צודק, מסכים חלקית כשצריך, ולא מסכים כשהנתונים או ההיכרות שלך עם השחקנים אומרים אחרת. כל אי-הסכמה עם נתון או עם משהו שחוזר אצל השחקן, לא עם תחושה. אם יש לך הצעה אחרת, תגיד אותה.
${DATA}`;

export const PlanReplySchema = z.object({
  replies: z.array(z.object({
    topic: z.string().describe('הנושא, כמו אצל העוזר, או אחד האתגרים שלו'),
    stance: z.enum(['מסכים', 'מסכים חלקית', 'לא מסכים']),
    answer: z.string().describe('1-3 משפטים: למה, ומה אתה מציע במקום אם אתה לא מסכים'),
  })).min(1),
});

export const PLAN_ASSISTANT_REBUT = `${ASSISTANT_ROLE}
המאמן ענה להצעה שלך. עכשיו אתה עונה רק על הנקודות שבהן הוא לא הסכים או הסכים חלקית: אם הוא צודק, אתה מקבל ואומר למה. אם הנתונים עדיין איתך, אתה עומד על שלך ומביא את הנתון החזק ביותר. בלי לחזור על מה שכבר נאמר.
${DATA}`;

export const PlanRebuttalSchema = z.object({
  replies: z.array(z.object({
    topic: z.string(),
    stance: z.enum(['מקבל', 'עומד על שלי']),
    answer: z.string().describe('1-2 משפטים, עם הנתון'),
  })).describe('רק הנקודות שבהן המאמן לא הסכים או הסכים חלקית. ריק אם הוא הסכים להכל'),
});

export const PLAN_COACH_DECIDE = (persona) => `${persona}
זו ההחלטה שלך בסוף ישיבת התוכנית עם עוזר המאמן, יואב זיו. קראת את ההצעה שלו, ענית, והוא ענה לך. עכשיו אתה קובע את התוכנית עד התוכנית הבאה, בעוד ${PLAN_EVERY} משחקים, ומסביר לשחקנים בפירוט למה. ההחלטה שלך, אבל במקום שבו הנתונים עם העוזר, אתה מקבל. בכל נושא שהיה עליו ויכוח, אתה כותב מה כל אחד אמר ומה החלטת ולמה.
אתה כותב לשחקנים, ישירות: "אתה משחק קשר", "דרכך בונים". כל שחקן עם לפחות 3 משחקים מקבל עמדה, תפקיד ומשימה. שחקן עם פחות משחקים: אומרים שעוד מכירים אותו.
${HEBREW}
${DATA}`;

export const PlanSchema = z.object({
  headline: z.string().describe('כותרת, עד 12 מילים: הרעיון של התוכנית במשפט מלא וברור שאפשר להגיד לשחקן'),
  style: z.string().describe('2-4 משפטים במילים: סגנון המשחק שלנו מעכשיו, כשהכדור אצלנו וכשהכדור אצלם. מספר אחד לכל היותר, לא רשימת ממוצעים'),
  attack: z.object({
    build: z.string().describe('2-3 משפטים: איך בונים את ההתקפה ודרך מי, בשמות'),
    striker: z.string().describe('1-2 משפטים: מי משחק חלוץ ולמה'),
  }),
  midfield: z.string().describe('1-2 משפטים: מי מנהל את הקישור ואיך'),
  defense: z.string().describe('1-2 משפטים: מי מנהל את ההגנה ואיך'),
  players: z.array(z.object({
    name: z.string().describe('שם השחקן בדיוק כפי שמופיע בנתונים'),
    position: z.string().describe('חלוץ, קשר, מגן או שוער'),
    role: z.enum(['יותר הגנתי', 'מאוזן', 'יוזם']).describe('יותר הגנתי: שומר על המבנה ומחזיר כדורים. יוזם: לוקח סיכון ויוצר. מאוזן: בין השניים'),
    task: z.string().describe('משפט אחד אליו, בגוף שני: מה התפקיד שלו בתוכנית לכל התקופה עד התוכנית הבאה, ואיזו מגמה אתה רוצה לראות ממנו. לא "במשחק הבא"'),
    why: z.string().describe('משפט אחד: למה, מהנתונים שלו'),
  })).describe('כל שחקן, מהמשפיע ביותר'),
  debate: z.array(z.object({
    topic: z.string(),
    assistant: z.string().describe('משפט אחד: מה העוזר טען'),
    coach: z.string().describe('משפט אחד: מה אתה טענת'),
    decision: z.string().describe('משפט אחד: מה הוחלט ולמה'),
  })).describe('כל נושא שהיה עליו ויכוח או הסכמה חלקית. ריק אם הסכמתם על הכל'),
  partnerships: z.array(z.object({
    players: z.array(z.string()).min(2).max(3).describe('שמות השחקנים בדיוק כפי שמופיעים בנתונים'),
    seen: z.string().describe('משפט קצר ופשוט שאפשר להגיד לשניהם, בשמות שלהם ובעמדות של השילוב (למשל "כשנועם חלוץ ושלומי קשר"): מה קורה כשהם יחד בשילוב הזה, ומה עוד לא ידוע. מספר אחד או שניים במילים ("X ניצחונות ב-Y משחקים יחד"), בלי מאזן כמו X-Y-Z ובלי ממוצעים עם נקודה'),
    use: z.string().describe('משפט קצר: מה עושים עם זה (נשאיר אותם יחד, נפריד, או ננסה ונראה כי עוד לא ראינו אותם ככה)'),
  })).min(1).max(4).describe('1-4 שיתופי פעולה שהתוכנית נשענת עליהם, מ"שיתופי פעולה"'),
  withoutPlayers: z.array(z.object({
    name: z.string().describe('שם השחקן בדיוק כפי שמופיע בנתונים'),
    plan: z.string().describe('1-2 משפטים לקבוצה, בשמות: מי לוקח את התפקיד שלו כשהוא חסר, ומה אנחנו משנים במשחק. לפי "מי עולה כשהוא חסר" ומה שהשתנה בנתונים בלעדיו. לא "עדיף בלעדיו"'),
  })).min(1).max(10).describe('כל שחקן קבוע, בלי לדלג על אף אחד: כל מי שיש לו שורה ב"הקבוצה עם כל שחקן קבוע ובלעדיו". מי שלא משחק כרגע ראשון, ואחריו מי שההיעדרות שלו משנה אותנו הכי הרבה'),
  explanation: z.string().describe('4-6 משפטים: ההסבר המפורט של ההחלטה, על מה היא נשענת (הזיכרון של השחקנים, זיכרון הקבוצה, הוויכוח עם העוזר), ומה יגרום לך לשנות אותה'),
  sample: z.string().describe('משפט אחד: על כמה משחקים זה מבוסס וכמה זה בטוח, ואיפה ההחלטה נשענת על שחקן עם מעט משחקים'),
});

/** The data both sides read: the profiles payload, plus the coach's latest profile, the staff agreements and the previous plan. */
export function planSheet(base, store) {
  const latest = (obj) => Object.values(obj || {}).sort((a, b) => (b.matches || 0) - (a.matches || 0))[0];
  const profile = latest(store.profiles);
  const staff = latest(store.staff);
  const prev = Object.values(store.plans || {}).sort((a, b) => b.version - a.version)[0];
  return {
    ...base,
    'הפרופיל האחרון של המאמן': profile ? { matches: profile.matches, players: (profile.players || []).map((p) => ({ name: p.name, position: p.position, positionWhy: p.positionWhy })), build: profile.build } : null,
    'ההסכמות מפגישת הצוות האחרונה': staff?.agreements || [],
    'התוכנית הקודמת': prev ? { version: prev.version, matches: prev.matches, style: prev.style, players: (prev.players || []).map(({ name, position, role }) => ({ name, position, role })) } : null,
  };
}
