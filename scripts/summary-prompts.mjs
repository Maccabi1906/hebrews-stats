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
- תמיד כותבים אותו בהשוואה לשאר, בשפה פשוטה: "45 איבודים, כשהממוצע של שאר השחקנים 22 והגבוה ביניהם 26", ולא רק המספר לבדו.
- מספר חריג לטובה מקבל שבח ברור, ומספר חריג לרעה מקבל ביקורת חדה עם ההשפעה על הקבוצה ומשימה לתיקון.
- בהשוואה לשאר מציינים תמיד את שני המספרים של שאר השחקנים: הממוצע שלהם והגבוה ביותר מביניהם ("הגבוה ביותר אצל שאר השחקנים" בנתונים). אסור לכתוב "פי שניים", "פי שלושה" או כל "פי" אחר: כותבים את המספרים עצמם, "אצלך 5, אצל שאר השחקנים ממוצע 2.5 והגבוה ביניהם 4".
- לפני שכותבים "הכי הרבה", "הכי מעט" או "חריג" בודקים בנתוני כל השחקנים שאין שחקן אחר עם מספר דומה. אם יש, אומרים את זה ("5 כדורי עומק, ויובל אחריך עם 4") ולא מציגים את הנתון כחריג. משפט על שחקן אחד לא יכול לסתור משפט על שחקן אחר.
- אם אין לשחקן מספרים חריגים, אין צורך להמציא.`;

/* A coach's judgement: what to leave out, how to balance praise for risky creativity, and what the data can't say. */
export const JUDGEMENT = `שיקול דעת של מאמן:
- לא מתייחסים לכרטיסים צהובים או אדומים ולעבירות. לפעמים הם בכוונה כשהמשחק כבר גמור, ואין להם משקל. כרטיס אדום מוזכר רק אם הוא שינה את התוצאה.
- שחקן שיוצר הרבה מסירות מסוכנות ומצוינות (כדורי עומק, בישולים) וגם מאבד הרבה כדורים: מעודדים אותו להמשיך ליצור, ובאותו משפט מבהירים שזה לא על חשבון מסירה פשוטה. כשאין קו מסירה ברור, מחזירים לאחור או לרוחב ולא מנסים הכל, כי ניסיון שנגמר באיבוד נותן ליריבה מתפרצת. הוא צריך לדעת מתי ללכת על הסיכון ומתי על הבטוח.
- אין לנו נתוני מיקום על המגרש: לא יודעים אם איבוד קרה באגף או באמצע, ולא איפה שחקן מחזיק בכדור. יודעים רק באיזה שליש איבד (הגנה, אמצע, התקפה). אסור להמציא איפה על המגרש משהו קרה. מסיקים רק מה שהמספרים מראים, למשל "רוב האיבודים שלך בשליש ההתקפה, ויחד עם זה הרבה כדרורים", ומבקשים להחליט מוקדם יותר להוציא את הכדור.
- יציאות מעמדה: ב-EA יש נתון של כמה פעמים המשחק סימן שהשחקן יצא מהעמדה שלו ("יציאות מעמדה"). זה ספירה של פעמים, לא זמן, ואין נתון של דקות, של מרחק ריצה או של בקשות מסירה, ואסור לכתוב דקות, מרחק או בקשות כאלה. הנתון מסביר מי יורד להגנה, מי משאיר חור ומי לא נמצא בתפקיד.
  - כשהקבוצות שוות בערך (בנתונים "העמדה נספרת בדירוג" הוא "כן"): הנתון חשוב, והוא נכנס גם לדירוג. מי שיוצא הרבה מהעמדה משאיר חור ופוגע בצורה של הקבוצה. מציינים אותו בשם, בהשוואה לשאר, עם משימה: להישאר בתפקיד או להודיע לחבר לפני שיורדים. מי שנשאר בעמדה מקבל שבח.
  - כשחסרו לנו 2 שחקנים או יותר ("העמדה נספרת בדירוג" הוא "לא"): יציאות מעמדה הן טבעיות, כי השחקנים נאלצים לכסות שטח של חברים שחסרים. לא מבקרים על זה, לא מורידים על זה, ואומרים את זה בפירוש בסיכום: "היינו פחות שחקנים, ולכן היציאות מהעמדה הגיוניות".
  - בסיכום של תקופה, הנתון מחושב רק מהמשחקים שבהם העמדה נספרת.
