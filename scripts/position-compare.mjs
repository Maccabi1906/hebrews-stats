/*
 * Comparing players fairly (at the owner's request), for the profiles and the game plan:
 *  1. Within a position, weighted by how much each player played there. A player with few matches has a noisy average,
 *     so every rate is pulled toward the average of everyone in that position, by PRIOR_GAMES matches' worth of weight:
 *     weighted = (games * his rate + PRIOR_GAMES * position average) / (games + PRIOR_GAMES).
 *     With 3 matches he is pulled most of the way to the average; with 28 he is mostly himself. The raw rate is kept beside it.
 *  2. Partnerships: for each pair of regulars, how the team and each of them did in the matches they played together,
 *     and in the same position (both forwards, both midfielders), against the matches one played without the other.
 *     EA gives no "who passed to whom", so this is only what happened when they were on the pitch together, never a link
 *     between two players' actions. Fewer than PAIR_SOLID matches together is a first impression, and is labelled so.
 * Code only, no model and no tokens.
 */
const PRIOR_GAMES = 5; /* matches' worth of weight given to the position average */
const MIN_PAIR = 3; /* matches together before a pair is shown */
const PAIR_SOLID = 8; /* matches together before a pair is more than a first impression */
const ROLE_HE = { forward: 'חלוץ', midfielder: 'קשר', defender: 'מגן', goalkeeper: 'שוער' };
const round1 = (n) => Math.round(n * 10) / 10;
const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

/** How sure we are about a player's numbers in a position, from how many matches he played there. */
export function confidence(games) {
  if (games < 3) return 'ניסיון בלבד (פחות מ-3 משחקים)';
  if (games < 10) return 'התרשמות ראשונית (3 עד 9 משחקים)';
  return 'מבוסס (10 משחקים ומעלה)';
}

const STATS = [
  ['שערים ל-90 דקות', (p) => p.goals || 0],
  ['בישולים ובישולים שניים ל-90 דקות', (p) => (p.assists || 0) + (p.secondAssists || 0)],
  ['בעיטות ל-90 דקות', (p) => p.shots || 0],
  ['כדורי עומק ל-90 דקות', (p) => p.throughBalls || 0],
  ['תיקולים, חטיפות וזכיות בכדור ל-90 דקות', (p) => (p.tacklesWon || 0) + (p.interceptions || 0) + (p.possessionWon || 0)],
  ['איבודים ל-90 דקות', (p) => p.possessionLost || 0],
];

function lineOf(m, name) { return m.ourPlayers.find((p) => p.name === name && (p.secondsPlayed || 0) > 0); }

