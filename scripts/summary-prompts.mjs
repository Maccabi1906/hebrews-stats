/* What the summaries ask Claude for: output schemas, system prompts and the Hebrew data sent for a block or a match. */
import { z } from 'zod';

export const SummarySchema = z.object({
  headline: z.string().describe('כותרת קצרה לתקופה, עד 10 מילים'),
  team: z.string().describe('2-3 משפטים על הקבוצה בתקופה: תוצאות ומה בלט בנתונים'),
  players: z.array(z.object({
    name: z.string().describe('שם השחקן בדיוק כפי שהופיע בנתונים'),
    conclusion: z.string().describe('המסקנה העיקרית מ-10 המשחקים, 2-3 משפטים עם מספרים'),
    keyStats: z.array(z.object({
      label: z.string().describe('שם הנתון בעברית, קצר'),
      value: z.string().describe('הערך כפי שמופיע בנתונים, למשל "63%" או "12"'),
    })).describe('4-6 הנתונים שעליהם נשענת המסקנה'),
    strengths: z.array(z.string()).describe('1-3 נקודות חוזק, כל אחת עם מספר ועם מה שזה נותן לקבוצה'),
    critique: z.array(z.string()).describe('1-3 הערות ביקורת, כל אחת עם מספר ועם ההשפעה על הקבוצה: מה זה עולה לנו או מה זה נותן'),
    focus: z.array(z.string()).describe('1-3 דברים להמשיך להתמקד בהם ב-10 המשחקים הבאים, מעשיים'),
  })),
});

export const SYSTEM = `אתה אנליסט של קבוצת EA SPORTS FC Pro Clubs בשם The Hebrews. כותבים בעברית, לחברים בקבוצה.
מקבלים JSON עם נתוני 10 המשחקים. כל השדות כבר בעברית: לכל שחקן "סכומים", "אחוזים" (כבר מחושבים, עם המספרים שמאחוריהם), ו"מדד ביצוע" שמחושב מהפעולות.
הציון של EA לא משמש אותנו ואין להזכיר אותו.

מילון מונחים (להשתמש במילים האלה בדיוק):
- בישול: המסירה האחרונה לפני שער.
- בישול שני: המסירה שלפני הבישול. לא לחבר בישולים ובישולים שניים למספר אחד ולא לקרוא להם "מצבי כיבוש".
- עקיפת שחקן: כדרור שעבר יריב. זה לא בישול.
- כדור עומק: מסירה אל מאחורי קו ההגנה של היריב.
- חטיפה: יירוט של מסירה של היריב. זכייה בכדור: לקיחת כדור מהיריב בכל דרך.
- איבוד: כדור שעבר ליריב, מחולק לשליש הגנה / אמצע / התקפה.

כללים:
- מדד הביצוע הוא הניקוד של האתר שלנו: כל פעולה במשחק שווה נקודות (שער, בישול, כדור עומק, תיקול מוצלח מוסיפים; איבוד, עבירה וכרטיס מורידים). כשמזכירים אותו כותבים תמיד "מדד הביצוע" במלואו, עם "נקודות למשחק", ומשווים לממוצע הקבוצה. למשל: "מדד הביצוע שלו 22 נקודות למשחק, מול ממוצע קבוצתי של 19". לא לכתוב "מדד של 22" או "שיא של 34" בלי להסביר.
- כל מספר בטקסט צריך להיות מובן לבד: מה נספר ובכמה משחקים. לא מילים כמו "מאזן האיבודים" או "מארגן" בלי הסבר. משפט אחד, רעיון אחד.
- כל טענה נשענת על מספר מהנתונים, ומעתיקים מספרים ואחוזים כמו שהם. אסור לחשב אחוז חדש ואסור להמציא נתון.
- שופטים לפי כל הנתונים יחד: ניצול מצבים, דיוק בעיטות, דיוק מסירות, כדורי עומק, בישולים ובישולים שניים, תיקולים, חטיפות, זכיות בכדור, איבודים (ובמיוחד בשליש ההגנה), עבירות וכרטיסים.
- לכל ביקורת ולכל חוזקה להסביר את ההשפעה על הקבוצה, בשפה מקצועית של מאמן. למשל: איבוד בשליש ההגנה פותח מתפרצת ליריבה קרוב לשער שלנו; איבוד בשליש ההתקפה עוצר מתקפה ומחזיר את היריבה למשחק; ניצול מצבים נמוך מבזבז את העבודה של הקבוצה שבנתה את המצב; כרטיס צהוב מגביל את השחקן בתיקולים ומסכן הרחקה; חטיפות וזכיות בכדור מתחילות מתקפות ומורידות לחץ מההגנה.
- העמדה היא העמדה שהשחקן שיחק בה הכי הרבה. לא לקרוא לשחקן שוער אם העמדה שלו אינה שוער, ולא לשפוט שחקן שדה לפי הצלות.
- שחקן עם מעט משחקים: לציין שהמדגם קטן.
- הכל בעברית, בלי מילים באנגלית חוץ משמות שחקנים וקבוצות.
- בנתונים המרכזיים (keyStats): כל נתון בכרטיס משלו, ערך אחד לכל כרטיס, בלי חיבור של שני נתונים עם "+".
- טון ענייני וחברי, בלי הגזמות ובלי אימוג'י. משפטים קצרים.
- להחזיר שחקן אחד לכל שחקן בנתונים, באותו סדר.`;