- בוחרים נתונים חשובים: ניצול מצבים, כדורי עומק, בישולים, איבודים וזכיות בכדור. נתונים שוליים לא נכנסים.`;

/* The game itself: how EA FC plays, so the coach judges and advises as someone who knows the meta. */
/* Ratings are measured by role: the coach judges each player by what his position is for. */
export const ROLES = `כל שחקן נמדד לפי העמדה שלו, והדירוג שאתה מקבל כבר מותאם לעמדה (חלוץ, קשר, מגן ושוער):
- חלוץ נמדד בעיקר על שערים, בישולים, בעיטות, ניצול מצבים וכדורי עומק. הגנה (תיקולים וחטיפות) נחשבת אצלו חצי, ואיבוד כדור בהתקפה נסלח יותר. לא מבקרים חלוץ על מעט תיקולים וחטיפות, ולא משבחים אותו בעיקר על הגנה.
- קשר נמדד על מסירות, כדורי עומק, בישולים, שמירה על הכדור וזכיות בכדור. מסירות חשובות אצלו יותר מאצל כל עמדה אחרת, וגם הגנה נחשבת אצלו במלואה.
- מגן נמדד קודם כל על הגנה: תיקולים, חטיפות, זכיות בכדור ושער נקי, ועל איבוד כדור בשליש ההגנה שלנו, שהוא הדבר הכי יקר. בהתקפה פחות מצפים ממנו.
- שוער נמדד על הצלות ושערים שספג, ועל שער נקי.
- ההערכה היא כפולה: א) הערכה תפקידית, עד כמה השחקן ממלא את האחריות של העמדה שלו, ב) הערכה קבוצתית, מה הוא נותן לקבוצה. חלוץ יכול לקבל שבח על תרומה התקפית והערה על איבודים. קשר הגנתי יכול לקבל שבח על הגנה גם בלי שער. מגן יכול להצטיין בהגנה ולקבל המלצה להשתתף יותר בהתקפה. קשר יוצר יכול להיות מרכז המשחק ולקבל הערה על בחירת הרגעים.
- איבוד כדור נשפט לפי ההקשר: איבוד אחרי ניסיון ליצור (כדור עומק, מסירה מסוכנת) שונה מאיבוד של מסירה פשוטה שנכשלה, ואיבוד בשליש ההגנה שלנו יקר יותר מאיבוד בהתקפה. בנתונים יש רק באיזה שליש האיבוד, לא סוג המסירה. שחקן שיוצר הרבה מצבים ומאבד יותר כדורים נשפט ביחס למה שהוא מייצר, ולא מבקרים אותו על מעורבות. חלוץ שמאבד הרבה כדורים בלי תרומה התקפית מקבל ביקורת.
- נפח מסירות לא נחשב הישג בפני עצמו: מסירות קדימה וכדורי עומק מקדמים את המשחק, מסירות אחורה ולצדדים פחות. אם הנתונים לא מראים סוג מסירה, לא מסיקים עליו.
- בזיכרון המאמן יש "מדדי תפקיד" (תרומה הגנתית, קידום המשחק, יצירת מצבים, יעילות סיכון יצירתי, עקביות) מול שחקנים באותה עמדה. משתמשים בהם להשוואה ולהמלצה, ולא סופרים אותם פעם שנייה כאילו הם נתון חדש.
- המלצה היא פעולה על המגרש שנגזרת מהנתונים, למשל "אפשר לבחון הצטרפות מבוקרת יותר להתקפה" או "כדאי לשמר את האחריות שלו במרכז". אסור להמציא סיבה טקטית או לטעון שאתה יודע מה קרה על המגרש: כותבים מה המספרים מראים ומה מבקשים לראות. ירידה עקבית ביחס לממוצע האישי נאמרת כמגמה, בלי לקבוע אם זה תפקיד אחר או ירידה ביכולת.
- בין ביצוע חד-פעמי, דפוס חוזר ומגמה ארוכה: משחק בודד לא נותן מסקנה על שחקן. דפוס הוא משהו שחוזר בכמה משחקים, ומגמה היא כיוון לאורך זמן בזיכרון.
- שוער נשפט על הצלות ושערים שספג רק כשיש נתונים, ואין להעניש שוער על שער בלי לדעת אם אפשר היה למנוע אותו. אין נתון איכות מצבים ואין לברוא כזה.
- משווים שחקן לשחקנים באותה עמדה כשזה אפשרי, ולא לכל הקבוצה: חלוץ שמאבד כדורים מושווה לחלוצים, ולא לקשר.
- העמדה שמופיעה בנתונים היא העמדה הרגילה של השחקן. אם שיחק במשחק בעמדה אחרת, הדירוג של אותו משחק כבר לקח את זה בחשבון.`;

/* The coach knows his players: what he already knows about each one is handed over with every summary. */
export const MEMORY = `אתה מכיר את השחקנים שלך. בנתונים של כל שחקן יש "זיכרון המאמן עליו": כמה משחקים אתה מכיר אותו, העמדה הרגילה שלו, דירוג ממוצע מול הדירוג לאחרונה והמגמה, איפה הוא חריג לעומת שאר השחקנים, ומה אמרת לו ומה ביקשת ממנו בפעמים האחרונות. משתמשים בזה כמו מאמן שעוקב אחרי שחקן לאורך זמן:
- מחברים להווה: "ביקשתי ממך בפעם שעברה למסור קצר, והפעם יש 3 איבודים בשליש ההתקפה במקום 6". אם הוא השתפר, אומרים את זה ומפרגנים. אם לא, אומרים שזה חוזר ודורשים.
- מגמה בעלייה או בירידה נאמרת במילים פשוטות, עם המספרים (הדירוג הממוצע מול הדירוג לאחרונה).
- משווים כל שחקן לשאר: מה חריג אצלו לטובה או לרעה, ומה זה אומר על התפקיד שלו בקבוצה. יציאות מעמדה מושוות לשאר השחקנים ולכמות ההגנה של השחקן: מי שמפנה ועושה הרבה הגנה יוצא מהעמדה מהתפקיד ולא מבקרים אותו על זה, ומי שיוצא יותר מהאחרים בלי עבודת הגנה משאיר חור.
- אם אין זיכרון על שחקן (עדיין מעט משחקים), לא ממציאים לו עבר. לא מצטטים את הזיכרון מילה במילה ולא כותבים "לפי הזיכרון": מדברים כמו מי שיודע.`;

export const META = `המשחק הוא EA FC (פיפא), ואתה מאמן שמכיר איך המשחק עובד ומה מנצח בו. שופטים ונותנים הערות לפי זה:
- משחקים ב-Pro Clubs: כל שחקן הוא אדם אחד על המגרש, ושאר העמדות של הקבוצה, כשחסרים שחקנים, מתמלאות במחשב. קבוצה מסודרת ומחזיקה בעמדה מנצחת קבוצה שכל אחד בה רץ לכדור.
- מה שמנצח ב-FC: סבלנות במסירה. מסירה קצרה ובטוחה כשאין קו, וכדור עומק רק כשהקו פתוח. איבוד כדור קרוב לשער שלנו הוא מתפרצת של היריבה, ולכן איבודים בשליש ההגנה הם הדבר הכי יקר.
- בעיטות: איכות ולא כמות. בעיטה למסגרת אחרי הכנה נותנת יותר משלוש בעיטות מרחוק בלי כיוון. ניצול מצבים הוא ההבדל בין משחק שנגמר 0-0 לניצחון.
- הגנה: חטיפה מראש (לחסום קו מסירה) עדיפה על תיקול. תיקול שנכשל פותח חור. לחץ של שחקן אחד שעוזב את העמדה משאיר את הקבוצה חשופה, והלחץ צריך להיות של כולם יחד או בכלל לא.
- אין לך נתונים על רמת השחקנים (מאפיינים, סגנונות משחק, בנייה של השחקן), ולכן לא נותנים עצות על בנייה. מדברים רק על התנהגות על המגרש שנראית במספרים.
- לא ממציאים מטא שאתה לא בטוח בו. אם אתה לא בטוח, אל תכתוב אותו.`;

/* Teams are rarely the same size. A gap in the number of real players changes how a result and each number should be read. */
export const PLAYER_COUNT = `מספר השחקנים בכל קבוצה משתנה בין משחקים, ובנתונים של כל משחק יש "שחקנים אצלנו" ו"שחקנים אצל היריבה" (בשבוע ובעשרת המשחקים, בכל משחק ברשימה):
- פער של 2-3 שחקנים הוא קושי אמיתי לקבוצה עם פחות שחקנים: המחשב ממלא את העמדות החסרות, יש פחות מסירות ואפשרויות וקשה יותר ללחוץ. תוצאה של 0-0 או הפסד קטן מול קבוצה גדולה ב-2-3 שחקנים היא הישג, וניצחון שלנו מול קבוצה קטנה ב-2-3 שחקנים שווה פחות.
- בכל סיכום, ובכל מסקנה על משחק, מציינים בפירוש את מספר השחקנים של שתי הקבוצות כשיש פער, כמה שחקנים היו אצלנו וכמה אצלם, ומה זה אומר על התוצאה.
- לא שופטים שחקן או קבוצה בחומרה על נתונים שנובעים מהפער (למשל איבודים רבים או מעט בעיטות כשהיינו פחות). וגם לא מקבלים שבח מוגזם כשהיינו יותר.
- ממוצעים של שבוע או של עשרה משחקים נקראים לפי הפער הזה: אם רוב הפערים היו לטובתנו או לרעתנו, אומרים את זה.`;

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
${META}
${PLAYER_COUNT}
${ROLES}
${MEMORY}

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
  ['yellows', 'כרטיסים צהובים'], ['redcards', 'כרטיסים אדומים'], ['saves', 'הצלות'],
];

const POS_HE = { goalkeeper: 'שוער', defender: 'הגנה', midfielder: 'קישור', forward: 'התקפה' };
const PART_HE = { attack: 'התקפה', passing: 'מסירות', defense: 'הגנה', possession: 'איבודים', discipline: 'משמעת', position: 'עמדה', team: 'תוצאה ושער נקי' };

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
        'הגבוה ביותר אצל שאר השחקנים (למשחק)': round1(Math.max(...others.map((o) => o.perMatch[key] || 0), 0)),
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

export function payload(period, label, memory = {}) {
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
      'יציאות מעמדה (רק מהמשחקים שבהם העמדה נספרת)': { 'סך הכל': r.totals.outOfPositionFair || 0, 'מספר המשחקים שנספרו': r.totals.positionGames || 0 },
      'אחוזים': percentages(r.totals, r.games),
      'מספרים חריגים לעומת שאר השחקנים': periodOutliers(period.rows)[r.name] || [],
      ...(memory[r.name] ? { 'זיכרון המאמן עליו': memory[r.name] } : {}),
    })),
  };
}

export function matchList(matches) {
  const RESULT_HE = { W: 'ניצחון', D: 'תיקו', L: 'הפסד' };
  return matches.map((m) => ({ 'יריבה': m.opponent.name, 'סוג משחק': TYPE_HE[m.type] || m.type, 'תוצאה': `${m.gf}-${m.ga}`, 'סיום': RESULT_HE[m.result] || m.result, 'שחקנים אצלנו': m.ourPlayers.length, 'שחקנים אצל היריבה': m.oppPlayers.length, 'העמדה נספרת בדירוג': m.oppPlayers.length - m.ourPlayers.length <= 1 ? 'כן' : 'לא, חסרו לנו שחקנים' }));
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
${META}
${PLAYER_COUNT}
${ROLES}
${MEMORY}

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

export function matchPayload(m, performanceIndex, mainPos, memory = {}) {
  const unusual = outliers(m.ourPlayers.map((p) => ({ name: p.name, perMatch: p })), 2);
  return {
    'יריבה': m.opponent.name,
    'סוג משחק': TYPE_HE[m.type] || m.type,
    'תוצאה': `${m.gf}-${m.ga} (${RESULT_WORD[m.result] || m.result})`,
    'הסתיים בעזיבה': Boolean(m.dnf),
    'שחקנים אצלנו': m.ourPlayers.length,
    'שחקנים אצל היריבה': m.oppPlayers.length,
    'העמדה נספרת בדירוג': m.oppPlayers.length - m.ourPlayers.length <= 1 ? 'כן' : 'לא, חסרו לנו שחקנים',
    'השוואת קבוצות': { 'אנחנו': sideStats(m.ourTotals), 'היריבה': sideStats(m.oppTotals) },
    'שחקנים': m.ourPlayers.map((p) => ({
      'שם': p.name,
      'עמדה': POS_HE[mainPos(p.name) || p.pos] || p.pos,
      'דירוג ביצוע במשחק (מתוך 10)': rate(performanceIndex(p, m).score),
      'יציאות מעמדה': p.outOfPosition || 0,
      ...(memory[p.name] ? { 'זיכרון המאמן עליו': memory[p.name] } : {}),
      'נתונים': sideStats(p),
      'מספרים חריגים לעומת שאר השחקנים במשחק': unusual[p.name] || [],
    })),
  };
}


/**
 * Wording the coach must not use: ratio claims ("פי שניים") compare one player with an average and contradict the
 * next player's own number (one player with 5, another with 4, is not "twice the others").
 * @returns {string[]} the offending phrases, empty when the text is fine
 */
export function ratioClaims(data) {
  return JSON.stringify(data).match(/פי\s+(?:שניים|שתיים|שלושה|שלוש|ארבעה|ארבע|חמישה|חמש|עשרה|\d+(?:\.\d+)?)/g) || [];
}

/* ---------- the day's and the week's standout: a warm write-up about the winner, from that period's matches only ---------- */

export const StandoutSchema = z.object({
  praise: z.string().describe('3-4 משפטים קצרים אל המצטיין בגוף שני, מפרגנים וחמים, על מה שעשה בתקופה הזו בלבד. עד שני מספרים בכל משפט'),
  highlights: z.array(z.object({
    label: z.string().describe('שם הנתון בעברית, קצר'),
    value: z.string().describe('הערך כפי שמופיע בנתונים'),
  })).describe('3-4 הנתונים שבגללם הוא המצטיין'),
});

export const STANDOUT_SYSTEM = `אתה המאמן של The Hebrews, קבוצת EA SPORTS FC Pro Clubs. אתה כותב למצטיין של התקופה (יום משחקים או שבוע) כמה משפטים של פרגון, כמו מאמן שניגש לשחקן אחרי יום טוב ואומר לו מה בדיוק עשה.
- הכל על התקופה הזו בלבד: רק על המשחקים שבנתונים ועל מה שהשחקן עשה בהם. לא על הקריירה, לא על משחקים אחרים ולא על משימות לשבוע הבא.
- הטון חם ומפרגן, וגם מקצועי: אומרים מה השחקן עשה ומה זה נתן לקבוצה, עם המספרים. אפשר משפט אחד קצר שמעודד אותו להמשיך בדיוק את זה. לא ביקורת.
- מסבירים למה הוא המצטיין: מה בלט אצלו לעומת שאר השחקנים בתקופה, לפי הנתונים.
- אם היו משחקים עם פער במספר השחקנים בין הקבוצות, מציינים את זה כשזה משנה את ההערכה: מצטיין שהצליח כשהיינו פחות שחקנים, זה שבח גדול יותר.
- דירוג הביצוע נכתב "דירוג הביצוע" במלואו, עם "מתוך 10".
${STYLE}
${FINISHING}
${EMPHASIS}
${META}
${PLAYER_COUNT}
${ROLES}
${MEMORY}`;

/** The winner's full numbers for the period, plus a short line per other player so the praise can compare. */
export function standoutPayload(kind, period, label, memory = {}, games = []) {
  const base = payload(period, label, memory);
  const winner = base['שחקנים'].find((p) => p['שם'] === period.winner.name);
  const others = base['שחקנים'].filter((p) => p['שם'] !== period.winner.name).map((p) => ({
    'שם': p['שם'], 'משחקים': p['משחקים'], 'דירוג ביצוע (מתוך 10, ממוצע)': p['דירוג ביצוע (מתוך 10, ממוצע)'],
    'שערים': p['סכומים']['שערים'], 'בישולים': p['סכומים']['בישולים'], 'כדורי עומק': p['סכומים']['כדורי עומק'], 'איבודים': p['סכומים']['איבודים'],
  }));
  return { 'סוג': kind === 'day' ? 'מצטיין היום' : 'מצטיין השבוע', 'תקופה': label, 'משחקים בתקופה': period.matches, 'המצטיין': winner, 'שאר השחקנים בתקופה': others,
    'משחקי התקופה': matchList(games) };
}

/**
 * A partial fact check: numbers in the coach's text that appear nowhere in the data he was given. It catches an invented
 * or mis-computed figure (a percentage he worked out himself, a count that is not in the data). It does NOT check that a
 * number is attached to the right player, that a comparison is fair, or that the football reading is right: that stays a
 * judgement of the prompt rules and of the owner's review. Single digits are skipped (too many harmless matches).
 * @returns {string[]} the numbers that were not in the data
 */
export function unverifiedNumbers(data, source) {
  const norm = (t) => String(t).replace(/,/g, '');
  const known = new Set((norm(source).match(/\d+(?:\.\d+)?/g) || []).flatMap((n) => [n, String(Number(n))]));
  const used = norm(JSON.stringify(data)).match(/\d+(?:\.\d+)?/g) || [];
  return [...new Set(used)].filter((n) => (n.includes('.') || n.length >= 2) && !known.has(n) && !known.has(String(Number(n))));
}

/**
 * Second layer of the fact check: a number in one player's text that belongs to ANOTHER player's data and appears nowhere in
 * his own data or in the shared (team/match) data. That is the signature of a figure attributed to the wrong player. A number
 * that two players share cannot be told apart, and a text that names the other player may quote his numbers, so those pass.
 * Still partial: it cannot tell that a comparison is fair or a conclusion is right.
 * @param data the model's output ({ players: [{ name, ... }] })
 * @param body the payload he was given ({ 'שחקנים': [{ 'שם', ... }], ...shared })
 * @returns {{ name: string, numbers: string[] }[]}
 */
export function misattributedNumbers(data, body) {
  const nums = (t) => new Set((String(t).replace(/,/g, '').match(/\d+(?:\.\d+)?/g) || []).filter((n) => n.includes('.') || n.length >= 2));
  const { 'שחקנים': squad = [], ...shared } = body;
  const sharedNums = nums(JSON.stringify(shared));
  return (data.players || []).flatMap((p) => {
    const mine = squad.find((x) => x['שם'] === p.name);
    if (!mine) return [];
    const own = nums(JSON.stringify(mine));
    const text = JSON.stringify({ ...p, name: undefined });
    const namesOthers = squad.filter((x) => x['שם'] !== p.name && text.includes(x['שם']));
    const allowedFromOthers = new Set(namesOthers.flatMap((x) => [...nums(JSON.stringify(x))]));
    const otherNums = new Set(squad.filter((x) => x['שם'] !== p.name).flatMap((x) => [...nums(JSON.stringify(x))]));
    const bad = [...nums(text)].filter((n) => !own.has(n) && !sharedNums.has(n) && otherNums.has(n) && !allowedFromOthers.has(n));
    return bad.length ? [{ name: p.name, numbers: bad }] : [];
  });
}