/** Every player in every position he played, raw and weighted by games, ranked within the position by the weighted rating. */
export function positionCompare(HB, matches) {
  const score = (p, m) => HB.performanceIndex(p, m, { version: HB.CURRENT_RATING_VERSION }).score;
  const byRole = {};
  for (const m of matches) for (const p of m.ourPlayers) {
    if (!(p.secondsPlayed > 0)) continue;
    const role = HB.roleOf(p);
    ((byRole[role] ||= {})[p.name] ||= []).push({ p, m });
  }
  return Object.fromEntries(Object.entries(byRole).map(([role, players]) => {
    const rows = Object.entries(players).map(([name, list]) => {
      const sec = list.reduce((n, { p }) => n + (p.secondsPlayed || 0), 0) || 1;
      const goals = list.reduce((n, { p }) => n + (p.goals || 0), 0);
      const shots = list.reduce((n, { p }) => n + (p.shots || 0), 0);
      return {
        name, games: list.length, full: sec / 5400,
        score: avg(list.map(({ p, m }) => score(p, m))),
        rates: Object.fromEntries(STATS.map(([he, f]) => [he, (list.reduce((n, { p }) => n + f(p), 0) / sec) * 5400])),
        finishing: shots ? goals / shots : null, shots, goals,
      };
    });
    /* Position averages weigh each player by his matches, so one short spell doesn't set the bar. */
    const games = rows.reduce((n, r) => n + r.games, 0);
    const mean = (f) => rows.reduce((n, r) => n + f(r) * r.games, 0) / games;
    const meanScore = mean((r) => r.score);
    const meanRates = Object.fromEntries(STATS.map(([he]) => [he, mean((r) => r.rates[he])]));
    const withShots = rows.filter((r) => r.shots);
    const meanFinish = withShots.length ? withShots.reduce((n, r) => n + r.goals, 0) / withShots.reduce((n, r) => n + r.shots, 0) : null;
    const shrink = (x, mu, n) => (n * x + PRIOR_GAMES * mu) / (n + PRIOR_GAMES);
    const out = rows.map((r) => ({
      'שם': r.name,
      'משחקים בעמדה': r.games,
      'כמה בטוח': confidence(r.games),
      'דירוג ביצוע ממוצע, גולמי': HB.toRating(r.score),
      'דירוג ביצוע משוקלל לפי מספר המשחקים': HB.toRating(shrink(r.score, meanScore, r.games)),
      'ל-90 דקות, גולמי': Object.fromEntries(STATS.map(([he]) => [he, round1(r.rates[he])])),
      'ל-90 דקות, משוקלל': Object.fromEntries(STATS.map(([he]) => [he, round1(shrink(r.rates[he], meanRates[he], r.games))])),
      'ניצול מצבים (שערים מתוך בעיטות, באחוזים)': r.shots ? { 'גולמי': Math.round(r.finishing * 100), 'משוקלל': Math.round(shrink(r.finishing, meanFinish, r.games) * 100), 'בעיטות': r.shots } : null,
      _rank: shrink(r.score, meanScore, r.games),
    })).sort((a, b) => b._rank - a._rank).map(({ _rank, ...r }) => r);
    return [ROLE_HE[role] || role, {
      'משחקים בעמדה הזו (כל השחקנים יחד)': games,
      'ממוצע העמדה': { 'דירוג ביצוע': HB.toRating(meanScore), ...Object.fromEntries(STATS.map(([he]) => [he, round1(meanRates[he])])) },
      'שחקנים, מהמשוקלל הגבוה לנמוך': out,
    }];
  }));
}

/** Pairs of players: the team and each of them together, in the same position, and apart. */
export function partnerships(HB, matches, minGames = 3) {
  const score = (p, m) => HB.performanceIndex(p, m, { version: HB.CURRENT_RATING_VERSION }).score;
  const names = [...new Set(matches.flatMap((m) => m.ourPlayers.filter((p) => p.secondsPlayed > 0).map((p) => p.name)))]
    .filter((n) => matches.filter((m) => lineOf(m, n)).length >= minGames);
  const teamLine = (ms) => ({
    'משחקים': ms.length,
    'ניצחונות-תיקו-הפסדים': `${ms.filter((m) => m.result === 'W').length}-${ms.filter((m) => m.result === 'D').length}-${ms.filter((m) => m.result === 'L').length}`,
    'שערים שלנו למשחק': round1(avg(ms.map((m) => m.gf)) ?? 0),
    'שערים שספגנו למשחק': round1(avg(ms.map((m) => m.ga)) ?? 0),
  });
  const pairs = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const [a, b] = [names[i], names[j]];
    const together = matches.filter((m) => lineOf(m, a) && lineOf(m, b));
    if (together.length < MIN_PAIR) continue;
    const sameRole = together.filter((m) => HB.roleOf(lineOf(m, a)) === HB.roleOf(lineOf(m, b)));
    const roles = [...new Set(sameRole.map((m) => ROLE_HE[HB.roleOf(lineOf(m, a))]))];
    const side = (me, other) => {
      const without = matches.filter((m) => lineOf(m, me) && !lineOf(m, other));
      const rate = (ms) => HB.toRating(avg(ms.map((m) => score(lineOf(m, me), m))));
      const goals = (ms) => round1(avg(ms.map((m) => lineOf(m, me).goals || 0)));
      return {
        'דירוג ביצוע ממוצע כשהם יחד': rate(together),
        'שערים למשחק כשהם יחד': goals(together),
        /* One or two matches apart say nothing, so they are not compared. */
        ...(without.length >= MIN_PAIR
          ? { 'בלי השני': { 'משחקים': without.length, 'דירוג ביצוע ממוצע': rate(without), 'שערים למשחק': goals(without) } }
          : { 'בלי השני': without.length ? `רק ${without.length} משחקים בלי השני: אין השוואה` : 'לא שיחק אף משחק בלי השני' }),
      };
    };
    pairs.push({
      'זוג': [a, b],
      'כמה בטוח': together.length < PAIR_SOLID ? `התרשמות ראשונית בלבד (${together.length} משחקים יחד)` : `מבוסס יחסית (${together.length} משחקים יחד)`,
      'יחד': teamLine(together),
      ...(sameRole.length ? { 'באותה עמדה': { 'עמדה': roles.join(' / '), ...teamLine(sameRole) } } : {}),
      [a]: side(a, b),
      [b]: side(b, a),
    });
  }
  return pairs.sort((x, y) => y['יחד']['משחקים'] - x['יחד']['משחקים']);
}

