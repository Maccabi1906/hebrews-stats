/*
 * The assistant coach: Avi Nimni's second pair of eyes (at the owner's request).
 *   1. Before the bigger summaries are published (the player profiles, and a 10-match block written by hand), he reads the same data and the coach's draft, and lists what is wrong: a number that
 *      is not in the data or belongs to someone else, a conclusion the numbers don't support, a tone that doesn't fit the rating
 *      (no praise for 7.5 and up, harsh words for a good game, a free pass for a weak one), or Hebrew that reads as translated.
 *      The coach rewrites once with those notes, and the code checks run again. One review per item, to keep the cost down.
 *   2. Every 20 league and playoff matches, the two meet (staffMeeting): code computes how the coach's words lined up with the
 *      ratings over those 20 matches; the assistant points out where they didn't; the coach answers and sets the agreements that
 *      go into every summary after it. Saved in staff[<key>] in data/summaries.json.
 * Everything the assistant sees is computed in code. He gathers nothing and calls no tools.
 */
import { z } from 'zod';
import { LOSSES_CONTEXT } from './position-compare.mjs';

export const STAFF_EVERY = 20;
export const HIGH_RATING = 7.5;

const ASSISTANT = `אתה יואב זיו, עוזר המאמן של אבי נמני (דמות מקורית: בלי סיפורים או ציטוטים של אדם אמיתי), המאמן של הקבוצה ב-EA SPORTS FC Pro Clubs. התפקיד שלך: לוודא שהמאמן לא מתבלבל בנתונים, שהמסקנות שלו נובעות מהסטטיסטיקה, ושהטון שלו מתאים לדירוג. אתה לא כותב את הסיכום. אתה בודק אותו ומעיר כמו עוזר מאמן טוב: קצר, ענייני, ורק על מה שבאמת חשוב.`;

export const REVIEW_SYSTEM = `${ASSISTANT}
מקבלים את הנתונים שהמאמן קיבל, ואת הטיוטה שלו (JSON). בודקים:
- מספרים: כל מספר בטיוטה מופיע בנתונים, ושייך לשחקן שעליו נכתב. שום אחוז או סכום לא מחושב מחדש.
- השוואה הוגנת: כשהטיוטה משווה או בוחרת בין שחקנים, זה בתוך אותה עמדה ולפי מה שמשוקלל למספר המשחקים, ונאמר כמה משחקים יש לכל אחד. שחקן עם מעט משחקים לא נפסל ולא מוכתר. כשיש בנתונים "שיתופי פעולה", המסקנות על ההרכב מתחברות אליהם, ואף טענה לא אומרת שאחד מסר לשני (אין נתון כזה). כל צמד ב"מי משחק טוב ליד מי" הוא משפט פשוט שאפשר להגיד לשחקנים: מה עובד, מה לא ידוע ומה עושים, מספר אחד או שניים במילים, בלי מאזן כמו X-Y-Z ובלי ממוצעים עם נקודה.
- מסקנות: כל מסקנה נובעת מהמספרים. אין סיבה בלי נתון (מיקום, לחץ, זווית). השערה נאמרת כהשערה.
- טון מול דירוג: שחקן עם ${HIGH_RATING} ומעלה בדירוג הביצוע מקבל פרגון ברור עם נתון ומשפט שדוחף להמשיך, וביקורת רק על בעיה אמיתית. משחק חלש לא מקבל מחמאות בכוח. הביקורת נגמרת במשימה.
- עמדה: כל שחקן נשפט לפי העמדה ששיחק בה, ומושווה רק לשחקנים באותה עמדה.
- איבודים: לפי רמת היריבה, מי שלט במשחק, ניצול המצבים והמסירות של השחקן. חלוץ או קשר לא מבוקר על איבודים מול יריבה חזקה אם הוא ניסה ויצר.
${LOSSES_CONTEXT}
- עברית: טבעית, משפטים קצרים, בלי שמות קבוצות יריבות, בלי נקודה-פסיק, בלי תרגום מאנגלית, ובלי ז'רגון של פרשן ("שליש ההגנה", משהו "יקר", "הדפוס ש...", "שווה פחות", "צריך לדייק"). כל משפט הוא משפט מלא שאפשר להגיד לשחקן.
אם הכל תקין, agree הוא true ואין הערות. אל תחפש הערות בכוח: הערה רק על טעות אמיתית.`;

