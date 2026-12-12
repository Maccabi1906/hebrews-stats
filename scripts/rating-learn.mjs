/*
 * What the saved matches say about each role, used to choose the rating's weights. Writes docs/rating-learning.md.
 * It looks for patterns in a small sample (a few dozen lines per role); it informs hand-chosen weights, it does not fit them.
 *   node scripts/rating-learn.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadModel, loadMatches, root } from './load-model.mjs';

const HB = loadModel();
const matches = loadMatches(HB);
const lines = matches.flatMap((m) => m.ourPlayers.filter((p) => p.secondsPlayed > 1500).map((p) => ({ p, m, role: HB.roleOf(p) })));
const out = [];
const say = (s = '') => out.push(s);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const f1 = (n) => (Number.isFinite(n) ? n.toFixed(1) : 'n/a');
const f2 = (n) => (Number.isFinite(n) ? n.toFixed(2) : 'n/a');
const pearson = (x, y) => { const mx = mean(x), my = mean(y); let a = 0, b = 0, c = 0; x.forEach((v, i) => { a += (v - mx) * (y[i] - my); b += (v - mx) ** 2; c += (y[i] - my) ** 2; }); return a / Math.sqrt(b * c); };
const slope = (x, y) => { const mx = mean(x), my = mean(y); let a = 0, b = 0; x.forEach((v, i) => { a += (v - mx) * (y[i] - my); b += (v - mx) ** 2; }); return a / b; };
const per90 = (p, k) => (p[k] || 0) / (p.secondsPlayed / 5400);
const KEYS = [['goals', 'goals'], ['assists', 'assists'], ['throughBalls', 'through balls'], ['shotsOn', 'shots on target'], ['passFwdOk', 'forward passes'], ['passBackOk', 'backward passes'], ['passSideOk', 'sideways passes'], ['passLongOk', 'long passes'],
  ['tacklesWon', 'tackles won'], ['interceptions', 'interceptions'], ['possessionWon', 'possession won'], ['possessionLost', 'possession lost'], ['lostAtt', 'losses attacking third'], ['beats', 'players beaten'], ['dribbles', 'dribble touches']];

say('# What the saved matches say, by role');
say();
say(`Sample: ${matches.length} matches, ${lines.length} lines of 25+ minutes. Only forwards and midfielders exist in the data (EA lists the club's players in those two groups, plus a rare keeper label), so nothing here covers defenders or goalkeepers. With a sample this small these are directions, not measurements.`);
say();
['forward', 'midfielder'].forEach((role) => {
  const g = lines.filter((l) => l.role === role);
  const gd = g.map((l) => l.m.gf - l.m.ga), lost = g.map((l) => per90(l.p, 'possessionLost'));
  say(`## ${role} (${g.length} lines)`);
  say('| Action per 90 minutes | Typical (mean) | Link with the team\'s goal difference in that match (Pearson) | Link with possession lost |');
  say('|---|---|---|---|');
  KEYS.forEach(([k, label]) => { const v = g.map((l) => per90(l.p, k)); say(`| ${label} | ${f1(mean(v))} | ${f2(pearson(v, gd))} | ${f2(pearson(v, lost))} |`); });
  const cre = g.map((l) => (per90(l.p, 'throughBalls') + per90(l.p, 'assists') + per90(l.p, 'secondAssists')));
  const midAtt = g.map((l) => ((l.p.lostMid || 0) + (l.p.lostAtt || 0)) / (l.p.secondsPlayed / 5400));
  say(`- Do creators lose more balls? Extra mid/attacking-third losses per creative action (through ball, assist, second assist): ${f2(slope(cre, midAtt))}.`);
  const med = [...cre].sort((a, b) => a - b)[Math.floor(cre.length / 2)];
  const hi = g.filter((_, i) => cre[i] >= med), lo = g.filter((_, i) => cre[i] < med);
  say(`- More creative half: team goal difference ${f2(mean(hi.map((l) => l.m.gf - l.m.ga)))}, losses per 90 ${f1(mean(hi.map((l) => per90(l.p, 'possessionLost'))))}. Less creative half: ${f2(mean(lo.map((l) => l.m.gf - l.m.ga)))}, ${f1(mean(lo.map((l) => per90(l.p, 'possessionLost'))))}.`);
  say();
});
say('## Conclusions used for the rating (version 4)');
say('1. **Pass volume is not rewarded for its own sake.** Successful passes in total, and backward and sideways passes in particular, are linked with a lower team goal difference (forwards: about -0.4 to -0.5), forward passes are about neutral. Pass credit now depends on direction: 0.3 for a forward pass, 0.1 for a backward or sideways one (it was 0.2 for all). The average credit stays about the same (4.46 to 4.58 points per line): the change moves credit towards players who move the ball forward.');
say('2. **Losses really cost the team.** Possession lost is linked with a lower goal difference in both roles (about -0.45 forwards, -0.35 midfielders), so the loss weights stay.');
say('3. **Creative risk exists only for midfielders.** A midfielder loses about 0.15 more mid/attacking-third balls per creative action. A forward does not (his losses do not rise with creativity, and the more creative half loses fewer balls). So only midfielders get a small allowance, for that many mid/attacking-third losses; own-third losses never get one.');
say('4. **Creating pays off for the result.** The more creative half of the lines has the higher team goal difference in both roles, which supports the weight on through balls and assists.');
say('5. **Not changed for lack of evidence:** the weights for defenders and goalkeepers (no such lines), the credit for "players beaten" (it is linked with a lower goal difference for forwards, but on 26 lines), and anything about location, chance quality or pass type beyond direction, which EA does not give.');
fs.writeFileSync(path.join(root, 'docs/rating-learning.md'), `${out.join('\n')}\n`);
console.log(out.join('\n'));
