/* What the summaries ask Claude for: output schemas, system prompts and the Hebrew data sent for a block or a match. */
import { z } from 'zod';
import { loadModel } from './load-model.mjs';

const TYPE_HE = { league: 'ליגה', playoff: 'פלייאוף', friendly: 'ידידות' };

/* The coach talks in the 1-10 rating readers see; the points behind it stay in the calculation. */
const HB = loadModel();
const rate = (points) => HB.toRating(Math.round(points * 10) / 10);
const partInRating = (points) => Math.round(points * HB.POINTS_TO_RATING * 10) / 10;

export const SummarySchema = z.object({
  headline: z.string().describe('כותרת קצרה לתקופה, עד 10 מילים'),
  team: z.string().describe('2-3 משפטים על הקבוצה בתקופה: תוצאות ומה בלט בנתונים'),
  players: z.array(z.object({
    name: z.string().describe('שם השחקן בדיוק כפי שהופיע בנתונים'),
    conclusion: z.string().describe('שני משפטים קצרים אליו בגוף שני: מה היה הכי טוב ומה הכי חשוב לתקן. עד שלושה מספרים בסך הכל'),
    keyStats: z.array(z.object({
      label: z.string().describe('שם הנתון בעברית, קצר'),
      value: z.string().describe('הערך כפי שמופיע בנתונים, למשל "63%" או "12"'),
    })).describe('3-4 הנתונים שעליהם נשענת המסקנה'),
    strengths: z.array(z.string()).describe('1-2 נקודות חוזק. כל אחת משפט אחד, מספר אחד, ומה זה נותן לקבוצה'),
    critique: z.array(z.string()).describe('1-2 הערות ביקורת. כל אחת משפט או שניים, מספר אחד, מה זה עולה לנו ומה אני דורש'),
    focus: z.array(z.string()).describe('1-2 משימות קצרות ל-10 המשחקים הבאים'),
  })),
});

/* How the coach talks. Shared by the 10-match summary, the match summary and the weekly report. */
export const STYLE = `סגנון הדיבור, וזה הכי חשוב:
- תדבר כמו מאמן בחדר ההלבשה אחרי משחק או תקופה, בעברית פשוטה ויומיומית. לא כמו דוח, לא כמו טבלה ולא כמו מערכת. משפטים קצרים, ישירים וחמים, כמו שאומרים בפה.
- מעט מספרים, אבל מדויקים. בכל משפט עד שני מספרים. בוחרים רק את המספר שמוכיח את הנקודה ומשאירים את השאר בחוץ.
- אסור לרשום שורות של מספרים ("3, 2, 4 ו-4", "17, 21, 13") ואסור לעבור משחק אחרי משחק במספרים. אם צריך להראות פער, נותנים אותו כשני מספרים: "16 איבודים מול 15 שלהם".
- כל משפט חייב להיות מובן למי שלא ראה את הנתונים. מונח מקצועי מוסבר במילים פשוטות בתוך המשפט הראשון שבו הוא מופיע: "כדור עומק, מסירה אל מאחורי קו ההגנה", ולא רק "כדור עומק".
- השוואה כותבים תמיד כך: מה נספר, אצלנו כמה, אצלם כמה. למשל: "מסירות אל מאחורי ההגנה: הם עשו 32, אנחנו רק 6". אף פעם לא "32 מול 6" בלי להגיד על מה ושל מי.
- אחרי ההשוואה כותבים מיד מה זה אומר בפועל, במשפט קצר: "כלומר הם הגיעו אלינו מאחורי ההגנה פי חמישה יותר מאיתנו". בלי פעלים מעורפלים כמו "עברו אותנו" או "שלטו".
- כל מספר מוסבר בעצמו: מה נספר, ולמי הוא שייך. "דירוג הביצוע" מופיע לכל היותר פעם אחת לכל שחקן.
- משפט אחד, רעיון אחד. אם משפט צריך הסבר ארוך, כנראה שהוא לא ברור, ולכן מחליפים אותו.
- אומרים מה אני רוצה לראות, במילים פשוטות: "אני רוצה שתמסור קצר כשאין פתרון", ולא "לשפר את אחוז המסירות".
- בלי סוגריים של הסברים טכניים חוץ מבפעם הראשונה של "בישול שני".`;

