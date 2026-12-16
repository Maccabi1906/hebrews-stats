/*
 * The rating lines the coach, the assistant coach and the code checks use, on the version 9 scale (owner, 2026-12-16: every
 * match is rated with EA's score at 60%, so the scale is about a point higher than in version 8). The same numbers live in
 * RATING_LINES in js/performance.js for the site; scripts/site-check.mjs fails when the two differ. Each line was moved to the
 * version 9 rating that the same share of the 217 saved lines reaches as the old version 8 line did (for example 7.5 -> 8.1,
 * 9 -> 9.8, under 6 -> under 7.4). Hand-picked lines, not a proof. Needs no packages.
 */
export const RATING_LINES = {
  high: 8.1, /* a strong match: clear praise, at most one criticism (was 7.5) */
  top: 9.8, /* no criticism unless losses near our goal stand out (was 9) */
  good: 8, /* "a good match" in counts of consistency and streaks (was 7) */
  low: 7.4, /* a weak match (was under 6) */
  veryLow: 6.8, /* the staff meeting flags a match under this without criticism (was 5) */
  leaderAvg: 8.1, /* standing: leader average (was 7.3) */
  upDownLeaderAvg: 8, /* standing: leader with ups and downs (was 7.0) */
  steadyAvg: 7.9, /* standing: steady contributor (was 6.8) */
  chipHigh: 8.8, /* the site's top colour for a rating (was 8) */
  trendStep: 0.4, /* rising / falling: five recent matches against the ones before (was 0.5; the version 9 spread is about 0.7 of version 8) */
};

/* Rating version 9 (owner, 2026-12-16): the rating includes EA's score, and the coach must refer to every player's rating.
   The rating sets the tone; the diagnosis rests on our own numbers ("the rating from our data", version 8, from the stats alone). */
export const DATA_RATING_MATCH = 'הדירוג מהנתונים שלנו במשחק (מתוך 10)';
export const DATA_RATING_AVG = 'הדירוג מהנתונים שלנו (מתוך 10, ממוצע)';
export const RATING_RULE = `הדירוג (כלל של בעל הפרויקט): "דירוג ביצוע" הוא הדירוג שהשחקנים רואים באתר. הוא משקלל את ציון EA (60%) עם הדירוג מהנתונים שלנו (40%), כי EA רואה דברים שלא מגיעים אלינו, למשל משחק שבו השחקנים תלויים בבוטים. לידו יש "הדירוג מהנתונים שלנו", שמחושב רק מהפעולות שספרנו לפי הכללים שלנו.
- חובה להתייחס לדירוג של כל שחקן: אומרים אותו פעם אחת, כמו שהוא ב"דירוג ביצוע", והוא קובע את הטון, כמה פרגון וכמה ביקורת.
- האבחנה (מה עבד, מה לא, הביקורת וההמלצה) נשענת רק על הנתונים ועל החישובים שלנו: איבודים בהקשר, ניצול מצבים, מדדי תפקיד, מגמות וזיכרון. כל קווי ההנחיה שלנו נשארים.
- כשהדירוג גבוה בנקודה ומעלה מהדירוג מהנתונים שלנו: ייתכן שהיה במשחק משהו שהנתונים שלנו לא רואים. לא ממציאים סיבה, מפרגנים לפי הדירוג, וביקורת רק על מה שהנתונים מראים בבירור. כשהוא נמוך בנקודה ומעלה מהדירוג מהנתונים שלנו: לא מחמירים מעבר למה שהנתונים מראים.
- לא כותבים בטקסט "ציון EA", לא מסבירים את השקלול, ולא כותבים את "הדירוג מהנתונים שלנו" כמספר. הדירוג שמוזכר הוא "דירוג הביצוע".`;
