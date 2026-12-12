/*
 * Validity checks for our own rating: how much it agrees with outside signals, how much of it comes from each part, and how
 * much the player ranking moves when the weights move. It does NOT prove the rating is "right": there is no ground truth for
 * a player's value here, and EA's rating is only another model. Run it again as matches pile up:
 *   node scripts/rating-validity.mjs            (prints a report and writes docs/rating-validity.md)
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadModel, loadMatches, root } from './load-model.mjs';

const HB = loadModel();
const matches = loadMatches(HB);
const WEIGHTS = HB.PERF_WEIGHTS; /* same array the rating reads, so changing an entry here changes the rating */
const F = HB.RATING_V2.FACTOR;
const rating = (m, p, opts = { version: HB.CURRENT_RATING_VERSION }) => HB.performanceIndex(p, m, opts);

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const pearson = (xs, ys) => {
  const mx = mean(xs), my = mean(ys);
  let sxy = 0, sxx = 0, syy = 0;
  xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; syy += (ys[i] - my) ** 2; });
  return sxy / Math.sqrt(sxx * syy);
};
const ranks = (a) => { const o = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]); const r = Array(a.length); o.forEach(([, i], k) => { r[i] = k; }); return r; };
const spearman = (xs, ys) => pearson(ranks(xs), ranks(ys));
const f2 = (n) => (Number.isFinite(n) ? n.toFixed(2) : 'n/a');
const lines = matches.flatMap((m) => m.ourPlayers.map((p) => ({ m, p, role: HB.roleOf(p) })));
const out = [];
const say = (s = '') => { out.push(s); };

/** Player ranking by average score over all matches, with the current weights. */
const playerRanking = (score) => {
  const by = new Map();
  lines.forEach((l) => by.set(l.p.name, [...(by.get(l.p.name) || []), score(l)]));
  return [...by.entries()].map(([name, v]) => ({ name, avg: mean(v), n: v.length })).sort((a, b) => b.avg - a.avg);
};
const base = (l) => rating(l.m, l.p).score;
const baseRank = playerRanking(base);

say('# Rating validity report');
say();
say(`Data: ${matches.length} matches (league and playoff), ${lines.length} player lines, ${baseRank.length} players. Every number below comes from this small sample, so it is a first look and not a proof.`);
say(`The sample is not "hundreds of matches": it grows by itself as matches are saved, and this report can be run again at any time.`);
say();

say('## 1. Agreement with outside signals (convergent validity)');
say('EA\'s match rating is another model, not the truth, so agreement means "points the same way", not "is correct".');
const ea = lines.map((l) => l.p.rating), ours = lines.map(base);
say(`- Our rating vs EA's match rating, all lines: Pearson ${f2(pearson(ours, ea))}, Spearman ${f2(spearman(ours, ea))}.`);
['forward', 'midfielder', 'defender'].forEach((r) => {
  const g = lines.filter((l) => l.role === r);
  if (g.length >= 8) say(`- ${r}: n=${g.length}, Pearson vs EA ${f2(pearson(g.map(base), g.map((l) => l.p.rating)))}.`);
});
const involve = lines.map((l) => (l.p.goals || 0) + (l.p.assists || 0));
say(`- Our rating vs goals+assists in the match: Pearson ${f2(pearson(ours, involve))} (this partly follows from the weights, so it is expected to be positive).`);
const winFlag = lines.map((l) => (l.m.result === 'W' ? 1 : 0));
say(`- Our rating vs the team winning: Pearson ${f2(pearson(ours, winFlag))}. A high value here is a warning sign, not a good sign: it would mean the result, not the player, drives the rating (see 2).`);
say();

