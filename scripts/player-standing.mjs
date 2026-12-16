/*
 * A player's standing in the squad (owner, 2026-12-14): who leads, who contributes steadily and who is still building.
 * The coach was handed trends and outliers but never who the player IS in this team, so a leader could be told he is
 * "not stable" after one weak match. Code only, from the saved league and playoff matches, all on the current rating
 * version. "before" limits it to matches older than a timestamp, like the coach's memory.
 * Needs no packages.
 */
import { RATING_LINES } from './rating-lines.mjs';

export const STANDING_KEY = 'מעמד השחקן';
export const HIGH_GAME = RATING_LINES.high; /* a match at this rating or above is a strong match (the praise rule's line) */
export const LOW_GAME = RATING_LINES.low; /* a match under this rating is a weak one */
const MIN_GAMES = 5; /* fewer saved matches than this and no standing is set */
const LEADER_GAMES = 10; /* a leader is known over at least this many matches */
const LEADER_AVG = RATING_LINES.leaderAvg;
const LEADER_HIGH_SHARE = 0.55;
const UPDOWN_LEADER_AVG = RATING_LINES.upDownLeaderAvg;
const UPDOWN_LEADER_HIGH_SHARE = 0.5;
const STEADY_AVG = RATING_LINES.steadyAvg;
const STEADY_LOW_SHARE = 0.35; /* this share of weak matches or more is not "steady" */
const UPDOWN_HIGH_SHARE = 0.4; /* below the steady line, but this share of strong matches: big games and weak ones */
const ROLE_HE = { forward: 'חלוץ', midfielder: 'קשר', defender: 'מגן', goalkeeper: 'שוער' };

export const TIER = { leader: 'מוביל', leaderUpDown: 'מוביל עם עליות וירידות', steady: 'תורם קבוע', upDown: 'תורם עם עליות וירידות', building: 'בבנייה', few: 'מעט משחקים' };
/** A leader of either kind: the tone rules and the code checks treat both as leaders. */
export const isLeader = (tier) => tier === TIER.leader || tier === TIER.leaderUpDown;

const HOW = {
  [TIER.leader]: 'שחקן מוביל של הקבוצה. מדברים אליו כמו אל מוביל: ההישגים שלו נאמרים קודם ולא נלקחים ממנו. משחק חלש אחד הוא "משחק חלש שלך", לא מגמה. לא כותבים עליו "לא יציב".',
  [TIER.leaderUpDown]: 'שחקן מוביל ברמה גבוהה, עם משחקים חלשים מדי פעם. אומרים "רמה גבוהה עם עליות וירידות", לא "לא יציב", ולא לוקחים ממנו את ההישגים.',
  [TIER.steady]: 'תורם לקבוצה באופן קבוע. מפרגנים על מה שהוא נותן, ונקודה אחת ברורה לשיפור כשיש.',
  [TIER.upDown]: 'יש לו משחקים גדולים וגם משחקים חלשים. מפרגנים על המשחקים הגדולים ועל מה שהוא נותן, ונותנים נקודה אחת ברורה שתהפוך אותם לדבר קבוע.',
  [TIER.building]: 'צריך להשתפר בנקודות מסוימות. אומרים במה בדיוק, עם משימה אחת ברורה, ומפרגנים על כל התקדמות.',
  [TIER.few]: 'עוד מכירים אותו. לא קובעים מעמד ולא מגמה.',
};

const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

export function tierOf({ games, rating, highShare, lowShare }) {
  if (games < MIN_GAMES) return TIER.few;
  if (games >= LEADER_GAMES && rating >= LEADER_AVG && highShare >= LEADER_HIGH_SHARE) return TIER.leader;
  if (games >= LEADER_GAMES && rating >= UPDOWN_LEADER_AVG && highShare >= UPDOWN_LEADER_HIGH_SHARE) return TIER.leaderUpDown;
  if (rating >= STEADY_AVG && lowShare < STEADY_LOW_SHARE) return TIER.steady;
  if (highShare >= UPDOWN_HIGH_SHARE) return TIER.upDown;
  return TIER.building;
}