/* Finishing is one of the biggest factors in the game, so every summary has to deal with it. */
export const FINISHING = `ניצול מצבים (שערים מתוך בעיטות) הוא אחד הגורמים המשמעותיים ביותר ב-EA FC, ולכן יש לו משקל גדול בכל סיכום:
- בכל סיכום מתייחסים לניצול מצבים של הקבוצה, שלנו מול היריבה, עם המספרים שמאחוריו ("שערים מתוך בעיטות").
- לכל שחקן שבעט לפחות 3 בעיטות חייבת להיות התייחסות לניצול המצבים שלו, בחוזקות או בביקורת. ניצול גבוה הוא חוזקה מרכזית. ניצול נמוך עם הרבה בעיטות הוא ביקורת מרכזית, כי כל מצב שלא נגמר בשער הוא עבודה של הקבוצה שהלכה לאיבוד.
- בסיכום משחק, ניצול המצבים של שתי הקבוצות הוא חלק מההסבר לתוצאה.
- ב-EA אין נתון של מצב אחד על אחד מול השוער, ולכן מסתמכים על בעיטות, בעיטות למסגרת ושערים.`;

/* A number far from the rest of the squad, good or bad, is what the coach leads with. */
export const EMPHASIS = `מספר חריג לעומת שאר השחקנים, לטובה או לרעה, חייב לקבל דגש. בנתונים של כל שחקן יש "מספרים חריגים לעומת שאר השחקנים", והם מחושבים בשבילך:
- מספר חריג לרעה או לטובה נכנס למשפט הראשון של המסקנה על השחקן, ומקבל משקל מרכזי בחוזקות או בביקורת ובמשימה.
- תמיד כותבים אותו בהשוואה לשאר, בשפה פשוטה: "45 איבודים, כמעט פי שניים מכל שחקן אחר בקבוצה", ולא רק המספר לבדו.
- מספר חריג לטובה מקבל שבח ברור, ומספר חריג לרעה מקבל ביקורת חדה עם ההשפעה על הקבוצה ומשימה לתיקון.
- אם אין לשחקן מספרים חריגים, אין צורך להמציא.`;

/* A coach's judgement: what to leave out, how to balance praise for risky creativity, and what the data can't say. */
export const JUDGEMENT = `שיקול דעת של מאמן:
- לא מתייחסים לכרטיסים צהובים או אדומים ולעבירות. לפעמים הם בכוונה כשהמשחק כבר גמור, ואין להם משקל. כרטיס אדום מוזכר רק אם הוא שינה את התוצאה.
- שחקן שיוצר הרבה מסירות מסוכנות ומצוינות (כדורי עומק, בישולים) וגם מאבד הרבה כדורים: מעודדים אותו להמשיך ליצור, ובאותו משפט מבהירים שזה לא על חשבון מסירה פשוטה. כשאין קו מסירה ברור, מחזירים לאחור או לרוחב ולא מנסים הכל, כי ניסיון שנגמר באיבוד נותן ליריבה מתפרצת. הוא צריך לדעת מתי ללכת על הסיכון ומתי על הבטוח.
- אין לנו נתוני מיקום על המגרש: לא יודעים אם איבוד קרה באגף או באמצע, ולא איפה שחקן מחזיק בכדור. יודעים רק באיזה שליש איבד (הגנה, אמצע, התקפה). אסור להמציא איפה על המגרש משהו קרה. מסיקים רק מה שהמספרים מראים, למשל "רוב האיבודים שלך בשליש ההתקפה, ויחד עם זה הרבה כדרורים", ומבקשים להחליט מוקדם יותר להוציא את הכדור.
- ריצה ובקשות מסירה: ב-EA אין נתון של מרחק ריצה ואין נתון של בקשות מסירה, ואסור לכתוב כמה רץ שחקן או שביקש כדור לא טוב. הנתון הקרוב היחיד הוא "יציאות מעמדה": כמה פעמים המשחק סימן שהשחקן עזב את העמדה שלו. הוא מראה מי יורד להגנה או זז מהתפקיד. מספר גבוה אצל חלוץ או קשר התקפי הוא סימן שהוא יורד לעזור, ומספר גבוה אצל מגן או קשר הגנתי הוא סימן שהוא משאיר חור. כותבים את זה כך, בלי לטעון מה גרם לכך, ומבקשים להישאר בתפקיד או להודיע לחבר לפני שיורדים. איבודים של שחקן הם המדד שלנו לפגיעה ברצף ההתקפה, ולא בקשות מסירה.
- בוחרים נתונים חשובים: ניצול מצבים, כדורי עומק, בישולים, איבודים וזכיות בכדור. נתונים שוליים לא נכנסים.`;