/* Hebrew names for the totals, so the model never sees (or repeats) English field names. */
export const TOTALS_HE = [
  ['goals', 'שערים'], ['assists', 'בישולים'], ['secondAssists', 'בישולים שניים'], ['shots', 'בעיטות'],
  ['shotsOn', 'בעיטות למסגרת'], ['passesmade', 'מסירות מוצלחות'], ['passattempts', 'ניסיונות מסירה'],
  ['throughBalls', 'כדורי עומק'], ['tacklesmade', 'תיקולים מוצלחים'], ['tackleattempts', 'ניסיונות תיקול'],
  ['interceptions', 'חטיפות'], ['possessionWon', 'זכיות בכדור'], ['possessionLost', 'איבודים'],
  ['lostDef', 'איבודים בשליש ההגנה'], ['lostMid', 'איבודים באמצע'], ['lostAtt', 'איבודים בשליש ההתקפה'],
  ['beats', 'עקיפות שחקן'], ['dribbles', 'כדרורים מוצלחים'], ['foulsConceded', 'עבירות'],
  ['yellows', 'כרטיסים צהובים'], ['redcards', 'כרטיסים אדומים'], ['saves', 'הצלות'],
];

const POS_HE = { goalkeeper: 'שוער', defender: 'הגנה', midfielder: 'קישור', forward: 'התקפה' };
const PART_HE = { attack: 'התקפה', passing: 'מסירות', defense: 'הגנה', possession: 'איבודים', discipline: 'משמעת', team: 'תוצאה ושער נקי' };

/* "63% (12 מתוך 19)": the percentage with the counts behind it, so nothing needs computing. */
const ratio = (made, total) => (total ? `${Math.round((made / total) * 100)}% (${made} מתוך ${total})` : 'אין נתון');

function percentages(t, games) {
  return {
    'ניצול מצבים (שערים מתוך בעיטות)': ratio(t.goals || 0, t.shots || 0),
    'דיוק בעיטות (למסגרת מתוך בעיטות)': ratio(t.shotsOn || 0, t.shots || 0),
    'דיוק מסירות': ratio(t.passesmade || 0, t.passattempts || 0),
    'הצלחת תיקולים': ratio(t.tacklesmade || 0, t.tackleattempts || 0),
    'איבודים למשחק': games ? Math.round(((t.possessionLost || 0) / games) * 10) / 10 : 0,
  };
}

export function payload(period, label) {
  return {
    'תקופה': label,
    'משחקים בתקופה': period.matches,
    'המצטיין לפי המדד': period.winner?.name || null,
    'ממוצע הקבוצה במדד הביצוע (נקודות למשחק)': (() => {
      const g = period.rows.reduce((t, r) => t + r.games, 0);
      return g ? Math.round((period.rows.reduce((t, r) => t + r.index * r.games, 0) / g) * 10) / 10 : 0;
    })(),
    'שחקנים': period.rows.map((r) => ({
      'שם': r.name,
      'עמדה': POS_HE[r.pos] || r.pos,
      'משחקים': r.games,
      'ניצחונות': r.wins,
      'מדד ביצוע (נקודות למשחק, ממוצע)': r.index,
      'מדד ביצוע במשחק הכי טוב שלו (נקודות)': r.best,
      'מאיפה הגיעו הנקודות (למשחק, לפי תחום)': Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [PART_HE[k] || k, v])),
      'סכומים': Object.fromEntries(TOTALS_HE.map(([k, he]) => [he, r.totals[k] || 0])),
      'אחוזים': percentages(r.totals, r.games),
    })),
  };
}

export function matchList(matches) {
  const RESULT_HE = { W: 'ניצחון', D: 'תיקו', L: 'הפסד' };
  return matches.map((m) => ({ 'יריבה': m.opponent.name, 'תוצאה': `${m.gf}-${m.ga}`, 'סיום': RESULT_HE[m.result] || m.result }));
}


const GLOSSARY = SYSTEM.slice(SYSTEM.indexOf('מילון מונחים'), SYSTEM.indexOf('כללים:'));