/* Losses in context (owner, 2026-12-13): shared by the coach, the assistant coach and the game plan. */
export const LOSSES_CONTEXT = `איבודים בהקשר (כלל של בעל הפרויקט):
- שופטים איבודים לפי רמת היריבה ומי שלט במשחק: מול יריבה חזקה מאיתנו ("חוזק היריבה"), או כשהם החזיקו יותר בכדור ומסרו יותר, מאבדים יותר כדורים, וזה טבעי.
- מסתכלים על האיבודים יחד עם ניצול המצבים והמסירות של השחקן: חלוץ או קשר שמנסה, מוסר קדימה ומנצל את המצבים שלו מקבל יחס סלחני על איבודים, במיוחד מול יריבה חזקה. לא מבקרים אותו על איבודים אלא אם הם באמת חריגים או בחלק ההגנתי שלנו.
- כל שחקן נמדד על מה שהעמדה שלו אמורה לעשות: חלוץ על שערים, בעיטות ויצירה מלפנים, קשר על יצירה, מסירות וזכיות בכדור, מגן על ההגנה. איבודים, החמצות ויציאות מהעמדה נשפטים ביחס לכמה הוא ניסה ויצר: מי שמנסה הרבה מאבד יותר, וזה חלק מהתפקיד. כמות לא הגיונית של איבודים היא כן בעיה, ואומרים את זה.
- הדירוג מהנתונים שלנו כבר מקל על כל זה: מכסת איבודים לפי העומס (דריבלים מוצלחים על שחקן, כדורי עומק, בישולים, בעיטות למסגרת של חלוץ, תיקולים וחטיפות של מגן), הקלה מול יריבה חזקה וכשחסרים לנו שחקנים, רצפה למשחק מכריע (קשר או מגן עם שני שערים ובישולים יחד, חלוץ עם שלושה), חצי יציאה מהעמדה מותרת על כל פעולת יצירה, ובלי עונש על יציאות מהעמדה למי שמתקל וחוטף לפחות כמו ממוצע הקבוצה. חלוץ שכבש או בישל, ועקף שחקנים או מסר טוב, משלם בדירוג רק רבע על איבודים באמצע ובהתקפה עד הממוצע של החברים במשחק ועוד שניים. אל תעניש עליהם פעם שנייה בטקסט, ואל תבקר שחקן עם דירוג גבוה על איבודים שבתוך העומס שלו.
- איבודים של חלוץ, סביר או לא (בעל הפרויקט): אין מספר קבוע של איבודים שהוא "יותר מדי". השיקול העיקרי הוא כמה שלטנו בכדור וכמה איבדו שאר החברים באותו משחק, בעיקר הקשרים ההתקפיים וחלוץ שני לידו אם היה. מול יריבה חזקה או כשחסרים לנו שחקנים הגיוני לאבד יותר. בנתוני המשחק יש לכל חלוץ "האיבודים שלו כחלוץ מול החברים והמשחק" עם הערכה שנלמדת מכל המשחקים השמורים: "בטוב", "סביר" או "גבוה גם בהתחשב במשחק". מבקרים חלוץ על כמות האיבודים רק כשההערכה היא "גבוה גם בהתחשב במשחק", ואז אומרים מול מה זה גבוה (החברים איבדו הרבה פחות באותו משחק) ולא רק את המספר. כשההערכה "בטוב" אפשר לפרגן על שמירה על הכדור. בזיכרון יש "איבודים כחלוץ לאורך זמן": "חוזר אצלו" הוא נושא לעבודה ואומרים את זה כמגמה, "בטוב" לא מקבל הערה על משחק אחד חריג כאילו זו בעיה שלו, ו"קורה לפעמים" נשאר הערה על המשחק הזה בלבד.
- למגן ולשוער אין הקלה כזו: איבוד ליד השער שלנו נשאר הכי מסוכן.`;