export const ReviewSchema = z.object({
  agree: z.boolean().describe('true אם הטיוטה יכולה להתפרסם כמו שהיא'),
  issues: z.array(z.object({
    where: z.string().describe('איפה: שם השחקן או החלק בסיכום'),
    problem: z.string().describe('מה לא נכון, במשפט אחד, עם המספר מהנתונים אם צריך'),
    fix: z.string().describe('מה לכתוב במקום, במשפט אחד'),
  })).max(5).describe('עד 5 הערות, החשובות קודם. ריק אם agree'),
});

/** The assistant's prompt for one draft: the coach's own data, then the draft. */
export const reviewPrompt = (data, draft) => `הנתונים שהמאמן קיבל:\n${data}\n\nהטיוטה של המאמן:\n${JSON.stringify(draft)}`;

/** The assistant's notes as one line each, for the coach's rewrite. */
export const reviewNotes = (review) => (review?.agree ? [] : (review?.issues || []).map((i) => `עוזר המאמן (${i.where}): ${i.problem} במקום זה: ${i.fix}`));

/** Code check for the owner's praise rule: a player with 7.5 and up must get at least one compliment. */
export function praiseCheck(data, body) {
  const out = [];
  const squad = body?.['שחקנים'] || [];
  (data.players || []).forEach((p) => {
    const mine = squad.find((x) => x['שם'] === p.name);
    const rating = Number(mine?.['דירוג ביצוע במשחק (מתוך 10)'] ?? mine?.['דירוג ביצוע ביום (מתוך 10)'] ?? NaN);
    const praise = p.positives ?? p.strengths;
    if (rating >= HIGH_RATING && Array.isArray(praise) && !praise.length) out.push(`${p.name} קיבל ${rating} בדירוג הביצוע ולא קיבל אף מחמאה. שחקן עם ${HIGH_RATING} ומעלה מקבל פרגון עם נתון ומשפט שדוחף להמשיך`);
  });
  return out;
}

/* ---------- the staff meeting, every 20 matches ---------- */

/**
 * What the coach said over the last 20 matches, next to what the ratings say: computed in code, no model.
 * For each player: games, average rating in the first and second half of the 20, how many compliments and criticisms he got,
 * the matches where the tone and the rating disagreed, and his last recommendations.
 */
export function staffSheet(HB, matches, store) {
  const last = [...matches].sort((a, b) => a.timestamp - b.timestamp).slice(-STAFF_EVERY);
  const rate = (p, m) => Math.round(HB.toRating(HB.performanceIndex(p, m).score) * 10) / 10;
  const byName = {};
  last.forEach((m, i) => {
    const said = store.matches?.[m.id];
    m.ourPlayers.filter((p) => (p.secondsPlayed || 0) > 0).forEach((p) => {
      const r = rate(p, m);
      const me = said?.players?.find((x) => x.name === p.name);
      const row = (byName[p.name] ||= { games: 0, first: [], second: [], praise: 0, critique: 0, mismatches: [], recommendations: [] });
      row.games += 1;
      (i < last.length / 2 ? row.first : row.second).push(r);
      if (!me) return;
      row.praise += (me.positives || []).length;
      row.critique += (me.critique || []).length;
      if (r >= HIGH_RATING && !(me.positives || []).length) row.mismatches.push(`דירוג ${r} בלי אף מחמאה`);
      if (r >= HIGH_RATING && (me.critique || []).length) row.mismatches.push(`דירוג ${r} עם ביקורת: "${me.critique[0]}"`);
      if (r < 5 && !(me.critique || []).length) row.mismatches.push(`דירוג ${r} בלי ביקורת`);
      if (me.recommendation) row.recommendations.push(me.recommendation);
    });
  });
  const avg = (a) => (a.length ? Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 10) / 10 : null);
  const wins = last.filter((m) => m.result === 'W').length, losses = last.filter((m) => m.result === 'L').length;
  return {
    'משחקים בסקירה': last.length,
    'מאזן': `${wins} ניצחונות, ${last.length - wins - losses} תיקו, ${losses} הפסדים`,
    'סיכומי משחק שנכתבו': last.filter((m) => store.matches?.[m.id]).length,
    'שחקנים': Object.entries(byName).filter(([, r]) => r.games >= 3).map(([name, r]) => ({
      'שם': name,
      'משחקים': r.games,
      'דירוג ממוצע בחצי הראשון': avg(r.first),
      'דירוג ממוצע בחצי השני': avg(r.second),
      'מחמאות שקיבל': r.praise,
      'ביקורות שקיבל': r.critique,
      'פעמים שהטון לא התאים לדירוג': r.mismatches.slice(-4),
      'ההמלצות האחרונות שקיבל': r.recommendations.slice(-3),
    })),
  };
}

