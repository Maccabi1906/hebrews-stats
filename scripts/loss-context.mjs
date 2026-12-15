/* A forward's ball losses in context (owner, 2026-12-15): there is no fixed number of losses that is "too many".
   The main question is how the forward's losses compare with what his attacking mates lost in the same match
   (attacking midfielders, and a forward beside him if there was one), together with how much of the ball we had.
   A stronger opponent and being short of players make more losses natural. What counts as reasonable is learned
   from the saved matches themselves and moves as they grow; nothing here enters the rating.

   EA gives no possession figure. The nearest thing is our share of the pass attempts in the match. */

const P90 = 5400;
const MIN_LINES = 8;     /* forward lines of the same kind of match needed before that kind gets its own range */
const MIN_HIGH = 3;      /* fewer losses than this in a match are never called high, whatever the mates did */
const LAST = 10;         /* how many of his last matches as a forward the memory looks at */

const round1 = (x) => Math.round(x * 10) / 10;
const played = (p) => (p.secondsPlayed || 0) > 0;
const per90 = (list, f) => {
  const sec = list.reduce((n, p) => n + (p.secondsPlayed || 0), 0);
  return sec ? (list.reduce((n, p) => n + f(p), 0) / sec) * P90 : null;
};
const quantile = (sorted, q) => {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * q; const lo = Math.floor(i); const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
};

/** Is this a match in which more losses are natural: a stronger opponent, two or more players short, or the ball mostly theirs. */
function hardMatch(m, share) {
  const gap = m.opponent && m.opponent.strength ? m.opponent.strength.gap : null;
  const short = (m.oppPlayers || []).length - (m.ourPlayers || []).length;
  const why = [];
  if (gap !== null && gap > 75) why.push('יריבה חזקה מאיתנו');
  if (short >= 2) why.push(`חסרו לנו ${short} שחקנים`);
  if (share !== null && share < 45) why.push('הכדור היה רוב הזמן אצלם');
  return why;
}

/** Every forward line of the saved matches with the facts of its match, oldest first. */
function forwardLines(HB, matches) {
  const out = [];
  [...matches].sort((a, b) => a.timestamp - b.timestamp).forEach((m) => {
    const ours = (m.ourPlayers || []).filter(played);
    const our = (m.ourTotals && m.ourTotals.passattempts) || 0; const their = (m.oppTotals && m.oppTotals.passattempts) || 0;
    const share = our + their ? Math.round((our / (our + their)) * 100) : null;
    const hard = hardMatch(m, share);
    ours.filter((p) => HB.roleOf(p) === 'forward').forEach((p) => {
      const mates = ours.filter((x) => x !== p && ['forward', 'midfielder'].includes(HB.roleOf(x)));
      const beside = mates.filter((x) => HB.roleOf(x) === 'forward');
      const mine = per90([p], (x) => x.possessionLost || 0);
      const theirs = per90(mates, (x) => x.possessionLost || 0);
      out.push({ m, p, name: p.name, share, hard, mates, beside, mine, theirs,
        ratio: mine !== null && theirs ? mine / theirs : null });
    });
  });
  return out;
}

/**
 * For every forward line: his losses beside his attacking mates' in that match, the facts that make losses natural,
 * and a verdict learned from the saved forward lines up to that match (same kind of match when there are enough).
 * Returns { byMatch: { [matchId]: { [name]: facts } }, lines } .
 */
export function lossContext(HB, matches) {
  const lines = forwardLines(HB, matches);
  const byMatch = {};
  lines.forEach((l, i) => {
    const seen = lines.slice(0, i + 1).filter((x) => x.ratio !== null);
    const same = seen.filter((x) => (x.hard.length > 0) === (l.hard.length > 0));
    const pool = (same.length >= MIN_LINES ? same : seen).map((x) => x.ratio).sort((a, b) => a - b);
    const usual = quantile(pool, 0.5); const top = quantile(pool, 0.75);
    const lost = l.p.possessionLost || 0;
    let verdict = 'אין למי להשוות במשחק הזה';
    if (l.ratio !== null && pool.length >= MIN_LINES) {
      verdict = l.ratio > top && lost >= MIN_HIGH ? 'גבוה גם בהתחשב במשחק' : l.ratio <= usual ? 'בטוב' : 'סביר';
    } else if (l.ratio !== null) verdict = 'עוד מעט משחקים כדי לקבוע';
    l.verdict = verdict;
    (byMatch[l.m.id] = byMatch[l.m.id] || {})[l.name] = {
      'האיבודים שלו במשחק': lost,
      'האיבודים שלו ל-90 דקות': l.mine === null ? null : round1(l.mine),
      'איבודים ל-90 דקות של שאר שחקני ההתקפה והקישור שלנו במשחק': l.theirs === null ? 'לא היה שחקן התקפה או קישור אחר' : round1(l.theirs),
      ...(l.beside.length ? { 'חלוץ שני לידו': l.beside.map((x) => ({ 'שם': x.name, 'איבודים': x.possessionLost || 0, 'דקות': Math.round((x.secondsPlayed || 0) / 60) })) } : {}),
      'החלק שלנו במסירות במשחק, באחוזים (הכי קרוב לשליטה בכדור שיש בנתונים)': l.share,
      'מה הופך איבודים לטבעיים יותר במשחק הזה': l.hard.length ? l.hard : ['כלום: משחק רגיל'],
      'הערכה (נלמדת מכל משחקי החלוצים השמורים עד המשחק הזה)': verdict,
    };
  });
  return { byMatch, lines };
}

/**
 * Over time, for the coach's memory: in his last matches as a forward before `before`, in how many his losses were high even for
 * the match, and whether that repeats. Returns { [name]: facts } for players with forward matches.
 */
export function lossHabits(ctx, before = Infinity) {
  const by = {};
  ctx.lines.filter((l) => l.m.timestamp < before && l.ratio !== null).forEach((l) => { (by[l.name] = by[l.name] || []).push(l); });
  return Object.fromEntries(Object.entries(by).map(([name, all]) => {
    const last = all.slice(-LAST);
    const high = last.filter((l) => l.verdict === 'גבוה גם בהתחשב במשחק');
    const good = last.filter((l) => l.verdict === 'בטוב');
    const label = last.length < 3 ? 'עוד מעט משחקים כחלוץ כדי לקבוע'
      : high.length >= 3 && high.length / last.length >= 0.4 ? 'חוזר אצלו'
      : high.length <= 1 && good.length / last.length >= 0.5 ? 'בטוב'
      : 'קורה לפעמים';
    return [name, {
      'משחקים כחלוץ שנבדקו': last.length,
      'מתוכם עם איבודים גבוהים גם בהתחשב במשחק': high.length,
      'מתוכם בטוב (לא יותר מהרגיל מול החברים)': good.length,
      'מהם במשחקים קשים (יריבה חזקה, חסרים בשחקנים או כדור אצלם)': high.filter((l) => l.hard.length).length,
      'תמונה': label,
    }];
  }));
}
