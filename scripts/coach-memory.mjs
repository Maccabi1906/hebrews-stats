/*
 * The coach's memory of each player: who he is on the pitch, how he compares with the others, how he has been trending,
 * his standing in the squad (player-standing.mjs), and what the coach told him last time. Built only from the saved matches and the saved summaries, so it needs no
 * model call and never invents anything. Passed to every summary so the coach talks to players he knows.
 * "before" limits it to matches older than a timestamp: what the coach knew before the match he is now writing about.
 */
import fs from 'node:fs';
import path from 'node:path';
import { periodOutliers, TOTALS_HE } from './summary-prompts.mjs';
import { root } from './load-model.mjs';
import { playerStanding, STANDING_KEY, HIGH_GAME } from './player-standing.mjs';
import { RATING_LINES } from './rating-lines.mjs';
import { lossContext, lossHabits } from './loss-context.mjs';

const RECENT_GAMES = 5;
const ROLE_HE = { forward: 'חלוץ', midfielder: 'קשר', defender: 'מגן', goalkeeper: 'שוער' }; /* the "lately" window */
const TREND_STEP = RATING_LINES.trendStep; /* change in the 1-10 rating (not index points) before the trend is called rising or falling */
const TREND_BACKED = 3; /* and this many of his last 5 matches must sit on that side of his rating before them */
const FORM_GAMES = 10; /* consistency is said in counts over his last matches in the role, not as a spread */
const OUTLIER_GAMES = 5; /* matches before a player is compared with the others in his role */
/* Stats where a lower number is the better one: a fall there is an improvement. */
const LOWER_IS_BETTER = ['passFail', 'possessionLost', 'lostDef'];
const MIN_GAMES = 3; /* fewer matches than this and the coach doesn't claim to know the player yet */
const LAST_TALKS = 2; /* how many of his own past remarks the coach is reminded of */
const round1 = (n) => Math.round(n * 10) / 10;
const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
const TYPE_HE = Object.fromEntries(TOTALS_HE);