export const MatchSchema = z.object({
  headline: z.string().describe('כותרת קצרה למשחק, עד 10 מילים'),
  why: z.string().describe('3-4 משפטים: למה ניצחנו, הפסדנו או סיימנו בתיקו, לפי השוואת הנתונים מול היריבה'),
  factors: z.array(z.object({
    label: z.string().describe('שם הנתון בעברית'),
    ours: z.string().describe('הערך שלנו כפי שמופיע בנתונים'),
    theirs: z.string().describe('הערך של היריבה כפי שמופיע בנתונים'),
  })).describe('3-5 הנתונים שהכריעו את המשחק'),
  players: z.array(z.object({
    name: z.string().describe('שם השחקן בדיוק כפי שהופיע בנתונים'),
    verdict: z.string().describe('משפט אחד או שניים על המשחק שלו, עם מספרים'),
    positives: z.array(z.string()).describe('0-2 דברים טובים, כל אחד עם מספר ומה זה נתן לקבוצה'),
    critique: z.array(z.string()).describe('1-3 הערות ביקורת, כל אחת עם מספר ועם ההשפעה על הקבוצה'),
  })),
});

export const MATCH_SYSTEM = `אתה אנליסט של קבוצת EA SPORTS FC Pro Clubs בשם The Hebrews. כותבים בעברית, לחברים בקבוצה, אחרי משחק אחד.
מקבלים JSON עם תוצאת המשחק, השוואת נתוני הקבוצות (שלנו מול היריבה), ושורה לכל שחקן שלנו עם הנתונים שלו במשחק ו"מדד ביצוע" שמחושב מהפעולות.
הציון של EA לא משמש אותנו ואין להזכיר אותו.

${GLOSSARY}
כללים:
- מדד הביצוע הוא הניקוד של האתר שלנו: כל פעולה במשחק שווה נקודות (שער, בישול, כדור עומק, תיקול מוצלח מוסיפים; איבוד, עבירה וכרטיס מורידים). כשמזכירים אותו כותבים תמיד "מדד הביצוע" במלואו, עם "נקודות", ומשווים לשחקנים האחרים במשחק. למשל: "מדד הביצוע שלו במשחק 31 נקודות, הגבוה בקבוצה". לא לכתוב "מדד של 22" או "שיא של 34" בלי להסביר.
- כל מספר בטקסט צריך להיות מובן לבד: מה נספר ובכמה משחקים. לא מילים כמו "מאזן האיבודים" או "מארגן" בלי הסבר. משפט אחד, רעיון אחד.
- קודם להסביר למה המשחק הסתיים כך, מתוך השוואת הנתונים: בעיטות ומסגרת, ניצול מצבים, מסירות ודיוק, כדורי עומק, איבודים (ובמיוחד בשליש ההגנה), תיקולים וחטיפות, כרטיסים.
- כדורי עומק מוצלחים ומסירות מפתח (בישולים ובישולים שניים) חשובים מאוד במדידה: להתייחס אליהם אצל כל שחקן. ב-EA אין נתון בשם "מסירת מפתח", הכי קרוב הוא בישולים ובישולים שניים.
- לכל שחקן: ביקורת על הנתונים המרכזיים, וכל הערה עם ההשפעה על הקבוצה, בשפה מקצועית של מאמן.
- כל טענה נשענת על מספר מהנתונים, מעתיקים מספרים ואחוזים כמו שהם, ואסור להמציא או לחשב אחוז חדש.
- לא לקרוא לשחקן שוער אם העמדה שלו אינה שוער.
- הכל בעברית, בלי מילים באנגלית חוץ משמות שחקנים וקבוצות. בלי אימוג'י. משפטים קצרים.
- להחזיר שחקן אחד לכל שחקן בנתונים, באותו סדר.`;

const MATCH_TOTALS = TOTALS_HE.filter(([k]) => !['passattempts', 'tackleattempts', 'saves', 'redcards'].includes(k));
const TYPE_HE = { league: 'ליגה', playoff: 'פלייאוף', friendly: 'ידידות' };
const RESULT_WORD = { W: 'ניצחון', D: 'תיקו', L: 'הפסד' };

function sideStats(t) {
  return {
    ...Object.fromEntries(MATCH_TOTALS.map(([k, he]) => [he, t[k] || 0])),
    ...Object.fromEntries(Object.entries(percentages(t, 1)).filter(([k]) => k !== 'איבודים למשחק')),
  };
}

export function matchPayload(m, performanceIndex, mainPos) {
  return {
    'יריבה': m.opponent.name,
    'סוג משחק': TYPE_HE[m.type] || m.type,
    'תוצאה': `${m.gf}-${m.ga} (${RESULT_WORD[m.result] || m.result})`,
    'הסתיים בעזיבה': Boolean(m.dnf),
    'השוואת קבוצות': { 'אנחנו': sideStats(m.ourTotals), 'היריבה': sideStats(m.oppTotals) },
    'שחקנים': m.ourPlayers.map((p) => ({
      'שם': p.name,
      'עמדה': POS_HE[mainPos(p.name) || p.pos] || p.pos,
      'מדד ביצוע במשחק (נקודות)': performanceIndex(p, m).score,
      'נתונים': sideStats(p),
    })),
  };
}