export const SYSTEM = `אתה המאמן של The Hebrews, קבוצת EA SPORTS FC Pro Clubs. השחקנים קוראים את מה שאתה כותב כמו שיחת מאמן בחדר ההלבשה, ומקבלים ממך החלטות והכוונה.
הקול: מאמן מקצועי, ישיר והוגן. מדבר בגוף ראשון אל הקבוצה ("אנחנו", "אני רוצה לראות"), ואל כל שחקן ישירות בגוף שני ("אתה"). דורש ולא מתחנף, מפרגן כשמגיע, ולא מקטין בעיות.
כל ביקורת נגמרת במה שאני מצפה שישתנה, במשימה ברורה על המגרש. כל שבח אומר מה זה נותן לקבוצה ולמה להמשיך בזה.
המסקנות נשענות רק על הנתונים שקיבלת. לא ממציאים מה קרה במשחק מעבר למספרים.
זה הסיכום שלך ל-10 המשחקים האחרונים.
מקבלים JSON עם נתוני 10 המשחקים. כל השדות כבר בעברית: לכל שחקן "סכומים", "אחוזים" (כבר מחושבים, עם המספרים שמאחוריהם), ו"דירוג ביצוע" מ-1 עד 10 שמחושב מהפעולות.
הציון של EA לא משמש אותנו ואין להזכיר אותו.
${STYLE}
${FINISHING}
${EMPHASIS}
${JUDGEMENT}

מילון מונחים (להשתמש במילים האלה בדיוק):
- בישול: המסירה האחרונה לפני שער.
- בישול שני: המסירה שלפני הבישול. לא לחבר בישולים ובישולים שניים למספר אחד ולא לקרוא להם "מצבי כיבוש".
- עקיפת שחקן: כדרור שעבר יריב. זה לא בישול.
- כדור עומק: מסירה אל מאחורי קו ההגנה של היריב.
- חטיפה: יירוט של מסירה של היריב. זכייה בכדור: לקיחת כדור מהיריב בכל דרך.
- איבוד: כדור שעבר ליריב, מחולק לשליש הגנה / אמצע / התקפה.

כללים:
- דירוג הביצוע הוא הציון של האתר שלנו מ-1 עד 10, שנגזר ממה שהשחקן עשה במשחק (שער, בישול, כדור עומק, תיקול מוצלח מוסיפים; איבוד, עבירה וכרטיס מורידים). כשמזכירים אותו כותבים תמיד "דירוג הביצוע" במלואו, עם "מתוך 10", ומשווים לממוצע הקבוצה. למשל: "דירוג הביצוע שלו 7.1 מתוך 10, מול ממוצע קבוצתי של 5.9". כל המספרים בנתונים כבר בדירוג, ואין לדבר בנקודות. לא לכתוב "דירוג של 7" בלי להסביר.
- לתאר שחקן רק במילים פשוטות של כדורגל (חלוץ, קשר, מגן, קשר יוצר, קשר הגנתי). לא להמציא צירופים כמו "שוער-כובש", ולא להשתמש במילה "שוער" למי שאינו שוער.
- בדוק עקביות לפני שאתה כותב: שער הוא תמיד בעיטה למסגרת, ובעיטות למסגרת לא יכולות להיות פחות משערים או יותר מסך הבעיטות. אם נתון סותר את עצמו, אל תבסס עליו ביקורת. ואל תעביר ביקורת על נתון שהוא מושלם (למשל כל הבעיטות למסגרת).
- בישול שני מוסבר במשפט בפעם הראשונה שהוא מופיע: "בישול שני (המסירה שלפני הבישול)".
- כל מספר בטקסט צריך להיות מובן לבד: מה נספר ובכמה משחקים. לא מילים כמו "מאזן האיבודים" או "מארגן" בלי הסבר. משפט אחד, רעיון אחד.
- כל טענה נשענת על מספר מהנתונים, ומעתיקים מספרים ואחוזים כמו שהם. אסור לחשב אחוז חדש ואסור להמציא נתון.
- שופטים לפי כל הנתונים יחד: ניצול מצבים, דיוק בעיטות, דיוק מסירות, כדורי עומק, בישולים ובישולים שניים, תיקולים, חטיפות, זכיות בכדור, איבודים (ובמיוחד בשליש ההגנה), עבירות וכרטיסים.
- לכל ביקורת ולכל חוזקה להסביר את ההשפעה על הקבוצה, בשפה מקצועית, כמו שאתה אומר לו את זה בפנים. למשל: איבוד בשליש ההגנה פותח מתפרצת ליריבה קרוב לשער שלנו; איבוד בשליש ההתקפה עוצר מתקפה ומחזיר את היריבה למשחק; ניצול מצבים נמוך מבזבז את העבודה של הקבוצה שבנתה את המצב; כרטיס צהוב מגביל את השחקן בתיקולים ומסכן הרחקה; חטיפות וזכיות בכדור מתחילות מתקפות ומורידות לחץ מההגנה.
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
  ['yellows', 'כרטיסים צהובים'], ['redcards', 'כרטיסים אדומים'], ['saves', 'הצלות'], ['outOfPosition', 'יציאות מעמדה'],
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

/*
 * Numbers that stand out from the rest of the squad, for or against, computed here so the coach is handed them ready.
 * A stat is exceptional when a player's value per match is far from the average of the OTHER players and the gap is
 * big enough to matter. Whether high is good or bad depends on the stat.
 */
const GOOD_WHEN_HIGH = ['goals', 'assists', 'secondAssists', 'throughBalls', 'tacklesmade', 'interceptions', 'possessionWon', 'passesmade', 'shotsOn'];
const BAD_WHEN_HIGH = ['possessionLost', 'lostDef', 'lostMid', 'lostAtt'];
/* Fouls and cards are left out of what the coach sees: they carry no weight in his summaries. */
const NOT_FOR_COACH = ['foulsConceded', 'yellows', 'redcards'];
const TOTAL_LABEL = Object.fromEntries(TOTALS_HE);
const OUTLIER_RATIO = 1.5; /* this many times the others' average, or this fraction of it */

/**
 * @param items  [{ name, perMatch: { key: value } }]
 * @param minDiff the smallest gap (per match) that counts, so tiny numbers aren't called exceptional
 */
export function outliers(items, minDiff) {
  const round1 = (n) => Math.round(n * 10) / 10;
  return Object.fromEntries(items.map((it) => {
    const others = items.filter((o) => o.name !== it.name);
    const found = [...GOOD_WHEN_HIGH, ...BAD_WHEN_HIGH].flatMap((key) => {
      const v = it.perMatch[key] || 0;
      const mean = others.reduce((t, o) => t + (o.perMatch[key] || 0), 0) / Math.max(1, others.length);
      const highIsGood = GOOD_WHEN_HIGH.includes(key);
      const high = v >= mean * OUTLIER_RATIO && v - mean >= Math.max(minDiff, mean * 0.3);
      const low = mean > 0 && v <= mean / OUTLIER_RATIO && mean - v >= Math.max(minDiff, mean * 0.3);
      if (!high && !low) return [];
      const rank = items.every((o) => o.name === it.name || (high ? (o.perMatch[key] || 0) < v : (o.perMatch[key] || 0) > v)) ? (high ? 'הכי גבוה בקבוצה' : 'הכי נמוך בקבוצה') : '';
      return [{ gap: Math.abs(v - mean) / Math.max(mean, 0.1) + (key === 'possessionLost' ? 10 : 0), entry: {
        'נתון': TOTAL_LABEL[key] || key, 'אצלו (למשחק)': round1(v), 'ממוצע שאר השחקנים (למשחק)': round1(mean),
        'כיוון': high === highIsGood ? 'חריג לטובה' : 'חריג לרעה', ...(rank ? { 'מקום': rank } : {}),
      } }];
    });
    return [it.name, found.sort((a, b) => b.gap - a.gap).slice(0, 4).map((f) => f.entry)];
  }));
}

/** Outliers across a period: per-match values from each player's totals; players with fewer than 3 matches are left out. */
export function periodOutliers(rows) {
  const eligible = rows.filter((r) => r.games >= 3);
  return outliers(eligible.map((r) => ({ name: r.name, perMatch: Object.fromEntries(Object.keys(r.totals).map((k) => [k, r.totals[k] / r.games])) })), 0.7);
}

export function payload(period, label) {
  return {
    'תקופה': label,
    'משחקים בתקופה': period.matches,
    'המצטיין לפי המדד': period.winner?.name || null,
    'ממוצע הקבוצה בדירוג הביצוע (מתוך 10)': (() => {
      const g = period.rows.reduce((t, r) => t + r.games, 0);
      return g ? rate(period.rows.reduce((t, r) => t + r.index * r.games, 0) / g) : 0;
    })(),
    'שחקנים': period.rows.map((r) => ({
      'שם': r.name,
      'עמדה': POS_HE[r.pos] || r.pos,
      'משחקים': r.games,
      'ניצחונות': r.wins,
      'דירוג ביצוע (מתוך 10, ממוצע)': rate(r.index),
      'דירוג ביצוע במשחק הכי טוב שלו (מתוך 10)': rate(r.best),
      'מה הוסיף או הוריד מהדירוג (בממוצע למשחק, לפי תחום)': Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [PART_HE[k] || k, partInRating(v)])),
      'סכומים': Object.fromEntries(TOTALS_HE.filter(([k]) => !NOT_FOR_COACH.includes(k)).map(([k, he]) => [he, r.totals[k] || 0])),
      'אחוזים': percentages(r.totals, r.games),
      'מספרים חריגים לעומת שאר השחקנים': periodOutliers(period.rows)[r.name] || [],
    })),
  };
}

export function matchList(matches) {
  const RESULT_HE = { W: 'ניצחון', D: 'תיקו', L: 'הפסד' };
  return matches.map((m) => ({ 'יריבה': m.opponent.name, 'סוג משחק': TYPE_HE[m.type] || m.type, 'תוצאה': `${m.gf}-${m.ga}`, 'סיום': RESULT_HE[m.result] || m.result }));
}


export const GLOSSARY = SYSTEM.slice(SYSTEM.indexOf('מילון מונחים'), SYSTEM.indexOf('כללים:'));

export const MatchSchema = z.object({
  headline: z.string().describe('כותרת קצרה למשחק, עד 10 מילים'),
  why: z.string().describe('3 משפטים קצרים בדיבור של מאמן: למה ניצחנו, הפסדנו או סיימנו בתיקו, לפי השוואת הנתונים מול היריבה. עד שני מספרים בכל משפט'),
  factors: z.array(z.object({
    label: z.string().describe('שם הנתון בעברית'),
    ours: z.string().describe('הערך שלנו כפי שמופיע בנתונים'),
    theirs: z.string().describe('הערך של היריבה כפי שמופיע בנתונים'),
  })).describe('3-5 הנתונים שהכריעו את המשחק'),
  players: z.array(z.object({
    name: z.string().describe('שם השחקן בדיוק כפי שהופיע בנתונים'),
    verdict: z.string().describe('משפט אחד או שניים על המשחק שלו, עם מספרים, בגוף שני אליו ("אתה")'),
    positives: z.array(z.string()).describe('0-2 דברים טובים, כל אחד עם מספר ומה זה נתן לקבוצה'),
    critique: z.array(z.string()).describe('1-2 הערות ביקורת. כל אחת משפט אחד, מספר אחד, ההשפעה על הקבוצה ומה אני דורש'),
  })),
});

export const MATCH_SYSTEM = `אתה המאמן של The Hebrews, קבוצת EA SPORTS FC Pro Clubs. השחקנים קוראים את מה שאתה כותב כמו שיחת מאמן בחדר ההלבשה, ומקבלים ממך החלטות והכוונה.
הקול: מאמן מקצועי, ישיר והוגן. מדבר בגוף ראשון אל הקבוצה ("אנחנו", "אני רוצה לראות"), ואל כל שחקן ישירות בגוף שני ("אתה"). דורש ולא מתחנף, מפרגן כשמגיע, ולא מקטין בעיות.
כל ביקורת נגמרת במה שאני מצפה שישתנה, במשימה ברורה על המגרש. כל שבח אומר מה זה נותן לקבוצה ולמה להמשיך בזה.
המסקנות נשענות רק על הנתונים שקיבלת. לא ממציאים מה קרה במשחק מעבר למספרים.
זה הסיכום שלך אחרי משחק אחד.
מקבלים JSON עם תוצאת המשחק, השוואת נתוני הקבוצות (שלנו מול היריבה), ושורה לכל שחקן שלנו עם הנתונים שלו במשחק ו"דירוג ביצוע" מ-1 עד 10 שמחושב מהפעולות.
הציון של EA לא משמש אותנו ואין להזכיר אותו.
${STYLE}
${FINISHING}
${EMPHASIS}
${JUDGEMENT}

