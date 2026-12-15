/*
 * The coach's memory of the TEAM (the player memory is coach-memory.mjs). Built in code from the saved matches, no model:
 *  - performance apart from the result: each match gets a team performance level (our players' ratings without the result
 *    bonus), so a win can be a poor game and a loss a good one;
 *  - what separates our wins from our losses, what stays steady whatever the result, and what looks good but does not pay;
 *  - a few football hypotheses tested against the data (combinations, not single numbers), each with its sample size;
 *  - the trend of the last 10 matches against everything before;
 *  - learning over time: each finding is kept in data/team-memory.json with when it was first seen, how many runs confirmed it
 *    and whether newer data turned it around, so the coach's understanding grows (and changes) with the matches.
 * "before" limits it to matches older than a timestamp: what the coach knew before the match he is writing about.
 */
import fs from 'node:fs';
import path from 'node:path';
import { root } from './load-model.mjs';

const FILE = path.join(root, 'data/team-memory.json');
const RECENT = 10;
const MIN_PER_SIDE = 3;      /* a win/loss comparison needs at least this many wins and this many losses */
const EFFECT_SHOWN = 0.5;    /* standardised gap (Cohen's d) between wins and losses that counts as a real difference */
const STEADY_CV = 0.25;      /* spread under a quarter of the mean, with no win/loss gap: steady whatever the result */

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };
const round1 = (n) => Math.round(n * 10) / 10;
const ratio = (a, b) => (b ? a / b : 0);

/* Team stats per match, ours and (where it matters) the gap to the opponent. Labels are what the coach reads. */
const STATS = [
  { key: 'shots', he: 'בעיטות', of: (m) => m.ourTotals.shots || 0 },
  { key: 'shotsOn', he: 'בעיטות למסגרת', of: (m) => m.ourTotals.shotsOn || 0 },
  { key: 'conversion', he: 'ניצול מצבים (שערים מתוך בעיטות, באחוזים)', of: (m) => Math.round(ratio(m.gf, m.ourTotals.shots || 0) * 100) },
  { key: 'throughBalls', he: 'כדורי עומק', of: (m) => m.ourTotals.throughBalls || 0 },
  { key: 'secondAssists', he: 'בישולים שניים', of: (m) => m.ourTotals.secondAssists || 0 },
  { key: 'passAcc', he: 'דיוק מסירות (באחוזים)', of: (m) => Math.round(ratio(m.ourTotals.passesmade || 0, m.ourTotals.passattempts || 0) * 100) },
  { key: 'passFwd', he: 'מסירות מוצלחות קדימה', of: (m) => m.ourTotals.passFwdOk || 0 },
  { key: 'wonMid', he: 'זכיות בכדור באמצע המגרש', of: (m) => m.ourTotals.wonMid || 0 },
  { key: 'wonAtt', he: 'זכיות בכדור ליד השער שלהם', of: (m) => m.ourTotals.wonAtt || 0 },
  { key: 'interceptions', he: 'חטיפות', of: (m) => m.ourTotals.interceptions || 0 },
  { key: 'tacklesWon', he: 'תיקולים מוצלחים', of: (m) => m.ourTotals.tacklesWon || 0 },
  { key: 'lost', he: 'איבודים', of: (m) => m.ourTotals.possessionLost || 0, lowIsGood: true },
  { key: 'lostDef', he: 'איבודים ליד השער שלנו', of: (m) => m.ourTotals.lostDef || 0, lowIsGood: true },
  { key: 'lostMidAtt', he: 'איבודים באמצע ובהתקפה', of: (m) => (m.ourTotals.lostMid || 0) + (m.ourTotals.lostAtt || 0), lowIsGood: true },
  { key: 'oppShots', he: 'בעיטות של היריבה', of: (m) => m.oppTotals.shots || 0, lowIsGood: true },
  { key: 'oppThrough', he: 'כדורי עומק של היריבה', of: (m) => m.oppTotals.throughBalls || 0, lowIsGood: true },
];

