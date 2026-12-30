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
import { lossContext } from './loss-context.mjs';
import { RATING_LINES } from './rating-lines.mjs';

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

/* Pairs in depth (owner, 2026-12-16: "ההמלצות לא עקביות ולא שואבות את כל הנתונים האמיתיים"; Noam and Shlomi had played
   as two forwards and the plan said we had not seen it). The old block mixed every "same position" into one line (two
   forwards and two midfielders together) and compared "without the other" across positions. Now every pair is split by
   the positions both played in each match (a role combination, "Noam forward, Shlomi midfielder"), and each combination is
   judged against what the team usually gets from matches as hard as those: a match against a stronger opponent
   (EA skill rating gap over HARD_GAP) or with two players fewer is hard, and the team's own win share in hard and in normal
   matches is the expectation. The verdict is computed here, so the coach and the assistant read one answer. */
const HARD_GAP = 75; /* same line as "מול יריבה חזקה מאיתנו" in the coach memory */
const PAIR_EDGE = 0.15; /* wins per match above or below the expectation before a combination is called better or weaker */
const PAIR_FIRST = 5; /* matches in a combination before it gets a verdict at all */
const hardMatch = (m) => (m.opponent?.strength?.gap ?? 0) > HARD_GAP || (m.oppPlayers?.length || 0) - (m.ourPlayers?.length || 0) >= 2;