/* No obvious conclusions (owner, 2026-12-14: "when a shot ends in a goal we win" is not an insight). Shared by the coach,
   the assistant coach and the game plan; obviousChecks below sends a team identity back when a strength breaks it. */
export const DEEP_INSIGHT = `מסקנה שאומרת משהו (כלל של בעל הפרויקט, אחרי שחוזקה של הקבוצה הייתה "כשהבעיטות נגמרות בשער, אנחנו מנצחים"):
- לא מציגים כתובנה קשר מובן מאליו בין תוצאה לתוצאה: שערים, בעיטות שנכנסות או ניצול מצבים מול ניצחון. ברור שמי שכובש מנצח.
- מסקנה על הקבוצה אומרת מה בדרך המשחק מביא אותנו לשם: איך בנינו את ההתקפה (מסירות, כדורי עומק, בישולים שניים), כמה כדורים איבדנו בדרך, איפה זכינו בכדור, וכמה מצבים זה נתן לנו. הסיומת היא הסוף של השרשרת, לא ההסבר. דוגמה שבעל הפרויקט ניסח: "כשאנחנו בונים את ההתקפה נכון, מגיעים למצבים טובים ונוחים ומתרגמים את הבעיטות לשערים, אנחנו מנצחים".
- המלצה קבוצתית מתאימה לאופי המשחק, ולא אותה עצה לכל משחק: כשהמשחק צפוף וקשה לשלוח כדורי עומק, ממשיכים לבנות את ההתקפה בסבלנות. כשקשה להניע את הכדור, פורצים את ההגנה שלהם בכדורי עומק ובמסירות מהירות באמצע המגרש ובחלק הקדמי.
- אין לנו נתון שמודד כמה המשחק היה צפוף. לכן ההבחנה הזאת היא הנחיה למגרש, ולא קובעים בדיעבד שמשחק מסוים היה צפוף. מה שכן יש: כדורי עומק, מסירות, איבודים לפי חלק במגרש, בעיטות ומה שהיריבה עשתה.
- ביקורת והמלצה עם ערך מוסף (בעל הפרויקט): קודם מזהים את הבעיה ואומרים מה היא עושה לקבוצה ("כמות איבודים גבוהה מסכנת את הקבוצה"), ואז מעודדים את השחקן למצוא פתרון, ולא נותנים לו מתכון טכני. לא עוצרים בנתון: אומרים מה הוא מלמד על השחקן ועל מה לעבוד.
- חלוץ עם כמות גבוהה של איבודים במגרש: זו כנראה בעיה. הכיוון: בחלק הקדמי של המגרש לשחרר כדור במהירות ולעשות תנועה לקשרים, ולא לנסות לבד. חלוץ שמאבד די הרבה וגם לא מצליח למסור כדורי עומק: או שהוא מנסה דברים קשים מדי, או שהוא צריך לעבוד על הטכניקה, להשתחרר וליצור לעצמו זוויות. אומרים את זה כהשערה.
- לפני המלצה לשחקן בודקים באילו משחקים הבעיה מופיעה ("לפי סוג משחק" בזיכרון שלו: שווים בשחקנים או חסרים, יריבה חזקה או חלשה, ניצחונות או הפסדים). המלצה שנשענת רק על ממוצע של תקופה אינה המלצה: אומרים באיזה סוג משחקים זה קורה, והעצה מתאימה לסוג הזה. כשהנתון דומה בכל הסוגים, אומרים שזה חוזר בכל סוגי המשחקים.
- מסקנה על הקבוצה מסבירה למה ומה עושים: כשאנחנו שווים בשחקנים אנחנו מצליחים לנצל יותר את השטחים. במשחקים צפופים יותר עובדים על משחק צפוף ומהיר, ומנסים כדורי עומק בהתקפות מעבר או במשחק מהיר בחלק הקדמי.`;