say('## 2. Win bonus: can it lift a weak player?');
const bonus = (m) => (m.result === 'W' ? HB.PERF_BONUS.WIN_BONUS : m.result === 'D' ? HB.PERF_BONUS.DRAW_BONUS : 0) * F;
const toR = HB.toRating;
const noBonus = (l) => base(l) - bonus(l.m);
const actionRank = lines.map(noBonus);
const q = [...actionRank].sort((a, b) => a - b)[Math.floor(lines.length * 0.25)];
const weak = lines.filter((l) => noBonus(l) <= q);
const weakWin = weak.filter((l) => l.m.result === 'W'), weakLoss = weak.filter((l) => l.m.result === 'L');
say(`- The win bonus is worth ${f2(HB.PERF_BONUS.WIN_BONUS * F * (9 / 22))} rating points (a draw ${f2(HB.PERF_BONUS.DRAW_BONUS * F * (9 / 22))}).`);
say(`- Weakest quarter of lines by their own actions (no bonus): ${weak.length} lines, ${weakWin.length} of them in wins. Their average rating in wins is ${f2(mean(weakWin.map((l) => toR(base(l)))))} and in losses ${f2(mean(weakLoss.map((l) => toR(base(l)))))}; without the bonus it would be ${f2(mean(weakWin.map((l) => toR(noBonus(l)))))} in wins.`);
say(`- Spearman of the player ranking with vs without the bonus: ${f2(spearman(baseRank.map((r) => r.avg), baseRank.map((r) => playerRanking(noBonus).find((x) => x.name === r.name).avg)))}.`);
say(`- Reading: the bonus is small next to the actions, but it is the same for everyone on the team, so it cannot reorder teammates in one match; it only moves a player between matches (a win vs a loss).`);
say();

say('## 3. Does the rating reward simple passes?');
const passShare = lines.map((l) => { const parts = HB.performanceIndex(l.p, l.m, { version: HB.CURRENT_RATING_VERSION }).parts; return parts.passing / Math.max(Math.abs(base(l)), 1); });
say(`- Successful passes are worth ${WEIGHTS.find(([k]) => k === 'passOk')[1]} each, failed ${WEIGHTS.find(([k]) => k === 'passFail')[1]}, a through ball ${WEIGHTS.find(([k]) => k === 'throughBalls')[1]}.`);
const volume = lines.map((l) => l.p.passesmade || 0);
say(`- Pass volume vs rating: Pearson ${f2(pearson(volume, ours))}. Average share of the score coming from the passing group: ${f2(mean(passShare) * 100)}%.`);
const idle = lines.filter((l) => (l.p.passesmade || 0) >= mean(volume) && (l.p.goals || 0) + (l.p.assists || 0) + (l.p.throughBalls || 0) === 0);
say(`- Lines with above-average passes but no goal, assist or through ball: ${idle.length}; their average rating is ${f2(mean(idle.map((l) => toR(base(l)))))} against ${f2(mean(lines.map((l) => toR(base(l)))))} for all lines. EA does not tell us whether a pass was safe or valuable, so a recycled pass and a good pass look the same; the failed-pass penalty is the only correction.`);
say();

say('## 4. A player who creates chances but gets no assist');
const creators = lines.filter((l) => (l.p.throughBalls || 0) >= 4 && (l.p.assists || 0) === 0);
const assisters = lines.filter((l) => (l.p.assists || 0) >= 1);
say(`- Lines with 4+ through balls and no assist: ${creators.length}, average rating ${f2(mean(creators.map((l) => toR(base(l)))))}. Lines with an assist: ${assisters.length}, average ${f2(mean(assisters.map((l) => toR(base(l)))))}.`);
say('- The model credits what EA counts (assists, second assists, through balls, shots). EA has no "key pass" or "chance created" field, so a good pass that the striker wastes earns no assist and no credit beyond the pass itself. This is a limit of the data, not something a weight can fix.');
say();

say('## 5. Is a goal worth the same for every role?');
const goalsPts = (l) => (l.p.goals || 0) * WEIGHTS.find(([k]) => k === 'goals')[1];
['forward', 'midfielder', 'defender'].forEach((r) => {
  const g = lines.filter((l) => l.role === r);
  if (g.length) say(`- ${r}: ${g.length} lines, ${f2(mean(g.map((l) => l.p.goals || 0)))} goals per match; goals are ${f2(mean(g.map(goalsPts)) / Math.max(mean(g.map((l) => HB.performanceIndex(l.p, l.m, { version: 1 }).score)), 1) * 100)}% of the average score.`);
});
say('- Right now a goal is worth 4 points in every role, and the role weights scale the attack group, goals included. Whether a defender\'s goal should count more than a striker\'s (it is rarer) is a judgement the data cannot answer; it is a choice to be made by the owner.');
say();