/** @returns {Record<string, object>} gamertag -> his standing, in the words the coach reads */
export function playerStanding(HB, matches, before = Infinity) {
  const score = (p, m) => HB.performanceIndex(p, m, { version: HB.CURRENT_RATING_VERSION }).score;
  const byName = {};
  for (const m of matches) {
    if (!(m.timestamp < before)) continue;
    for (const p of m.ourPlayers) {
      if (!((p.secondsPlayed || 0) > 0)) continue;
      (byName[p.name] ||= []).push({ s: score(p, m), role: HB.roleOf(p), goals: p.goals || 0, assists: p.assists || 0 });
    }
  }
  const rows = Object.entries(byName).map(([name, lines]) => {
    const ratings = lines.map((l) => HB.toRating(l.s));
    const games = lines.length;
    const high = ratings.filter((r) => r >= HIGH_GAME).length;
    const low = ratings.filter((r) => r < LOW_GAME).length;
    const roles = lines.reduce((o, l) => ({ ...o, [l.role]: [...(o[l.role] || []), l.s] }), {});
    const mainRole = Object.entries(roles).sort((a, b) => b[1].length - a[1].length)[0][0];
    const rating = HB.toRating(avg(lines.map((l) => l.s)));
    return { name, games, rating, high, low, roles, mainRole, goals: lines.reduce((n, l) => n + l.goals, 0), assists: lines.reduce((n, l) => n + l.assists, 0),
      tier: tierOf({ games, rating, highShare: high / games, lowShare: low / games }) };
  });
  const place = (list, name) => `${list.findIndex((r) => r.name === name) + 1} מתוך ${list.length}`;
  const ranked = rows.filter((r) => r.games >= MIN_GAMES).sort((a, b) => b.rating - a.rating || b.games - a.games);
  const inRole = (role) => rows.filter((r) => (r.roles[role] || []).length >= MIN_GAMES)
    .map((r) => ({ name: r.name, rating: HB.toRating(avg(r.roles[role])) })).sort((a, b) => b.rating - a.rating);
  return Object.fromEntries(rows.map((r) => {
    const peers = inRole(r.mainRole);
    return [r.name, {
      'מעמד': r.tier,
      'איך מדברים איתו': HOW[r.tier],
      'משחקים': r.games,
      'דירוג ביצוע ממוצע': r.rating,
      ...(r.games >= MIN_GAMES ? {
        'מקום בקבוצה בדירוג הממוצע': place(ranked, r.name),
        ...(peers.some((x) => x.name === r.name) && peers.length > 1 ? { [`מקום בעמדה שלו (${ROLE_HE[r.mainRole] || r.mainRole})`]: place(peers, r.name) } : {}),
      } : {}),
      [`משחקים בדירוג ${HIGH_GAME} ומעלה`]: r.high,
      [`משחקים בדירוג מתחת ל-${LOW_GAME}`]: r.low,
      'שערים': r.goals,
      'בישולים': r.assists,
    }];
  }));
}

/* How the standing shapes the text (owner, 2026-12-14: the coach was too harsh and took achievements back). Shared by the coach,
   the assistant coach and the game plan; toneChecks (assistant-coach.mjs) sends a draft back when it breaks these. */
export const TONE = `מעמד השחקן וטון (כלל של בעל הפרויקט): לכל שחקן יש בנתונים "${STANDING_KEY}", שחושב בקוד מכל המשחקים שקדמו: המעמד שלו (${Object.values(TIER).join(', ')}), המקום שלו בקבוצה ובעמדה, כמה מהמשחקים שלו היו בדירוג ${HIGH_GAME} ומעלה וכמה מתחת ל-${LOW_GAME}, שערים ובישולים, ו"איך מדברים איתו". הטקסט חייב להתאים למעמד הזה:
- הישג נאמר ראשון ולא נלקח בחזרה. שערים, בישולים ודירוג גבוה נאמרים כהישג: בלי "אבל" באותו משפט, בלי "בסוף קיבלת רק", ובלי להשוות את הדירוג לרף ("מתחת ל...", "פחות ממה ש..."). ביקורת, אם יש, באה במשפט נפרד בשדה הביקורת, לא בתוך המחמאה.
- שחקן מוביל מקבל יחס של מוביל: אומרים לו שהוא מוביל את הקבוצה, ובמה. משחק חלש אחד שלו הוא "משחק חלש שלך", לא מגמה ולא "זה חוזר".
- יציבות נאמרת ביחס לרמה ובספירה ("ברוב המשחקים שלך אתה ברמה גבוהה"). על שחקן מוביל לא כותבים "לא יציב" או "לא עקבי": כותבים "רמה גבוהה עם עליות וירידות".
- כמות הביקורת לפי הדירוג: בדירוג ${RATING_LINES.top} ומעלה אין ביקורת, אלא אם האיבודים ליד השער שלנו באמת חריגים. בדירוג ${HIGH_GAME} ומעלה לכל היותר ביקורת אחת, רק על בעיה אמיתית, ובביקורת ובהמלצה שלו אין "זה חוזר", "שוב" או "ביקשתי ממך": משחק טוב לא נפתח בחשבון ישן. אם הוא עשה מה שביקשת, אומרים את זה כפרגון. מתחת לזה, ביקורת מרכזית אחת עם משימה ברורה.
- שחקן "${TIER.building}" או "${TIER.upDown}": אומרים בדיוק באיזו נקודה להשתפר, נקודה אחת, ומפרגנים על מה שכן עבד. לא רשימת חולשות.
- ירידה או עלייה בנתון משווים רק בין משחקים באותה עמדה. שחקן ששיחק גם כחלוץ וגם כקשר לא מקבל הערה על ירידה בבישולים, בכדורי עומק או בשערים כשההבדל בא מהעמדה: חלוץ לא מבשל כמו קשר, וקשר לא כובש כמו חלוץ. כשהוא עבר עמדה, אומרים את זה ולא קוראים לזה ירידה.
- מגמה אומרים רק כשהיא כתובה בזיכרון ("בעלייה", "בירידה", או שורה ב"מגמות אישיות" שמסומנת שיפור או נסיגה). "בלי שינוי ברור" הוא לא ירידה.
- בנתוני משחק יש לכל שחקן "איבודים מול העומס שלו": כמה איבודים באמצע ובהתקפה העומס שלו מצדיק (מי שמנסה ויוצר מאבד יותר), וכמה היו מעל זה. איבודים בתוך המכסה לא מבוקרים. ביקורת על איבודים רק על מה שמעל המכסה או ליד השער שלנו.`;