const OUTCOME_WORDS = /שער|כובשים|כבשנו|ניצול|ניצלנו|נכנס/;
const WIN_WORDS = /מנצחים|ניצחנו|ניצחון/;
const BUILD_WORDS = /בונים|בנינו|בניי|מסיר|מוסרים|עומק|איבוד|מאבדים|זכי|חטיפ|חוטפים|קישור|מניעים|מצבים טובים|מצבים נוחים/;
export function obviousChecks(data) {
  const list = (data && data.identity && data.identity.strengths) || [];
  return list.filter((t) => typeof t === 'string' && WIN_WORDS.test(t) && OUTCOME_WORDS.test(t) && !BUILD_WORDS.test(t))
    .map((t) => `חוזקה של הקבוצה שהיא מובן מאליו ("${t}"): ברור שמי שכובש מנצח. לכתוב מה בבניית המשחק מביא אותנו למצבים ולשערים.`);
}

/* "Who plays well next to whom" in plain words (owner, 2026-12-13: the pair lines were not understood). Shared by the plan, the
   profile and the assistant coach; pairChecks below sends a draft back when a pair line breaks it. */
export const PAIRS_PLAIN = `"מי משחק טוב ליד מי" בשפה פשוטה (כלל של בעל הפרויקט, אחרי שהמשפטים לא היו מובנים):
- כל צמד מוסבר כך שאפשר להגיד את זה לשני השחקנים בחדר ההלבשה: מה עובד כשהם יחד, מה עוד לא ידוע, ומה עושים עם זה. משפט קצר לכל דבר.
- מספר אחד או שניים לכל היותר, במילים: "X ניצחונות ב-Y משחקים יחד". בלי מאזן כמו X-Y-Z, בלי ממוצעים עם נקודה ("X.Y למשחק"), ובלי השוואה של כמה מספרים במשפט אחד.
- בשמות שהמאמן קורא להם (נדב, שלומי), לא "הצמד הזה", "בכללה", "מדגם", "בזהירות", "כבסיס" או "בתפקידים החדשים".
- דוגמה: "כשנדב ונתנאל משחקים יחד בקישור אנחנו כמעט תמיד מנצחים: X ניצחונות ב-Y משחקים. נשאיר אותם יחד באמצע." דוגמה לצמד שלא נבדק: "שלומי ונתנאל ניצחו הרבה יחד כששניהם היו בקישור. עכשיו שלומי בהתקפה, ועוד לא ראינו אותם ככה. ננסה ונראה."`;