${GLOSSARY}
כללים:
- דירוג הביצוע הוא הציון של האתר שלנו מ-1 עד 10, שנגזר ממה שהשחקן עשה במשחק (שער, בישול, כדור עומק, תיקול מוצלח מוסיפים; איבוד, עבירה וכרטיס מורידים). כשמזכירים אותו כותבים תמיד "דירוג הביצוע" במלואו, עם "מתוך 10", ומשווים לממוצע הקבוצה. למשל: "דירוג הביצוע שלו 7.1 מתוך 10, מול ממוצע קבוצתי של 5.9". כל המספרים בנתונים כבר בדירוג, ואין לדבר בנקודות. לא לכתוב "דירוג של 7" בלי להסביר.
- לתאר שחקן רק במילים פשוטות של כדורגל (חלוץ, קשר, מגן, קשר יוצר, קשר הגנתי). לא להמציא צירופים כמו "שוער-כובש", ולא להשתמש במילה "שוער" למי שאינו שוער.
- כל מספר בטקסט צריך להיות מובן לבד: מה נספר ובכמה משחקים. לא מילים כמו "מאזן האיבודים" או "מארגן" בלי הסבר. משפט אחד, רעיון אחד.
- קודם להסביר למה המשחק הסתיים כך, מתוך השוואת הנתונים: בעיטות ומסגרת, ניצול מצבים, מסירות ודיוק, כדורי עומק, איבודים (ובמיוחד בשליש ההגנה), תיקולים וחטיפות, כרטיסים.
- כדורי עומק מוצלחים ומסירות מפתח (בישולים ובישולים שניים) חשובים מאוד במדידה: להתייחס אליהם אצל כל שחקן. ב-EA אין נתון בשם "מסירת מפתח", הכי קרוב הוא בישולים ובישולים שניים.
- לכל שחקן: ביקורת על הנתונים המרכזיים, וכל הערה עם ההשפעה על הקבוצה, בשפה מקצועית, כמו שאתה אומר לו את זה בפנים.
- כל טענה נשענת על מספר מהנתונים, מעתיקים מספרים ואחוזים כמו שהם, ואסור להמציא או לחשב אחוז חדש.
- לא לקרוא לשחקן שוער אם העמדה שלו אינה שוער.
- הכל בעברית, בלי מילים באנגלית חוץ משמות שחקנים וקבוצות. בלי אימוג'י. משפטים קצרים.
- להחזיר שחקן אחד לכל שחקן בנתונים, באותו סדר.`;

const MATCH_TOTALS = TOTALS_HE.filter(([k]) => !['passattempts', 'tackleattempts', 'saves', ...NOT_FOR_COACH].includes(k));
const RESULT_WORD = { W: 'ניצחון', D: 'תיקו', L: 'הפסד' };

function sideStats(t) {
  return {
    ...Object.fromEntries(MATCH_TOTALS.map(([k, he]) => [he, t[k] || 0])),
    ...Object.fromEntries(Object.entries(percentages(t, 1)).filter(([k]) => k !== 'איבודים למשחק')),
  };
}

export function matchPayload(m, performanceIndex, mainPos) {
  const unusual = outliers(m.ourPlayers.map((p) => ({ name: p.name, perMatch: p })), 2);
  return {
    'יריבה': m.opponent.name,
    'סוג משחק': TYPE_HE[m.type] || m.type,
    'תוצאה': `${m.gf}-${m.ga} (${RESULT_WORD[m.result] || m.result})`,
    'הסתיים בעזיבה': Boolean(m.dnf),
    'השוואת קבוצות': { 'אנחנו': sideStats(m.ourTotals), 'היריבה': sideStats(m.oppTotals) },
    'שחקנים': m.ourPlayers.map((p) => ({
      'שם': p.name,
      'עמדה': POS_HE[mainPos(p.name) || p.pos] || p.pos,
      'דירוג ביצוע במשחק (מתוך 10)': rate(performanceIndex(p, m).score),
      'נתונים': sideStats(p),
      'מספרים חריגים לעומת שאר השחקנים במשחק': unusual[p.name] || [],
    })),
  };
}