/** @returns {Record<string, object>} gamertag -> what the coach knows about him; players the coach doesn't know yet are left out. */
/* rolesNow: gamertag -> role in the match being written about, so his memory is the memory of that role. Without it, his usual role. */
export function buildMemory(HB, matches, store, before = Infinity, rolesNow = {}) {
  const habits = lossHabits(lossContext(HB, matches), before);
  const known = matches.filter((m) => m.timestamp < before);
  if (!known.length) return {};
  const rows = HB.playerPeriod(known);
  const rate = HB.toRating;
  const standing = periodOutliers(rows, OUTLIER_GAMES);
  const status = playerStanding(HB, matches, before);
  const perGame = (r, key) => (r.games ? (r.totals[key] || 0) / r.games : 0);
  const defending = (r) => perGame(r, 'tacklesWon') + perGame(r, 'interceptions');
  const posPerGame = (r) => (r.totals.positionGames ? r.totals.outOfPositionFair / r.totals.positionGames : null);

  /* Who the squad leans on, over every known match: the player first in the squad per match in each area (3+ matches). */
  const regular = rows.filter((r) => r.games >= MIN_GAMES);
  const AREAS = [['goals', 'מסיים התקפות (הכי הרבה שערים למשחק)'], ['assists', 'מבשל (הכי הרבה בישולים למשחק)'], ['throughBalls', 'יוצר המשחק (הכי הרבה כדורי עומק למשחק)'],
    ['interceptions', 'מוביל בחטיפות'], ['tacklesWon', 'מוביל בתיקולים'], ['passesmade', 'מנהל את הכדור (הכי הרבה מסירות מוצלחות למשחק)']];
  const leaderOf = Object.fromEntries(AREAS.map(([k]) => [k, [...regular].sort((a, b) => perGame(b, k) - perGame(a, k))[0]?.name]));
  const safest = [...regular].sort((a, b) => perGame(a, 'possessionLost') - perGame(b, 'possessionLost'))[0]?.name;

  return Object.fromEntries(rows.filter((r) => r.games >= MIN_GAMES).map((r) => {
    const lineIn = (m, name = r.name) => m.ourPlayers.find((p) => p.name === name);
    const allMine = known.filter((m) => lineIn(m)).sort((a, b) => b.timestamp - a.timestamp);
    /* Roles he played, and the one his memory is about: trends, comparisons and past requests come only from matches in that role,
       so what he was told as a midfielder is not held against him as a forward. */
    const roleCount = allMine.reduce((o, m) => { const k = HB.roleOf(lineIn(m)); return { ...o, [k]: (o[k] || 0) + 1 }; }, {});
    const usualRole = Object.entries(roleCount).sort((a, b) => b[1] - a[1])[0][0];
    const roleNow = rolesNow[r.name] || usualRole;
    const inRole = allMine.filter((m) => HB.roleOf(lineIn(m)) === roleNow);
    const mine = inRole.length >= MIN_GAMES ? inRole : [];
    const scores = mine.map((m) => HB.performanceIndex(m.ourPlayers.find((p) => p.name === r.name), m, { version: HB.CURRENT_RATING_VERSION }).score);
    const recent = avg(scores.slice(0, RECENT_GAMES));
    const earlier = scores.length > RECENT_GAMES ? avg(scores.slice(RECENT_GAMES)) : null;
    /* The trend is judged in the rating the coach reads (0.5 of a rating, not of an index point, which is about 0.2 of a rating),
       and only when most of his last matches back it: one big or one weak match does not make a trend. */
    const ratings = scores.map((x) => rate(x));
    const earlierRating = scores.length - RECENT_GAMES >= MIN_GAMES ? rate(earlier) : null;
    const step = earlierRating === null ? 0 : round1(rate(recent) - earlierRating);
    const backed = (up) => ratings.slice(0, RECENT_GAMES).filter((x) => (up ? x > earlierRating : x < earlierRating)).length >= TREND_BACKED;
    const trend = !mine.length ? 'מעט משחקים בעמדה הזו, אין מגמה' : earlierRating === null ? 'עדיין מעט משחקים להשוואה'
      : step >= TREND_STEP && backed(true) ? 'בעלייה' : step <= -TREND_STEP && backed(false) ? 'בירידה' : 'בלי שינוי ברור';

    const others = rows.filter((o) => o.name !== r.name && o.games >= MIN_GAMES);
    const otherPos = avg(others.map(posPerGame).filter((v) => v !== null));
    const myPos = posPerGame(r);
    const myDef = defending(r);
    const otherDef = avg(others.map(defending));
    const aboveMates = myPos !== null && myPos > otherPos * 1.3 && myPos - otherPos >= 3;
    /* The rating's own rule (version 8): a player who tackles and intercepts at least as much as the others is not penalised for leaving his position. */
    const defends = myDef >= otherDef;
    const position = myPos === null ? null : {
      'יציאות מעמדה למשחק (במשחקים שבהם העמדה נספרת)': round1(myPos),
      'ממוצע שאר השחקנים': round1(otherPos),
      'תיקולים וחטיפות למשחק': round1(myDef),
      'ממוצע שאר השחקנים בתיקולים וחטיפות': round1(otherDef),
      'הערה': aboveMates
        ? (defends ? 'יוצא הרבה מהעמדה, אבל מתקל וחוטף לפחות כמו שאר השחקנים: זה בא מהעבודה ההגנתית שלו, והדירוג לא מוריד לו על זה. לא לבקר, ולהעריך את העבודה.' : 'יוצא מהעמדה יותר מהאחרים, ומתקל וחוטף פחות מהם: זה יכול להשאיר חור.')
        : 'ברמה של שאר הקבוצה',
    };

    /* Role metrics, per 90 minutes and against players of the same role. Context for the coach only: they are built from actions the
       rating already counts, so they are not added to the rating again. */
    const roleStats = (row) => {
      const g = known.flatMap((m) => m.ourPlayers.filter((p) => p.name === row.name && HB.roleOf(p) === roleNow));
      const sec = g.reduce((n, p) => n + (p.secondsPlayed || 0), 0) || 1;
      const sum = (f) => g.reduce((n, p) => n + f(p), 0);
      const p90 = (f) => (sum(f) / sec) * 5400;
      const creative = sum((p) => (p.throughBalls || 0) + (p.assists || 0) + (p.secondAssists || 0));
      const lossesMidAtt = sum((p) => (p.lostMid || 0) + (p.lostAtt || 0));
      return {
        defending: p90((p) => (p.tacklesWon || 0) + (p.interceptions || 0) + (p.possessionWon || 0)),
        progression: p90((p) => (p.passFwdOk || 0) + (p.throughBalls || 0)),
        creation: p90((p) => (p.throughBalls || 0) + (p.assists || 0) + (p.secondAssists || 0)),
        riskEfficiency: lossesMidAtt ? creative / lossesMidAtt : null,
      };
    };
    const mine90 = roleStats(r);
    const linesInRole = (name) => known.filter((m) => { const l = lineIn(m, name); return l && HB.roleOf(l) === roleNow; }).length;
    const peers = rows.filter((o) => o.name !== r.name && linesInRole(o.name) >= MIN_GAMES);
    const peerPool = peers.length ? peers : others;
    const peerAvg = (key) => avg(peerPool.map((o) => roleStats(o)[key]).filter((v) => v !== null));
    /* Consistency in counts the coach can say to a player. The spread of our rating is wide for everyone by design
       (about 1.7 across the squad), so a raw spread with "lower is steadier" made every player look unstable. */
    const form = ratings.slice(0, FORM_GAMES);
    const roleMetrics = {
      'מול שחקנים באותה עמדה': peers.length ? 'שחקנים באותה עמדה' : 'שאר השחקנים (אין עוד שחקן באותה עמדה)',
      'תרומה הגנתית (תיקולים, חטיפות וזכיות בכדור ל-90 דקות)': { 'אצלו': round1(mine90.defending), 'ממוצע': round1(peerAvg('defending')) },
      'קידום המשחק (מסירות קדימה וכדורי עומק ל-90 דקות)': { 'אצלו': round1(mine90.progression), 'ממוצע': round1(peerAvg('progression')) },
      'יצירת מצבים (כדורי עומק, בישולים ובישולים שניים ל-90 דקות)': { 'אצלו': round1(mine90.creation), 'ממוצע': round1(peerAvg('creation')) },
      ...(mine90.riskEfficiency !== null ? { 'יעילות סיכון יצירתי (פעולות יצירה על כל איבוד באמצע או בהתקפה)': { 'אצלו': round1(mine90.riskEfficiency), 'ממוצע': round1(peerAvg('riskEfficiency')) } } : {}),
      ...(form.length >= 5 ? { [`עקביות (${form.length} המשחקים האחרונים שלו בעמדה הזו)`]: { [`בדירוג ${RATING_LINES.good} ומעלה`]: form.filter((x) => x >= RATING_LINES.good).length, [`בדירוג מתחת ל-${RATING_LINES.low}`]: form.filter((x) => x < RATING_LINES.low).length } } : {}),
    };

    /* Personal trends: stats that clearly moved in the last 5 matches against his own average before them (per match). */
    const TREND_STATS = [['goals', 'שערים'], ['assists', 'בישולים'], ['secondAssists', 'בישולים שניים'], ['throughBalls', 'כדורי עומק'],
      ['passesmade', 'מסירות מוצלחות'], ['passFail', 'מסירות שנכשלו'], ['possessionLost', 'איבודים'], ['lostDef', 'איבודים ליד השער שלנו'],
      ['interceptions', 'חטיפות'], ['tacklesWon', 'תיקולים מוצלחים'], ['possessionWon', 'זכיות בכדור'], ['shotsOn', 'בעיטות למסגרת']];
    const lineOf = (m) => m.ourPlayers.find((p) => p.name === r.name);
    const recentM = mine.slice(0, RECENT_GAMES), earlierM = mine.slice(RECENT_GAMES);
    const perMatch = (ms, k) => avg(ms.map((m) => lineOf(m)[k] || 0));
    const trends = earlierM.length >= MIN_GAMES ? TREND_STATS.flatMap(([k, he]) => {
      const now = perMatch(recentM, k), before = perMatch(earlierM, k);
      const moved = Math.abs(now - before) >= 0.5 && Math.abs(now - before) >= 0.3 * Math.max(before, 1);
      /* Tagged by whether it is good for him, not by direction: fewer losses is an improvement, more failed passes is not. */
      const better = LOWER_IS_BETTER.includes(k) ? now < before : now > before;
      return moved ? [`${he}: ${round1(now)} למשחק ב-${recentM.length} האחרונים, מול ${round1(before)} לפני כן (${better ? 'שיפור' : 'נסיגה'})`] : [];
    }) : [];

    /* The previous match in this role, computed here, so "last time" in the coach's text can only quote real numbers. */
    const prev = inRole[0];
    const prevLine = prev && lineIn(prev);
    const previousMatch = prevLine ? {
      'מול': prev.opponent.name, 'תוצאה': `${prev.gf}-${prev.ga}`, 'דקות': Math.round((prevLine.secondsPlayed || 0) / 60),
      'דירוג הביצוע': rate(HB.performanceIndex(prevLine, prev, { version: HB.CURRENT_RATING_VERSION }).score),
      'שערים': prevLine.goals || 0, 'בישולים': prevLine.assists || 0, 'בישולים שניים': prevLine.secondAssists || 0, 'כדורי עומק': prevLine.throughBalls || 0,
      'בעיטות': prevLine.shots || 0, 'בעיטות למסגרת': prevLine.shotsOn || 0, 'מסירות מוצלחות': prevLine.passesmade || 0, 'ניסיונות מסירה': prevLine.passattempts || 0,
      'איבודים': prevLine.possessionLost || 0, 'איבודים ליד השער שלנו': prevLine.lostDef || 0, 'איבודים באמצע': prevLine.lostMid || 0, 'איבודים ליד השער שלהם': prevLine.lostAtt || 0,
      'חטיפות': prevLine.interceptions || 0, 'תיקולים מוצלחים': prevLine.tacklesWon || 0, 'זכיות בכדור': prevLine.possessionWon || 0, 'יציאות מעמדה': prevLine.outOfPosition || 0,
    } : null;
    /* His last recommendations in this role, so the coach does not hand him the same advice again. */
    const recentRecs = Object.entries(store.matches || {})
      .filter(([id, sm]) => (sm.timestamp || 0) < before && inRole.some((m) => String(m.id) === String(id)))
      .sort((a, b) => (b[1].timestamp || 0) - (a[1].timestamp || 0))
      .map(([, sm]) => (sm.players || []).find((p) => p.name === r.name)?.recommendation)
      .filter(Boolean).slice(0, 3);

    /* How he does in each role he has played, so the weekly report can recommend positions from his own numbers. */
    const roleSplit = Object.fromEntries(Object.keys(roleCount).map((role) => {
      const ms = allMine.filter((m) => HB.roleOf(lineIn(m)) === role);
      const lines = ms.map((m) => lineIn(m));
      const sec = lines.reduce((n, p) => n + (p.secondsPlayed || 0), 0) || 1;
      const p90 = (f) => round1((lines.reduce((n, p) => n + f(p), 0) / sec) * 5400);
      return [ROLE_HE[role] || role, {
        'משחקים': ms.length,
        'דירוג ביצוע ממוצע': rate(avg(ms.map((m) => HB.performanceIndex(lineIn(m), m, { version: HB.CURRENT_RATING_VERSION }).score))),
        'שערים ובישולים ל-90 דקות': p90((p) => (p.goals || 0) + (p.assists || 0)),
        'כדורי עומק ל-90 דקות': p90((p) => p.throughBalls || 0),
        'תיקולים, חטיפות וזכיות בכדור ל-90 דקות': p90((p) => (p.tacklesWon || 0) + (p.interceptions || 0) + (p.possessionWon || 0)),
        'איבודים ל-90 דקות': p90((p) => p.possessionLost || 0),
        'ניצחונות': ms.filter((m) => m.result === 'W').length,
      }];
    }));

    /* His numbers by kind of match, in the role this memory is about (owner, 2026-12-15: advice from a period average says
       nothing without knowing in which matches it happened). A kind is shown only from 3 matches. */
    const KINDS = [
      ['כשהיינו שווים בשחקנים (פער של שחקן אחד לכל היותר)', (m) => m.oppPlayers.length - m.ourPlayers.length <= 1],
      ['כשחסרו לנו שני שחקנים ומעלה', (m) => m.oppPlayers.length - m.ourPlayers.length >= 2],
      ['מול יריבה חזקה מאיתנו', (m) => m.opponent.strength && m.opponent.strength.gap > 75],
      ['מול יריבה ברמה שלנו או חלשה מאיתנו', (m) => m.opponent.strength && m.opponent.strength.gap <= 75],
      ['בניצחונות', (m) => m.result === 'W'],
      ['בהפסדים', (m) => m.result === 'L'],
    ];
    const kindSplit = Object.fromEntries(KINDS.map(([he, test]) => {
      const ms = inRole.filter(test);
      if (ms.length < MIN_GAMES) return null;
      const lines = ms.map((m) => lineIn(m));
      const sec = lines.reduce((n, p) => n + (p.secondsPlayed || 0), 0) || 1;
      const p90 = (f) => round1((lines.reduce((n, p) => n + f(p), 0) / sec) * 5400);
      return [he, {
        'משחקים': ms.length,
        'דירוג ביצוע ממוצע': rate(avg(ms.map((m) => HB.performanceIndex(lineIn(m), m, { version: HB.CURRENT_RATING_VERSION }).score))),
        'שערים ובישולים ל-90 דקות': p90((p) => (p.goals || 0) + (p.assists || 0)),
        'כדורי עומק ל-90 דקות': p90((p) => p.throughBalls || 0),
        'איבודים באמצע וליד השער שלהם ל-90 דקות': p90((p) => (p.lostMid || 0) + (p.lostAtt || 0)),
        'איבודים ליד השער שלנו ל-90 דקות': p90((p) => p.lostDef || 0),
        'דריבלים מוצלחים על שחקן ל-90 דקות': p90((p) => p.beats || 0),
      }];
    }).filter(Boolean));

    const talks = Object.entries(store.matches || {})
      .map(([id, s]) => ({ ts: s.timestamp || 0, line: (s.players || []).find((p) => p.name === r.name), id }))
      .filter((t) => t.line && t.ts < before)
      .filter((t) => { const m = known.find((x) => String(x.id) === String(t.id)); const l = m && lineIn(m); return l && HB.roleOf(l) === roleNow; })
      .sort((a, b) => b.ts - a.ts).slice(0, LAST_TALKS)
      .map((t) => {
        /* What was said, without the sentence that quotes a rating: old texts carry ratings of older versions, and a low
           number read back before every match made the next text harsher. His rating in that match, as it is today, sits beside it. */
        const m = known.find((x) => String(x.id) === String(t.id));
        const said = String(t.line.verdict || '').split(/(?<=[.!?])\s+/).filter((x) => !/דירוג/.test(x)).join(' ');
        const then = rate(HB.performanceIndex(lineIn(m), m, { version: HB.CURRENT_RATING_VERSION }).score);
        return {
          'מתי': new Date(t.ts * 1000).toISOString().slice(0, 10),
          'דירוג הביצוע שלו במשחק ההוא': then,
          'מה אמרתי': said,
          /* A request made after a strong match is not a debt he carries into the next one. */
          'מה ביקשתי ממנו': then >= HIGH_GAME ? null : (t.line.critique || []).slice(-1)[0] || null,
        };
      });

    return [r.name, {
      ...(status[r.name] ? { [STANDING_KEY]: status[r.name] } : {}),
      'משחקים שהמאמן מכיר': r.games,
      'עמדות שבהן שיחק (משחקים)': Object.fromEntries(Object.entries(roleCount).map(([k, n]) => [ROLE_HE[k] || k, n])),
      'העמדה שהזיכרון הזה מתאר': `${ROLE_HE[roleNow] || roleNow} (${inRole.length} משחקים בעמדה הזו)${roleNow !== usualRole ? `, לא העמדה הרגילה שלו (${ROLE_HE[usualRole] || usualRole})` : ''}`,
      'עמדה רגילה': ROLE_HE[usualRole] || usualRole,
      'לפי עמדה (כל המשחקים)': roleSplit,
      ...(Object.keys(kindSplit).length ? { 'לפי סוג משחק (בעמדה הזו; לבדוק באילו משחקים הבעיה מופיעה לפני שממליצים)': kindSplit } : {}),
      'דירוג ביצוע ממוצע בעמדה הזו': scores.length ? rate(avg(scores)) : null, /* one scale for all matches, so the trend compares like with like */
      [`דירוג ב-${RECENT_GAMES} המשחקים האחרונים`]: rate(recent),
      'מגמה': trend,
      ...((roleNow === 'forward' || !rolesNow[r.name]) && habits[r.name] ? { 'איבודים כחלוץ לאורך זמן (מול החברים ואופי המשחק, לא מספר קבוע)': habits[r.name] } : {}),
      'מקומו בקבוצה (חריגים לעומת שחקנים באותה עמדה)': standing[r.name] || [],
      'הזהות שלו בקבוצה': [...AREAS.filter(([k]) => leaderOf[k] === r.name).map(([, he]) => he), ...(safest === r.name ? ['שומר על הכדור (הכי מעט איבודים למשחק)'] : [])],
      'מגמות אישיות (רק מהמשחקים בעמדה הזו)': !mine.length ? [`רק ${inRole.length} משחקים בעמדה הזו: אין מגמה, לא משווים להיסטוריה מעמדה אחרת`] : trends.length ? trends : (earlierM.length >= MIN_GAMES ? ['אין שינוי ברור באף נתון'] : ['עדיין מעט משחקים כדי לזהות מגמה']),
      'מדדי תפקיד (לא נספרים שוב בדירוג)': roleMetrics,
      ...(position ? { 'יציאות מעמדה': position } : {}),
      'המשחק הקודם שלו בעמדה הזו (המקור היחיד ל"בפעם שעברה")': previousMatch,
      'ההמלצות האחרונות שנתתי לו בעמדה הזו (לא לחזור עליהן)': recentRecs,
      'מה אמרתי לו בפעמים האחרונות (כששיחק בעמדה הזו)': talks,
    }];
  }));
}

/** Saved next to the summaries so the memory can be read (and checked) on its own. */
export function writeMemory(memory) {
  fs.writeFileSync(path.join(root, 'data/coach-memory.json'), `${JSON.stringify({ updatedAt: new Date().toISOString(), players: memory }, null, 1)}\n`);
}