const PAIR_JARGON = ['הצמד הזה', 'בכללה', 'מדגם', 'בזהירות', 'כבסיס', 'בתפקידים החדשים'];

/** Pair lines (plan partnerships, profile identity.pairs) that break PAIRS_PLAIN, as rewrite reasons. */
export function pairChecks(data) {
  const lines = [
    ...((data && data.partnerships) || []).flatMap((x) => [x.seen, x.use]),
    ...((data && data.identity && data.identity.pairs) || []),
  ].filter((t) => typeof t === 'string');
  const bad = [];
  lines.forEach((t) => {
    if (/\d+\s*-\s*\d+\s*-\s*\d+/.test(t)) bad.push(`ב"מי משחק טוב ליד מי" כתבת מאזן כמו X-Y-Z ("${t.slice(0, 60)}"). כתוב במילים: "X ניצחונות ב-Y משחקים יחד"`);
    if (/\d+\.\d/.test(t)) bad.push(`ב"מי משחק טוב ליד מי" כתבת ממוצע עם נקודה ("${t.slice(0, 60)}"). כתוב משפט פשוט בלי ממוצעים`);
    if ((t.match(/\d+/g) || []).length > 2) bad.push(`ב"מי משחק טוב ליד מי" יש יותר מדי מספרים במשפט ("${t.slice(0, 60)}"). מספר אחד או שניים לכל היותר`);
    PAIR_JARGON.filter((w) => t.includes(w)).forEach((w) => bad.push(`ב"מי משחק טוב ליד מי" כתבת "${w}". כתוב בשמות ובמילים פשוטות שאפשר להגיד לשחקן`));
  });
  return [...new Set(bad)];
}

/** The rules both the profile and the plan follow when they compare players or connect them. */
export const FAIR_COMPARE = `השוואה הוגנת בין שחקנים ושיתופי פעולה (כלל של בעל הפרויקט):
- משווים שחקנים רק בתוך אותה עמדה, ורק לפי "השוואה בתוך העמדה": הדירוג והנתונים המשוקללים לפי מספר המשחקים. שחקן עם מעט משחקים נמשך לממוצע העמדה, כי ממוצע של 3 או 9 משחקים הוא רעש יותר ממוצע של 28. הגולמי מופיע לידו כדי לראות את הפער.
- כשבוחרים בין שני שחקנים לאותו תפקיד (למשל מי מסיים את ההתקפות), אומרים במפורש כמה משחקים יש לכל אחד בעמדה הזו, מה המשוקלל אומר, ואם ההכרעה בטוחה או רק התרשמות. שחקן עם מעט משחקים ומספרים טובים הוא מועמד שצריך לבדוק, לא מישהו שנפסל: אומרים מה צריך לראות ממנו כדי שההחלטה תשתנה.
- "שיתופי פעולה": לכל זוג, איך הקבוצה ושני השחקנים הלכו כשהם יחד, באותה עמדה (למשל שני חלוצים), ובלי השני. מחברים את זה למסקנות: מי משחק טוב יותר ליד מי, איזה צמד חלוצים או קישור עובד, ומי נחלש בלי מי. משתמשים בזה כשבונים את ההרכב ואת דרך בניית ההתקפה.
- זה כלי לחשוב, לא טקסט לקורא: בטקסט לא כותבים "משוקלל", "גולמי", "התרשמות ראשונית" או מספרים של ההשוואה. כותבים במילים פשוטות, למשל "לשלומי יש הרבה יותר משחקים בהתקפה, ושם הוא כובש יותר", ומספר אחד לכל היותר כשהוא באמת מבהיר.
- ב-EA אין נתון על מי מסר למי. לכן אסור לכתוב שאחד בישל לשני או "החיבור ביניהם" כעובדה. כותבים רק מה קרה כשהם שיחקו יחד, וזוג עם פחות מ-8 משחקים יחד הוא התרשמות ראשונית, ונאמר כך.
${PAIRS_PLAIN}`;