say('## 5b. Can a player with no goal or assist still rate high? (by role)');
['forward', 'midfielder', 'defender'].forEach((r) => {
  const g = lines.filter((l) => l.role === r);
  if (!g.length) return;
  const quiet = g.filter((l) => (l.p.goals || 0) + (l.p.assists || 0) === 0);
  const high = (arr) => arr.filter((l) => toR(base(l)) >= 7.5).length;
  say(`- ${r}: ${g.length} lines; ${quiet.length} with no goal or assist, average rating ${f2(mean(quiet.map((l) => toR(base(l)))))} (all lines ${f2(mean(g.map((l) => toR(base(l)))))}); ${high(quiet)} of the quiet ones reach 7.5 or more, ${high(g.filter((l) => !quiet.includes(l)))} of ${g.length - quiet.length} scorers/assisters do.`);
});
say('- There are no defenders in the saved matches (EA lists the club\'s players as forward or midfielder), so the defender weights (defending x1.3) have not been tested on real data at all.');
say();

say('## 6. Sensitivity to the weights');
const setW = (mult) => WEIGHTS.forEach((w, i) => { w[1] = w.base * mult[i]; });
WEIGHTS.forEach((w) => { w.base = w[1]; });
const runs = 500;
let sameTop = 0; const rhos = []; const lineRhos = [];
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
for (let i = 0; i < runs; i++) {
  setW(WEIGHTS.map(() => 0.75 + rnd() * 0.5));
  const rk = playerRanking(base);
  if (rk[0].name === baseRank[0].name) sameTop++;
  rhos.push(spearman(baseRank.map((r) => r.avg), baseRank.map((r) => rk.find((x) => x.name === r.name).avg)));
  lineRhos.push(spearman(ours, lines.map(base)));
}
setW(WEIGHTS.map(() => 1));
say(`- Every weight randomly moved by up to ±25%, ${runs} times: the same player stays first in ${Math.round((sameTop / runs) * 100)}% of runs; the player ranking keeps a Spearman of ${f2(mean(rhos))} on average (worst ${f2(Math.min(...rhos))}); the order of single player-matches keeps ${f2(mean(lineRhos))} (worst ${f2(Math.min(...lineRhos))}).`);
say('- Taking one weight at a time out entirely (the ranking of players by their average, Spearman vs now):');
const rows = WEIGHTS.map((w, i) => {
  setW(WEIGHTS.map((_, j) => (i === j ? 0 : 1)));
  const rk = playerRanking(base);
  const r = spearman(baseRank.map((x) => x.avg), baseRank.map((x) => rk.find((y) => y.name === x.name).avg));
  const lr = spearman(ours, lines.map(base));
  return { key: w[0], r, lr };
});
setW(WEIGHTS.map(() => 1));
rows.sort((a, b) => a.lr - b.lr).slice(0, 8).forEach((x) => say(`  - without "${x.key}": players ${f2(x.r)}, single matches ${f2(x.lr)}`));
say('  (the lowest values are the weights the rating leans on most).');
say();

say('## 7. What this does not show');
say('- No comparison with human coaches: nobody has rated these player-matches by hand. That is the one test that would say whether the model agrees with football judgement. A sample of 30-40 player-matches, rated 1-10 by a coach before seeing our number, would let us measure it (Spearman against our rating).');
say('- The weights are chosen by hand and the role weights are an estimate; the sensitivity above says how much the answer depends on them, not whether they are right.');
say('- The sample is small, so every figure here has wide error bars.');

fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs/rating-validity.md'), `${out.join('\n')}\n`);
console.log(out.join('\n'));