export function partnerships(HB, matches, minGames = 3, call = (n) => n, pro = (n) => n) {
  const LINES = HB.RATING_LINES;
  const losses = lossContext(HB, matches).byMatch;
  const score = (p, m) => HB.performanceIndex(p, m, { version: HB.CURRENT_RATING_VERSION }).score;
  const names = [...new Set(matches.flatMap((m) => m.ourPlayers.filter((p) => p.secondsPlayed > 0).map((p) => p.name)))]
    .filter((n) => matches.filter((m) => lineOf(m, n)).length >= minGames);
  /* What the team usually gets: win share in hard and in normal matches, over every stored match. */
  const share = (ms) => (ms.length ? ms.filter((m) => m.result === 'W').length / ms.length : 0);
  const base = { hard: share(matches.filter(hardMatch)), normal: share(matches.filter((m) => !hardMatch(m))) };
  const verdictOf = (ms) => {
    const wins = ms.filter((m) => m.result === 'W').length;
    const expected = ms.reduce((n, m) => n + (hardMatch(m) ? base.hard : base.normal), 0);
    const edge = ms.length ? (wins - expected) / ms.length : 0;
    const verdict = ms.length < PAIR_FIRST ? 'ניסיון'
      : edge >= PAIR_EDGE ? 'עובד'
      : edge <= -PAIR_EDGE ? 'חלש'
      : 'כמו הרגיל אצלנו';
    return { wins, expected: round1(expected), verdict };
  };
  const teamLine = (ms) => {
    const v = verdictOf(ms);
    return {
      'משחקים': ms.length,
      'ניצחונות': v.wins,
      'תיקו': ms.filter((m) => m.result === 'D').length,
      'הפסדים': ms.filter((m) => m.result === 'L').length,
      'שערים בעד למשחק': round1(avg(ms.map((m) => m.gf)) ?? 0),
      'שערים נגד למשחק': round1(avg(ms.map((m) => m.ga)) ?? 0),
      'משחקים קשים': ms.filter(hardMatch).length,
      'ניצחונות צפויים': v.expected,
      'הערכה': v.verdict,
      ...(ms.length >= PAIR_FIRST && ms.length < PAIR_SOLID ? { 'כמה בטוח': 'התרשמות ראשונית' } : {}),
    };
  };
  const per90 = (lines, f) => { const sec = lines.reduce((n, p) => n + (p.secondsPlayed || 0), 0) || 1; return round1((lines.reduce((n, p) => n + f(p), 0) / sec) * 5400); };
  /* One player inside a combination, against his own matches in the same position without the partner. */
  const sideIn = (me, other, ms, role) => {
    const lines = ms.map((m) => lineOf(m, me));
    const apart = matches.filter((m) => { const l = lineOf(m, me); return l && !lineOf(m, other) && HB.roleOf(l) === role; });
    const aLines = apart.map((m) => lineOf(m, me));
    /* The same lenses as the rating (version 10) and the coach rules: the rating shown on the site, the part only our data
       sees with its usual reasons, strong and weak matches on the current rating lines, and a forward's losses judged
       against his mates and the match (loss-context), never a raw count. */
    const block = (ls, list) => {
      const idx = list.map((m, i) => HB.performanceIndex(ls[i], m, { version: HB.CURRENT_RATING_VERSION }));
      const ratings = idx.map((r) => HB.toRating(r.score));
      /* A reason pushes the layer the same way as its sign, so ups and downs are counted apart. */
      const reasons = { up: {}, down: {} };
      idx.forEach((r) => (r.reasons || []).forEach((x) => { const k = String(x.text || '').split(':')[0]; const side = (r.ours || 0) >= 0 ? reasons.up : reasons.down; if (k) side[k] = (side[k] || 0) + 1; }));
      const top2 = (o) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k, n]) => `${k} (${n} משחקים)`);
      const lv = list.map((m, i) => losses?.[m.id]?.[ls[i].name]?.['הערכה (נלמדת מכל משחקי החלוצים השמורים עד המשחק הזה)']).filter((v) => ['בטוב', 'סביר', 'גבוה גם בהתחשב במשחק'].includes(v));
      return {
      'דירוג ביצוע ממוצע': HB.toRating(avg(list.map((m, i) => score(ls[i], m)))),
      'משחקים חזקים וחלשים': `${ratings.filter((r) => r >= LINES.high).length} חזקים, ${ratings.filter((r) => r < LINES.low).length} חלשים`,
      'רק אנחנו רואים, ממוצע': round1(avg(idx.map((r) => r.ours ?? 0)) ?? 0),
      'רק אנחנו רואים: העלה': top2(reasons.up),
      'רק אנחנו רואים: הוריד': top2(reasons.down),
      ...(lv.length ? { 'איבודים כחלוץ בהקשר': `${lv.filter((v) => v === 'בטוב').length} בטוב, ${lv.filter((v) => v === 'סביר').length} סביר, ${lv.filter((v) => v === 'גבוה גם בהתחשב במשחק').length} גבוה גם בהתחשב במשחק` } : {}),
      'שערים ובישולים ל-90 דקות': per90(ls, (p) => (p.goals || 0) + (p.assists || 0)),
      'כדורי עומק ל-90 דקות': per90(ls, (p) => p.throughBalls || 0),
      'איבודים ל-90 דקות': per90(ls, (p) => p.possessionLost || 0),
      'איבודים ליד השער שלנו ל-90 דקות': per90(ls, (p) => p.lostDef || 0),
    }; };
    return {
      'כשהם יחד בשילוב הזה': block(lines, ms),
      [`באותה עמדה (${ROLE_HE[role]}) בלי ${call(other)}`]: apart.length >= MIN_PAIR
        ? { 'משחקים': apart.length, ...block(aLines, apart), 'ניצחונות': apart.filter((m) => m.result === 'W').length }
        : (apart.length ? `רק ${apart.length} משחקים: אין השוואה` : 'לא שיחק בעמדה הזו בלי השני'),
    };
  };
  const pairs = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const [a, b] = [names[i], names[j]];
    const together = matches.filter((m) => lineOf(m, a) && lineOf(m, b)).sort((x, y) => x.timestamp - y.timestamp);
    if (together.length < MIN_PAIR) continue;
    const byCombo = {};
    for (const m of together) {
      const ra = HB.roleOf(lineOf(m, a)), rb = HB.roleOf(lineOf(m, b));
      (byCombo[`${ra}|${rb}`] ||= { ra, rb, ms: [] }).ms.push(m);
    }
    const combos = Object.values(byCombo).sort((x, y) => y.ms.length - x.ms.length).map(({ ra, rb, ms }) => ({
      'שילוב': `${call(a)} ${ROLE_HE[ra]}, ${call(b)} ${ROLE_HE[rb]}`,
      ...(ra === rb ? { 'שניהם באותה עמדה': ROLE_HE[ra] } : {}),
      ...teamLine(ms),
      ...(ms.length >= PAIR_FIRST ? { [call(a)]: sideIn(a, b, ms, ra), [call(b)]: sideIn(b, a, ms, rb) } : {}),
    }));
    const last = together.slice(-10);
    pairs.push({
      'זוג': [a, b],
      'שמות לפנייה': [call(a), call(b)],
      'שמות במשחק': [pro(a), pro(b)],
      'יחד, בכל השילובים': teamLine(together),
      'לפי שילוב העמדות (מהנפוץ לנדיר)': combos,
      [`${last.length} המשחקים האחרונים יחד`]: `${last.filter((m) => m.result === 'W').length} ניצחונות, ${last.filter((m) => m.result === 'D').length} תיקו, ${last.filter((m) => m.result === 'L').length} הפסדים`,
    });
  }
  return pairs.sort((x, y) => y['יחד, בכל השילובים']['משחקים'] - x['יחד, בכל השילובים']['משחקים']);
}

