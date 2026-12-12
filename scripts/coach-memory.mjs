/*
 * The coach's memory of each player: who he is on the pitch, how he compares with the others, how he has been trending,
 * and what the coach told him last time. Built only from the saved matches and the saved summaries, so it needs no
 * model call and never invents anything. Passed to every summary so the coach talks to players he knows.
 * "before" limits it to matches older than a timestamp: what the coach knew before the match he is now writing about.
 */
import fs from 'node:fs';
import path from 'node:path';
import { periodOutliers, TOTALS_HE } from './summary-prompts.mjs';
import { root } from './load-model.mjs';

const RECENT_GAMES = 5; /* the "lately" window */
const TREND_STEP = 0.5; /* rating points of change before the trend is called rising or falling */
const MIN_GAMES = 3; /* fewer matches than this and the coach doesn't claim to know the player yet */
const LAST_TALKS = 2; /* how many of his own past remarks the coach is reminded of */
const round1 = (n) => Math.round(n * 10) / 10;
const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
const TYPE_HE = Object.fromEntries(TOTALS_HE);

/** @returns {Record<string, object>} gamertag -> what the coach knows about him; players the coach doesn't know yet are left out. */
export function buildMemory(HB, matches, store, before = Infinity) {
  const known = matches.filter((m) => m.timestamp < before);
  if (!known.length) return {};
  const rows = HB.playerPeriod(known);
  const rate = HB.toRating;
  const standing = periodOutliers(rows);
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
    const mine = known.filter((m) => m.ourPlayers.some((p) => p.name === r.name)).sort((a, b) => b.timestamp - a.timestamp);
    const scores = mine.map((m) => HB.performanceIndex(m.ourPlayers.find((p) => p.name === r.name), m, { version: HB.CURRENT_RATING_VERSION }).score);
    const recent = avg(scores.slice(0, RECENT_GAMES));
    const earlier = scores.length > RECENT_GAMES ? avg(scores.slice(RECENT_GAMES)) : null;
    const trend = earlier === null ? 'עדיין מעט משחקים להשוואה' : recent - earlier >= TREND_STEP * 1 ? 'בעלייה' : earlier - recent >= TREND_STEP ? 'בירידה' : 'יציב';

    const others = rows.filter((o) => o.name !== r.name && o.games >= MIN_GAMES);
    const otherPos = avg(others.map(posPerGame).filter((v) => v !== null));
    const myPos = posPerGame(r);
    const myDef = defending(r);
    const otherDef = avg(others.map(defending));
    const aboveMates = myPos !== null && myPos > otherPos * 1.3 && myPos - otherPos >= 3;
    const position = myPos === null ? null : {
      'יציאות מעמדה למשחק (במשחקים שבהם העמדה נספרת)': round1(myPos),
      'ממוצע שאר השחקנים': round1(otherPos),
      'תיקולים וחטיפות למשחק': round1(myDef),
      'ממוצע שאר השחקנים בתיקולים וחטיפות': round1(otherDef),
      'הערה': aboveMates
        ? (myDef > otherDef * 1.3 ? 'יוצא הרבה מהעמדה, אבל גם עושה הרבה הגנה ופינוי: זה בא מהתפקיד, לא ממנו. לא לבקר ולהעריך את העבודה.' : 'יוצא מהעמדה יותר מהאחרים ובלי עבודת הגנה שמסבירה את זה: זה משאיר חור.')
        : 'ברמה של שאר הקבוצה',
    };

    /* Role metrics, per 90 minutes and against players of the same role. Context for the coach only: they are built from actions the
       rating already counts, so they are not added to the rating again. */
    const roleStats = (row) => {
      const g = known.flatMap((m) => m.ourPlayers.filter((p) => p.name === row.name));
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
    const peers = rows.filter((o) => o.name !== r.name && o.games >= MIN_GAMES && o.pos === r.pos);
    const peerPool = peers.length ? peers : others;
    const peerAvg = (key) => avg(peerPool.map((o) => roleStats(o)[key]).filter((v) => v !== null));
    const sd = (list) => { const m = avg(list); return Math.sqrt(avg(list.map((v) => (v - m) ** 2))); };
    const spread = scores.length >= 5 ? sd(scores.map((x) => rate(x))) : null;
    const roleMetrics = {
      'מול שחקנים באותה עמדה': peers.length ? 'שחקנים באותה עמדה' : 'שאר השחקנים (אין עוד שחקן באותה עמדה)',
      'תרומה הגנתית (תיקולים, חטיפות וזכיות בכדור ל-90 דקות)': { 'אצלו': round1(mine90.defending), 'ממוצע': round1(peerAvg('defending')) },
      'קידום המשחק (מסירות קדימה וכדורי עומק ל-90 דקות)': { 'אצלו': round1(mine90.progression), 'ממוצע': round1(peerAvg('progression')) },
      'יצירת מצבים (כדורי עומק, בישולים ובישולים שניים ל-90 דקות)': { 'אצלו': round1(mine90.creation), 'ממוצע': round1(peerAvg('creation')) },
      ...(mine90.riskEfficiency !== null ? { 'יעילות סיכון יצירתי (פעולות יצירה על כל איבוד באמצע או בהתקפה)': { 'אצלו': round1(mine90.riskEfficiency), 'ממוצע': round1(peerAvg('riskEfficiency')) } } : {}),
      ...(spread !== null ? { 'עקביות (פיזור הדירוג בין משחקים, נמוך יותר יציב יותר)': round1(spread) } : {}),
    };

    /* Personal trends: stats that clearly moved in the last 5 matches against his own average before them (per match). */
    const TREND_STATS = [['goals', 'שערים'], ['assists', 'בישולים'], ['secondAssists', 'בישולים שניים'], ['throughBalls', 'כדורי עומק'],
      ['passesmade', 'מסירות מוצלחות'], ['passFail', 'מסירות שנכשלו'], ['possessionLost', 'איבודים'], ['lostDef', 'איבודים בשליש ההגנה'],
      ['interceptions', 'חטיפות'], ['tacklesWon', 'תיקולים מוצלחים'], ['possessionWon', 'זכיות בכדור'], ['shotsOn', 'בעיטות למסגרת']];
    const lineOf = (m) => m.ourPlayers.find((p) => p.name === r.name);
    const recentM = mine.slice(0, RECENT_GAMES), earlierM = mine.slice(RECENT_GAMES);
    const perMatch = (ms, k) => avg(ms.map((m) => lineOf(m)[k] || 0));
    const trends = earlierM.length >= MIN_GAMES ? TREND_STATS.flatMap(([k, he]) => {
      const now = perMatch(recentM, k), before = perMatch(earlierM, k);
      const moved = Math.abs(now - before) >= 0.5 && Math.abs(now - before) >= 0.3 * Math.max(before, 1);
      return moved ? [`${he}: ${round1(now)} למשחק ב-${recentM.length} האחרונים, מול ${round1(before)} לפני כן (${now > before ? 'עלייה' : 'ירידה'})`] : [];
    }) : [];

    const talks = Object.entries(store.matches || {})
      .map(([id, s]) => ({ ts: s.timestamp || 0, line: (s.players || []).find((p) => p.name === r.name), id }))
      .filter((t) => t.line && t.ts < before)
      .sort((a, b) => b.ts - a.ts).slice(0, LAST_TALKS)
      .map((t) => ({
        'מתי': new Date(t.ts * 1000).toISOString().slice(0, 10),
        'מה אמרתי': t.line.verdict,
        'מה ביקשתי ממנו': (t.line.critique || []).slice(-1)[0] || null,
      }));

    return [r.name, {
      'משחקים שהמאמן מכיר': r.games,
      'עמדה רגילה': r.pos,
      'דירוג ביצוע ממוצע': rate(avg(scores)), /* one scale for all matches, so the trend compares like with like */
      [`דירוג ב-${RECENT_GAMES} המשחקים האחרונים`]: rate(recent),
      'מגמה': trend,
      'מקומו בקבוצה (חריגים לעומת השאר)': standing[r.name] || [],
      'הזהות שלו בקבוצה': [...AREAS.filter(([k]) => leaderOf[k] === r.name).map(([, he]) => he), ...(safest === r.name ? ['שומר על הכדור (הכי מעט איבודים למשחק)'] : [])],
      'מגמות אישיות': trends.length ? trends : (earlierM.length >= MIN_GAMES ? ['אין שינוי ברור באף נתון'] : ['עדיין מעט משחקים כדי לזהות מגמה']),
      'מדדי תפקיד (לא נספרים שוב בדירוג)': roleMetrics,
      ...(position ? { 'יציאות מעמדה': position } : {}),
      'מה אמרתי לו בפעמים האחרונות': talks,
    }];
  }));
}

/** Saved next to the summaries so the memory can be read (and checked) on its own. */
export function writeMemory(memory) {
  fs.writeFileSync(path.join(root, 'data/coach-memory.json'), `${JSON.stringify({ updatedAt: new Date().toISOString(), players: memory }, null, 1)}\n`);
}