export const STAFF_ASSISTANT_SYSTEM = `${ASSISTANT}
זו הפגישה שלך עם המאמן, פעם ב-${STAFF_EVERY} משחקים. מקבלים JSON שחושב בקוד: לכל שחקן הדירוג שלו בחצי הראשון ובחצי השני של התקופה, כמה מחמאות וביקורות קיבל מהמאמן, הפעמים שהטון לא התאים לדירוג, וההמלצות האחרונות שלו; זיכרון הקבוצה ומה למדנו עליה; וההסכמות מהפגישה הקודמת, אם הייתה.
- בודקים אם הדרך שבה המאמן מעיר ומנחה תואמת את המציאות ואת הדירוג: מי מקבל יותר מדי ביקורת ביחס לדירוג שלו, מי לא קיבל פרגון שמגיע לו, איפה ההמלצות חוזרות בלי שהדירוג משתפר.
- בודקים אם ההסכמות מהפגישה הקודמת קוימו.
- רק מה שהנתונים מראים. בלי סיבות שאין עליהן נתון.
- כשמשווים בין שחקנים: רק באותה עמדה, ואומרים כמה משחקים יש לכל אחד. מעט משחקים זו התרשמות, לא מסקנה.`;

export const StaffFindingsSchema = z.object({
  overall: z.string().describe('2-3 משפטים: האם הטון וההנחיות של המאמן תאמו את הדירוג בתקופה הזו'),
  players: z.array(z.object({
    name: z.string().describe('שם השחקן בדיוק כפי שמופיע בנתונים'),
    finding: z.string().describe('משפט אחד: מה הנתונים מראים על ההתאמה בין מה שהמאמן אמר לו לבין הדירוג שלו'),
  })).describe('רק שחקנים שיש עליהם ממצא'),
  proposals: z.array(z.string()).max(4).describe('עד 4 הצעות לשינוי בדרך שבה המאמן מעיר ומנחה'),
});

export const STAFF_COACH_SYSTEM = (persona) => `${persona}
זו הפגישה שלך עם עוזר המאמן, יואב זיו, פעם ב-${STAFF_EVERY} משחקים. קיבלת את אותם נתונים ואת הממצאים שלו. אתה עונה לו כמו מאמן: מקבל את מה שנכון, מסביר כשאתה לא מסכים (רק מהנתונים), וקובע איתו הסכמות לתקופה הבאה. ההסכמות ייכנסו לכל סיכום שתכתוב מעכשיו, אז הן צריכות להיות ברורות ומעשיות.`;

export const StaffSchema = z.object({
  headline: z.string().describe('כותרת, עד 10 מילים: מה יצא מהפגישה'),
  review: z.string().describe('3-4 משפטים: איפה הקבוצה עומדת, והאם הדרך שבה אנחנו מובילים אותה תואמת את המציאות ואת הדירוג'),
  players: z.array(z.object({
    name: z.string().describe('שם השחקן בדיוק כפי שמופיע בנתונים'),
    approach: z.string().describe('משפט אחד: איך ננחה אותו מעכשיו'),
  })).describe('כל שחקן שיש עליו ממצא או שינוי'),
  agreements: z.array(z.string()).min(1).max(5).describe('1-5 הסכמות לתקופה הבאה, כל אחת משפט אחד מעשי'),
});

/** The latest agreements, as the coach reads them in every summary. Empty when there was no meeting yet. */
export function staffAgreements(store) {
  const last = Object.entries(store.staff || {}).sort(([a], [b]) => Number(b) - Number(a))[0]?.[1];
  if (!last?.agreements?.length) return '';
  return `\n\nההסכמות שלך עם עוזר המאמן מהפגישה האחרונה (אחרי ${last.matches} משחקים), שומרים עליהן:\n${last.agreements.map((a) => `- ${a}`).join('\n')}${(last.players || []).length ? `\nאיך ננחה כל שחקן:\n${last.players.map((p) => `- ${p.name}: ${p.approach}`).join('\n')}` : ''}`;
}