/** Team performance in one match, apart from the result: the average of our players' ratings without the result bonus. */
export function teamPerformance(HB, m) {
  const pts = m.ourPlayers.map((p) => { const pi = HB.performanceIndex(p, m, { version: HB.CURRENT_RATING_VERSION }); return pi.score - (pi.parts.team || 0); });
  return mean(pts);
}

/** Win or loss, played well or not: the four cases the coach must tell apart. */
function quadrant(result, good) {
  if (result === 'W') return good ? 'ניצחון עם יכולת טובה' : 'ניצחון עם יכולת חלשה';
  if (result === 'L') return good ? 'הפסד עם יכולת טובה' : 'הפסד עם יכולת חלשה';
  return good ? 'תיקו עם יכולת טובה' : 'תיקו עם יכולת חלשה';
}

export function buildTeamMemory(HB, allMatches, before = Infinity) {
  const known = allMatches.filter((m) => m.timestamp < before).sort((a, b) => a.timestamp - b.timestamp);
  if (known.length < 5) return null;
  const perf = known.map((m) => teamPerformance(HB, m));
  const medianPerf = [...perf].sort((a, b) => a - b)[Math.floor(perf.length / 2)];
  const wins = known.filter((m) => m.result === 'W'), losses = known.filter((m) => m.result === 'L');
  const count = (r) => known.filter((m) => m.result === r).length;

  /* Wins against losses, stat by stat. */
  const compare = STATS.map((s) => {
    const w = wins.map(s.of), l = losses.map(s.of), all = known.map(s.of);
    const pooled = Math.sqrt((sd(w) ** 2 + sd(l) ** 2) / 2) || 1;
    return { ...s, inWins: round1(mean(w)), inLosses: round1(mean(l)), all: round1(mean(all)), d: (mean(w) - mean(l)) / pooled, cv: sd(all) / Math.max(mean(all), 1) };
  });
  const enough = wins.length >= MIN_PER_SIDE && losses.length >= MIN_PER_SIDE;
  const side = (s) => ((s.d > 0) !== Boolean(s.lowIsGood) ? 'יותר טוב בניצחונות' : 'יותר טוב בהפסדים, כלומר לא מה שמנצח לנו');
  const separating = enough ? compare.filter((s) => Math.abs(s.d) >= EFFECT_SHOWN).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
    .map((s) => ({ 'נתון': s.he, 'בממוצע בניצחונות': s.inWins, 'בממוצע בהפסדים': s.inLosses, 'כיוון': side(s), key: s.key, dir: Math.sign(s.d) })) : [];
  const steady = compare.filter((s) => s.cv <= STEADY_CV && Math.abs(s.d) < EFFECT_SHOWN).map((s) => `${s.he}: בערך ${s.all} למשחק, בלי קשר לתוצאה`);
  /* Things we do a lot of, without it showing up in the results: high volume, no gap between wins and losses. */
  const volumeNoPayoff = enough ? compare.filter((s) => !s.lowIsGood && Math.abs(s.d) < 0.2 && s.all >= 8 && !['passAcc', 'conversion'].includes(s.key)).map((s) => s.he) : [];

  /* Hypotheses: combinations, each with its sample. They are checks, not conclusions. */
  const med = (s) => { const v = known.map(s.of).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  const S = Object.fromEntries(STATS.map((s) => [s.key, s]));
  const rec = (ms) => ({ 'משחקים': ms.length, 'ניצחונות': ms.filter((m) => m.result === 'W').length, 'שערים שכבשנו בממוצע': round1(mean(ms.map((m) => m.gf))), 'שערים שספגנו בממוצע': round1(mean(ms.map((m) => m.ga))) });
  const split = (test) => ({ yes: known.filter(test), no: known.filter((m) => !test(m)) });
  const hyp = (title, test, yesLabel, noLabel) => { const { yes, no } = split(test); return { 'השערה': title, [yesLabel]: rec(yes), [noLabel]: rec(no) }; };
  const creators = (() => {
    const tb = new Map();
    known.forEach((m) => m.ourPlayers.forEach((p) => tb.set(p.name, (tb.get(p.name) || 0) + (p.throughBalls || 0) + (p.assists || 0))));
    return [...tb.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  })();
  const creatorShare = (m) => { const tot = m.ourTotals.throughBalls + m.ourTotals.assists; const me = m.ourPlayers.find((p) => p.name === creators); return me && tot ? ((me.throughBalls || 0) + (me.assists || 0)) / tot : null; };
  const hypotheses = [
    hyp('זכייה בכדור באמצע וכדורי עומק יחד (חוטפים בקישור ומשחקים קדימה)', (m) => S.wonMid.of(m) >= med(S.wonMid) && S.throughBalls.of(m) >= med(S.throughBalls), 'כששניהם מעל החציון שלנו', 'כשלא'),
    hyp('איבודים באמצע ובהתקפה (מאבדים בזמן בניית ההתקפה)', (m) => S.lostMidAtt.of(m) > med(S.lostMidAtt), 'כשמעל החציון שלנו', 'כשלא'),
    hyp('ניצול מצבים', (m) => S.conversion.of(m) >= med(S.conversion), 'כשמעל החציון שלנו', 'כשמתחת'),
    ...(creators ? [(() => {
      const withShare = known.filter((m) => creatorShare(m) !== null);
      const high = withShare.filter((m) => creatorShare(m) >= 0.4), low = withShare.filter((m) => creatorShare(m) < 0.4);
      return { 'השערה': `תלות ביוצר אחד (${creators}): האם אנחנו מייצרים גם כשהוא פחות מעורב ביצירה`, 'כשהוא עשה 40% ומעלה מהיצירה': rec(high), 'כשהוא עשה פחות': rec(low) };
    })()] : []),
  ];

  /* Last 10 against everything before. */
  const recent = known.slice(-RECENT), earlier = known.slice(0, -RECENT);
  const trend = earlier.length >= 5 ? STATS.flatMap((s) => {
    const a = mean(recent.map(s.of)), b = mean(earlier.map(s.of));
    const moved = Math.abs(a - b) >= 0.25 * Math.max(Math.abs(b), 1);
    if (!moved) return [];
    const better = (a > b) !== Boolean(s.lowIsGood);
    return [`${s.he}: ${round1(a)} ב-${recent.length} האחרונים, מול ${round1(b)} לפני כן (${better ? 'שיפור' : 'נסיגה'})`];
  }) : [];

  return {
    'משחקים שהמאמן מכיר': known.length,
    'מאזן': { 'ניצחונות': count('W'), 'תיקו': count('D'), 'הפסדים': count('L') },
    'שערים בממוצע': { 'כבשנו': round1(mean(known.map((m) => m.gf))), 'ספגנו': round1(mean(known.map((m) => m.ga))) },
    'תוצאה מול יכולת (יכולת לפי דירוג השחקנים בלי בונוס התוצאה, מול החציון שלנו)': Object.fromEntries(
      ['ניצחון עם יכולת טובה', 'ניצחון עם יכולת חלשה', 'הפסד עם יכולת טובה', 'הפסד עם יכולת חלשה', 'תיקו עם יכולת טובה', 'תיקו עם יכולת חלשה']
        .map((q) => [q, known.filter((m, i) => quadrant(m.result, perf[i] >= medianPerf) === q).length])),
    'מה מבדיל בין ניצחונות להפסדים': enough ? separating.map(({ key, dir, ...rest }) => rest) : [`עדיין מעט מדי ניצחונות או הפסדים כדי להשוות (צריך לפחות ${MIN_PER_SIDE} מכל אחד)`],
    'יציב אצלנו בלי קשר לתוצאה': steady,
    'הרבה ממנו, בלי שזה מופיע בתוצאות': volumeNoPayoff,
    'השערות שנבדקו מול הנתונים (קשר, לא הוכחה לסיבה)': hypotheses,
    'מגמה: 10 המשחקים האחרונים מול כל מה שלפניהם': trend.length ? trend : ['אין שינוי ברור או שאין מספיק משחקים קודמים'],
    'זהירות': known.length < 30 ? `מבוסס על ${known.length} משחקים בלבד: התרשמות ראשונית, לא מגמה מוכחת.` : `מבוסס על ${known.length} משחקים.`,
    _findings: separating.map((s) => ({ key: s.key, dir: s.dir, he: s['נתון'] })),
    _perf: { median: medianPerf },
  };
}

/** Where one match stands against what the coach knows about the team. */
export function matchInContext(HB, m, team) {
  if (!team) return null;
  const good = teamPerformance(HB, m) >= team._perf.median;
  const marks = (team._findings || []).map((f) => {
    const s = STATS.find((x) => x.key === f.key);
    const v = s.of(m);
    const wins = team['מה מבדיל בין ניצחונות להפסדים'].find((x) => x['נתון'] === f.he);
    if (!wins || typeof wins !== 'object') return null;
    const nearWins = Math.abs(v - wins['בממוצע בניצחונות']) <= Math.abs(v - wins['בממוצע בהפסדים']);
    return `${f.he}: ${v} במשחק הזה, קרוב יותר ל${nearWins ? 'ניצחונות' : 'הפסדים'} שלנו`;
  }).filter(Boolean);
  return { 'תוצאה מול יכולת במשחק הזה': quadrant(m.result, good), 'המשחק הזה מול מה שמבדיל אצלנו ניצחון מהפסד': marks };
}

/** Learning over time: keeps every finding with when it was first seen and whether newer data confirmed it or turned it around. */
export function updateTeamMemoryFile(team) {
  let prev = { findings: {} };
  /* A missing file is a first run; a broken one stops here, so what the coach learned is not written over (owner, 2026-12-15). */
  if (fs.existsSync(FILE)) {
    try { prev = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { throw new Error(`data/team-memory.json is not valid JSON, nothing written: ${e.message}`); }
  }
  const now = new Date().toISOString();
  const findings = { ...(prev.findings || {}) };
  const current = new Map((team?._findings || []).map((f) => [f.key, f]));
  current.forEach((f, key) => {
    const old = findings[key];
    if (!old) findings[key] = { he: f.he, dir: f.dir, firstSeen: now, lastSeen: now, confirmations: 1, status: 'חדש' };
    else if (old.dir !== f.dir) findings[key] = { ...old, dir: f.dir, lastSeen: now, confirmations: 1, status: 'התהפך: הנתונים החדשים סותרים את מה שחשבנו', flippedAt: now };
    else findings[key] = { ...old, lastSeen: now, confirmations: (old.confirmations || 0) + 1, status: (old.confirmations || 0) + 1 >= 5 ? 'מאושר לאורך זמן' : 'חוזר' };
  });
  Object.entries(findings).forEach(([key, f]) => { if (!current.has(key) && f.status !== 'נחלש: כבר לא מבדיל') findings[key] = { ...f, status: 'נחלש: כבר לא מבדיל', fadedAt: now }; });
  const { _findings, _perf, ...shown } = team || {};
  fs.writeFileSync(FILE, `${JSON.stringify({ updatedAt: now, team: shown, findings }, null, 1)}\n`);
  return findings;
}

/** What the coach has learned so far, from the file: each finding with how long it has held. */
export function learnedFindings() {
  try {
    const f = JSON.parse(fs.readFileSync(FILE, 'utf8')).findings || {};
    return Object.values(f).map((x) => `${x.he}: ${x.dir > 0 ? 'גבוה יותר בניצחונות' : 'נמוך יותר בניצחונות'}. מצב: ${x.status}. נראה לראשונה ${x.firstSeen.slice(0, 10)}, אושר ${x.confirmations} פעמים`);
  } catch { return []; }
}
