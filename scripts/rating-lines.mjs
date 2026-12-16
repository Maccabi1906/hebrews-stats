/*
 * The rating lines the coach, the assistant coach and the code checks use, on the version 9 scale (owner, 2026-12-16: every
 * match is rated with EA's score at 60%, so the scale is about a point higher than in version 8). The same numbers live in
 * RATING_LINES in js/performance.js for the site; scripts/site-check.mjs fails when the two differ. Each line was moved to the
 * version 9 rating that the same share of the 217 saved lines reaches as the old version 8 line did (for example 7.5 -> 8.1,
 * 9 -> 9.8, under 6 -> under 7.4). Version 10 (2026-12-16) moved high, low and veryLow again by the same share rule (8.2, 7.5, 6.6). Hand-picked lines, not a proof. Needs no packages.
 */
export const RATING_LINES = {
  high: 8.2, /* a strong match: clear praise, at most one criticism (was 7.5; 8.1 in version 9) */
  top: 9.8, /* no criticism unless losses near our goal stand out (was 9) */
  good: 8, /* "a good match" in counts of consistency and streaks (was 7) */
  low: 7.5, /* a weak match (was under 6; under 7.4 in version 9) */
  veryLow: 6.6, /* the staff meeting flags a match under this without criticism (was 5; 6.8 in version 9) */
  leaderAvg: 8.1, /* standing: leader average (was 7.3) */
  upDownLeaderAvg: 8, /* standing: leader with ups and downs (was 7.0) */
  steadyAvg: 7.9, /* standing: steady contributor (was 6.8) */
  chipHigh: 8.8, /* the site's top colour for a rating (was 8) */
  trendStep: 0.4, /* rising / falling: five recent matches against the ones before (was 0.5; the version 9 spread is about 0.7 of version 8) */
};

/* Rating version 10 (owner, 2026-12-16: "מאשר את הדירוג החדש"): the rating is EA's score plus "what only we see", the part of
   our own rating that EA does not count. The rating sets the tone; the diagnosis rests on our own numbers ("the rating from our
   data", version 8, calibrated) and on "what only we see" with its reasons. */
export const DATA_RATING_MATCH = 'הדירוג מהנתונים שלנו במשחק (מתוך 10)';
export const DATA_RATING_AVG = 'הדירוג מהנתונים שלנו (מתוך 10, ממוצע)';
export const ONLY_OURS_MATCH = 'מה רק אנחנו רואים במשחק (תוספת או הורדה בדירוג, והסיבות)';
export const ONLY_OURS_AVG = 'מה רק אנחנו רואים (תוספת או הורדה בדירוג, ממוצע למשחק)';
export const RATING_RULE = `הדירוג (כלל של בעל הפרויקט): "דירוג ביצוע" הוא הדירוג שהשחקנים רואים באתר. הבסיס שלו הוא ההערכה של המשחק עצמו, כי היא רואה דברים שלא מגיעים אלינו, למשל משחק שבו השחקנים תלויים בבוטים. עליו מוסיפים או מורידים את "מה רק אנחנו רואים": מה שהנתונים שלנו מראים ושההערכה של המשחק לא סופרת, כמו איבודים, חטיפות, כדורי עומק, בישולים שניים, מסירות לא נכונות וחוזק היריבה. לכל שחקן יש גם "הדירוג מהנתונים שלנו", שמחושב רק מהפעולות שספרנו לפי הכללים שלנו.
- חובה להתייחס לדירוג של כל שחקן: אומרים אותו פעם אחת, כמו שהוא ב"דירוג ביצוע", והוא קובע את הטון, כמה פרגון וכמה ביקורת.
- האבחנה (מה עבד, מה לא, הביקורת וההמלצה) נשענת רק על הנתונים ועל החישובים שלנו: איבודים בהקשר, ניצול מצבים, מדדי תפקיד, מגמות וזיכרון, ו"מה רק אנחנו רואים" עם הסיבות שלו. כל קווי ההנחיה שלנו נשארים.
- "מה רק אנחנו רואים" שלילי עם סיבה הוא חולשה שאפשר להצביע עליה, במילים ולא כמספר. חיובי עם סיבה הוא משהו טוב שעשה ושלא רואים בשערים ובבישולים, וזה מקום טוב לפרגן.
- כשהדירוג גבוה בנקודה ומעלה מהדירוג מהנתונים שלנו: ייתכן שהיה במשחק משהו שהנתונים שלנו לא רואים. לא ממציאים סיבה, מפרגנים לפי הדירוג, וביקורת רק על מה שהנתונים מראים בבירור. כשהוא נמוך בנקודה ומעלה מהדירוג מהנתונים שלנו: לא מחמירים מעבר למה שהנתונים מראים.
- לא כותבים בטקסט "ציון EA", לא מסבירים את החישוב, ולא כותבים את "הדירוג מהנתונים שלנו" או את "מה רק אנחנו רואים" כמספר. הדירוג שמוזכר הוא "דירוג הביצוע".`;