/** The lineups that came back: which regulars played where, and how those matches went against the same expectation. */
export const TOGETHER_ALL = 'כל המשחקים שלהם יחד בעמדות האלה, גם כשעוד קבועים שיחקו';
export const SHAPES_KEY = 'הרכבים שחזרו (מי מהקבועים שיחק איפה, מ-3 משחקים)';
export function lineupShapes(HB, matches, call = (n) => n, minGames = 3) {
  const regular = new Set([...new Set(matches.flatMap((m) => m.ourPlayers.map((p) => p.name)))]
    .filter((n) => matches.filter((m) => lineOf(m, n)).length >= 5));
  const share = (ms) => (ms.length ? ms.filter((m) => m.result === 'W').length / ms.length : 0);
  const base = { hard: share(matches.filter(hardMatch)), normal: share(matches.filter((m) => !hardMatch(m))) };
  const shapes = {}, who = {};
  for (const m of matches) {
    const own = m.ourPlayers.filter((p) => p.secondsPlayed > 0 && regular.has(p.name));
    const parts = own.map((p) => `${call(p.name)} ${ROLE_HE[HB.roleOf(p)]}`).sort();
    if (parts.length < 2) continue;
    const key = parts.join(', ');
    who[key] ||= own.map((p) => [p.name, HB.roleOf(p)]);
    (shapes[key] ||= []).push(m);
  }
  /* The same players in the same positions, whoever else played: the exact lineup alone read like their whole record together. */
  const alsoWithOthers = (key) => {
    const all = matches.filter((m) => who[key].every(([n, r]) => { const l = lineOf(m, n); return l && l.secondsPlayed > 0 && HB.roleOf(l) === r; }));
    return { 'משחקים': all.length, 'ניצחונות': all.filter((m) => m.result === 'W').length };
  };
  return Object.entries(shapes).filter(([, ms]) => ms.length >= minGames).sort((x, y) => y[1].length - x[1].length).map(([k, ms]) => {
    const wins = ms.filter((m) => m.result === 'W').length;
    const expected = ms.reduce((n, m) => n + (hardMatch(m) ? base.hard : base.normal), 0);
    const edge = (wins - expected) / ms.length;
    return {
      'הרכב (רק השחקנים הקבועים)': k,
      'שמות בנתונים': who[k].map(([n]) => n),
      [TOGETHER_ALL]: alsoWithOthers(k),
      'שים לב': 'המספרים מכאן והלאה הם רק מהמשחקים שבהם שיחקו בדיוק השחקנים האלה מהקבועים',
      'משחקים': ms.length, 'ניצחונות': wins, 'הפסדים': ms.filter((m) => m.result === 'L').length,
      'משחקים קשים': ms.filter(hardMatch).length, 'ניצחונות צפויים': round1(expected),
      'הערכה': ms.length < PAIR_FIRST ? 'ניסיון' : edge >= PAIR_EDGE ? 'עובד' : edge <= -PAIR_EDGE ? 'חלש' : 'כמו הרגיל',
    };
  });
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

/* How a pair is judged (owner, 2026-12-16, after the plan said Noam and Shlomi had not been seen as two forwards while they had
   played six matches like that). Shared by the plan, the profile and the assistant coach; pairChecks holds the numbers to it. */
export const PAIRS_JUDGE = `מי משחק טוב ליד מי, איך שופטים (כלל של בעל הפרויקט, אחרי שהמלצות על צמדים לא התאימו לנתונים):
- כל צמד נשפט לפי שילוב העמדות ששניהם שיחקו בו ("לפי שילוב העמדות"), ולא לפי כל המשחקים יחד. "נועם חלוץ ושלומי קשר" ו"נועם ושלומי שני חלוצים" הם שני דברים שונים, ולכל אחד ההערכה שלו. כל משפט על צמד אומר על איזה שילוב הוא מדבר, בשמות ובעמדות. לא כותבים "באותה עמדה" בלי לומר איזו.
- ההערכה ("עובד", "כמו הרגיל אצלנו", "חלש", "ניסיון") חושבה בקוד: מספר הניצחונות מול מה שאנחנו מקבלים בדרך כלל ממשחקים קשים ורגילים כמו אלה (יריבה חזקה או חסרים שניים). הולכים לפי ההערכה ולא לפי תחושה מהמאזן. לא קוראים לצמד "עובד" כשההערכה "כמו הרגיל", ולא לצמד "חלש" כשרוב המשחקים שלו היו קשים וההערכה "כמו הרגיל".
- מה כל שדה אומר: "משחקים קשים" הם מול יריבה חזקה מאיתנו או כשחסרו לנו שניים ומעלה. "ניצחונות צפויים" הם כמה ניצחונות אנחנו מקבלים בדרך כלל ממשחקים קשים ורגילים כאלה. "משחקים חזקים וחלשים" נספרים לפי קווי הדירוג של היום (משחק חזק מ-${RATING_LINES.high}, חלש מתחת ל-${RATING_LINES.low}). "רק אנחנו רואים" הוא החלק בדירוג שבא מהנתונים שרק אנחנו סופרים (איבודים, חטיפות, כדורי עומק, מסירות לא נכונות, חוזק היריבה), עם הסיבות שחזרו כשהוא העלה וכשהוא הוריד: בסיס לאבחנה, לא כותבים אותו כמספר. "איבודים כחלוץ בהקשר" סופר את ההערכה של כל משחק (בטוב, סביר, גבוה גם בהתחשב במשחק), מול החברים ואופי המשחק, כמו בכלל האיבודים של חלוץ.
- שלושה שחקנים יחד: ב"הרכבים שחזרו" יש שני מאזנים. כשכותבים כמה ניצחו "יחד", כותבים את "כל המשחקים שלהם יחד בעמדות האלה". המאזן של ההרכב המדויק נכתב רק עם המילים "כשרק שלושתם שיחקו".
- "עוד לא ראינו" או "לא שיחקו ככה" רק כשבשילוב הזה יש פחות מחמישה משחקים (הערכה "ניסיון"). כשיש חמישה ומעלה, אומרים מה ראינו.
- שילוב עם הערכה "חלש" מחמישה משחקים ומעלה לא מומלץ בלי סיבה מהנתונים, ואומרים מה צריך לראות כדי לנסות אותו שוב. שילוב "עובד" הוא בסיס להרכב, אלא אם יש סיבה מהנתונים שלא.
- מה קורה לכל אחד: "כשהם יחד בשילוב הזה" מול "באותה עמדה בלי השני" (דירוג, שערים ובישולים, כדורי עומק ואיבודים ל-90 דקות). משווים רק בתוך אותה עמדה. שחקן שכובש פחות כשהוא חלוץ ליד חלוץ אחר זה נתון על השילוב, לא ירידה שלו.
- עקביות עם התוכנית: הצמדים שהתוכנית נשענת עליהם הם השילובים שהיא באמת ממליצה עליהם. אם התוכנית שמה שחקן בקישור, משפט הצמד לא ממליץ עליו כחלוץ, ולהפך. כשבוחרים צמד חלוצים או קישור, מסתכלים על כל השילובים של המועמדים ועל "הרכבים שחזרו", ובוחרים את מה שעובד, או מסבירים למה לא.
- המספרים בטקסט הם המספרים של אותו שילוב (ניצחונות ומשחקים), ולא של כל המשחקים יחד. "10 המשחקים האחרונים יחד" אומר אם זה עדיין נכון היום.`;

/* "Who plays well next to whom" in plain words (owner, 2026-12-13: the pair lines were not understood). Shared by the plan, the
   profile and the assistant coach; pairChecks below sends a draft back when a pair line breaks it. */
export const PAIRS_PLAIN = `"מי משחק טוב ליד מי" בשפה פשוטה (כלל של בעל הפרויקט, אחרי שהמשפטים לא היו מובנים):
- כל צמד מוסבר כך שאפשר להגיד את זה לשני השחקנים בחדר ההלבשה: מה עובד כשהם יחד, מה עוד לא ידוע, ומה עושים עם זה. משפט קצר לכל דבר.
- מספר אחד או שניים לכל היותר, במילים: "X ניצחונות ב-Y משחקים יחד". בלי מאזן כמו X-Y-Z, בלי ממוצעים עם נקודה ("X.Y למשחק"), ובלי השוואה של כמה מספרים במשפט אחד.
- בשמות שהמאמן קורא להם (נדב, שלומי), לא "הצמד הזה", "בכללה", "מדגם", "בזהירות", "כבסיס" או "בתפקידים החדשים".
- דוגמה: "כשנדב ונתנאל משחקים יחד בקישור אנחנו כמעט תמיד מנצחים: X ניצחונות ב-Y משחקים. נשאיר אותם יחד באמצע." דוגמה לצמד שלא נבדק: "שלומי ונתנאל ניצחו הרבה יחד כששניהם היו בקישור. עכשיו שלומי בהתקפה, ועוד לא ראינו אותם ככה. ננסה ונראה."`;

const PAIR_JARGON = ['הצמד הזה', 'בכללה', 'מדגם', 'בזהירות', 'כבסיס', 'בתפקידים החדשים'];

/** Pair lines (plan partnerships, profile identity.pairs) that break PAIRS_PLAIN or PAIRS_JUDGE, as rewrite reasons.
    With the payload, the numbers in a line are held to the pair's own combinations. */
/** Three players: their numbers are every match they shared in those positions, or the exact lineup when the line says only they played. */
function trioChecks(players, lines, pairs, shapes, claims) {
  const idOf = (n) => { for (const p of pairs) for (const i of [0, 1]) if ([p['זוג'][i], p['שמות לפנייה']?.[i], p['שמות במשחק']?.[i]].includes(n)) return p['זוג'][i]; return n; };
  const ids = players.map(idOf);
  const rows = shapes.filter((r) => (r['שמות בנתונים'] || []).length === ids.length && ids.every((n) => r['שמות בנתונים'].includes(n)));
  const as = (r) => `${r['ניצחונות']}/${r['משחקים']}`;
  const whole = new Set(rows.map((r) => as(r[TOGETHER_ALL]))), exact = new Set(rows.map(as));
  const bad = [];
  lines.forEach((t) => claims(t).forEach((c) => {
    if (whole.has(c) || (exact.has(c) && /רק (?:שלושת|השלושה|הם)/.test(t))) return;
    const right = rows.map((r) => `${r['הרכב (רק השחקנים הקבועים)']}: ${r[TOGETHER_ALL]['ניצחונות']} ניצחונות ב-${r[TOGETHER_ALL]['משחקים']} משחקים`).join('; ');
    bad.push(`ב"מי משחק טוב ליד מי" על ${players.join(', ')} כתבת ${c.replace('/', ' מתוך ')}, וזה לא המאזן של כל המשחקים שלהם יחד. ${right ? `כתוב את המספר המלא (${right})` : 'אין לשלישייה הזאת מאזן בנתונים, כתוב על צמד מהנתונים'}`);
  }));
  return bad;
}

export function pairChecks(data, body) {
  const planPairs = ((data && data.partnerships) || []).map((x) => ({ players: x.players || [], lines: [x.seen, x.use].filter((t) => typeof t === 'string') }));
  const lines = [
    ...planPairs.flatMap((x) => x.lines),
    ...((data && data.identity && data.identity.pairs) || []),
  ].filter((t) => typeof t === 'string');
  const bad = [];
  lines.forEach((t) => {
    if (/\d+\s*-\s*\d+\s*-\s*\d+/.test(t)) bad.push(`ב"מי משחק טוב ליד מי" כתבת מאזן כמו X-Y-Z ("${t.slice(0, 60)}"). כתוב במילים: "X ניצחונות ב-Y משחקים יחד"`);
    if (/\d+\.\d/.test(t)) bad.push(`ב"מי משחק טוב ליד מי" כתבת ממוצע עם נקודה ("${t.slice(0, 60)}"). כתוב משפט פשוט בלי ממוצעים`);
    if ((t.match(/\d+/g) || []).length > 2) bad.push(`ב"מי משחק טוב ליד מי" יש יותר מדי מספרים במשפט ("${t.slice(0, 60)}"). מספר אחד או שניים לכל היותר`);
    PAIR_JARGON.filter((w) => t.includes(w)).forEach((w) => bad.push(`ב"מי משחק טוב ליד מי" כתבת "${w}". כתוב בשמות ובמילים פשוטות שאפשר להגיד לשחקן`));
    if (/באותה עמדה/.test(t)) bad.push(`ב"מי משחק טוב ליד מי" כתבת "באותה עמדה" ("${t.slice(0, 60)}"). אמור באיזו עמדה כל אחד, למשל "כששניכם חלוצים"`);
  });
  const all = body && body['שיתופי פעולה (זוגות ששיחקו יחד)'];
  if (Array.isArray(all)) {
    const combosOf = (pair) => [pair['יחד, בכל השילובים'], ...(pair['לפי שילוב העמדות (מהנפוץ לנדיר)'] || [])];
    const counts = (c) => [c['ניצחונות'], c['הפסדים'], c['ניצחונות'] + c['תיקו']].map((n) => `${n}/${c['משחקים']}`);
    const known = (pairs) => new Set(pairs.flatMap((p) => combosOf(p).flatMap(counts)));
    const anyKnown = known(all);
    const claims = (t) => [...t.matchAll(/(\d+)\s*(?:ניצחונות|ניצחון|הפסדים|הפסד|משחקים)?\s*(?:ב-?|מתוך)\s*(\d+)/g)].map((m) => `${m[1]}/${m[2]}`);
    const findPair = (players) => all.find((p) => players.length >= 2 && players.every((n) => [...p['זוג'], ...(p['שמות לפנייה'] || []), ...(p['שמות במשחק'] || [])].includes(n)));
    planPairs.forEach(({ players, lines: ls }) => {
      if (players.length >= 3) { trioChecks(players, ls, all, body[SHAPES_KEY] || [], claims).forEach((b) => bad.push(b)); return; }
      const pair = findPair(players);
      if (!pair) { if (players.length === 2) bad.push(`ב"מי משחק טוב ליד מי" יש צמד שלא מופיע ב"שיתופי פעולה" (${players.join(' ו')}). בחר צמד מהנתונים`); return; }
      const mine = known([pair]);
      ls.forEach((t) => claims(t).filter((c) => !mine.has(c)).forEach((c) => bad.push(`ב"מי משחק טוב ליד מי" על ${pair['שמות לפנייה'].join(' ו')} כתבת ${c.replace('/', ' מתוך ')}, וזה לא המספר של אף שילוב שלהם. כתוב את הניצחונות והמשחקים של השילוב שאתה מדבר עליו`)));
      const notSeen = ls.some((t) => /(?:עוד )?לא ראינו|לא שיחקו (?:ככה|כך)|לא ניסינו/.test(t));
      const tried = (pair['לפי שילוב העמדות (מהנפוץ לנדיר)'] || []).filter((c) => c['משחקים'] >= PAIR_FIRST).map((c) => `${c['שילוב']} (${c['משחקים']} משחקים)`);
      if (notSeen && tried.length) bad.push(`ב"מי משחק טוב ליד מי" כתבת שעוד לא ראינו את ${pair['שמות לפנייה'].join(' ו')}, אבל יש להם שילובים עם חמישה משחקים ומעלה: ${tried.join('; ')}. אמור מה ראינו בשילוב שאתה מדבר עליו`);
    });
    (data && data.identity && data.identity.pairs || []).filter((t) => typeof t === 'string').forEach((t) => claims(t).filter((c) => !anyKnown.has(c)).forEach((c) => bad.push(`ב"מי משחק טוב ליד מי" כתבת ${c.replace('/', ' מתוך ')}, וזה לא המספר של אף שילוב של צמד בנתונים`)));
  }
  return [...new Set(bad)];
}

/** The rules both the profile and the plan follow when they compare players or connect them. */
export const FAIR_COMPARE = `השוואה הוגנת בין שחקנים ושיתופי פעולה (כלל של בעל הפרויקט):
- משווים שחקנים רק בתוך אותה עמדה, ורק לפי "השוואה בתוך העמדה": הדירוג והנתונים המשוקללים לפי מספר המשחקים. שחקן עם מעט משחקים נמשך לממוצע העמדה, כי ממוצע של 3 או 9 משחקים הוא רעש יותר ממוצע של 28. הגולמי מופיע לידו כדי לראות את הפער.
- כשבוחרים בין שני שחקנים לאותו תפקיד (למשל מי מסיים את ההתקפות), אומרים במפורש כמה משחקים יש לכל אחד בעמדה הזו, מה המשוקלל אומר, ואם ההכרעה בטוחה או רק התרשמות. שחקן עם מעט משחקים ומספרים טובים הוא מועמד שצריך לבדוק, לא מישהו שנפסל: אומרים מה צריך לראות ממנו כדי שההחלטה תשתנה.
- "שיתופי פעולה": ראה "מי משחק טוב ליד מי, איך שופטים" למטה. משתמשים בזה כשבונים את ההרכב ואת דרך בניית ההתקפה.
- זה כלי לחשוב, לא טקסט לקורא: בטקסט לא כותבים "משוקלל", "גולמי", "התרשמות ראשונית" או מספרים של ההשוואה. כותבים במילים פשוטות, למשל "לשלומי יש הרבה יותר משחקים בהתקפה, ושם הוא כובש יותר", ומספר אחד לכל היותר כשהוא באמת מבהיר.
- ב-EA אין נתון על מי מסר למי. לכן אסור לכתוב שאחד בישל לשני או "החיבור ביניהם" כעובדה. כותבים רק מה קרה כשהם שיחקו יחד.
${PAIRS_JUDGE}
${PAIRS_PLAIN}`;
