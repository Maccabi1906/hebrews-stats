/*
 * Compares rating version 2 with version 3 on every saved line, to show exactly what version 3 changes (midfielders only)
 * and what it leaves alone. Writes docs/rating-v3-test.md. Re-run any time: node scripts/rating-v3-test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadModel, loadMatches, root } from './load-model.mjs';

const HB = loadModel();
const matches = loadMatches(HB).sort((a, b) => b.timestamp - a.timestamp);
const out = [];
const say = (s = '') => out.push(s);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const f1 = (n) => (Number.isFinite(n) ? n.toFixed(1) : 'n/a');
const f2 = (n) => (Number.isFinite(n) ? n.toFixed(2) : 'n/a');
const pearson = (xs, ys) => { const mx = mean(xs), my = mean(ys); let a = 0, b = 0, c = 0; xs.forEach((x, i) => { a += (x - mx) * (ys[i] - my); b += (x - mx) ** 2; c += (ys[i] - my) ** 2; }); return a / Math.sqrt(b * c); };
const day = (ts) => new Date(ts * 1000).toISOString().slice(0, 10);

const lines = matches.flatMap((m) => m.ourPlayers.map((p) => ({ m, p, role: HB.roleOf(p), v2: HB.performanceIndex(p, m, { version: 2 }), v3: HB.performanceIndex(p, m, { version: 3 }), cur: HB.performanceIndex(p, m) })));
const R2 = (l) => HB.toRating(l.v2.score), R3 = (l) => HB.toRating(l.v3.score);

say('# Rating version 3 vs version 2: test before release');
say();
say(`Data: ${matches.length} matches, ${lines.length} player lines. Versions: ${HB.RATING_VERSIONS.map((v) => `v${v.version} from ${v.from ? new Date(v.from * 1000).toISOString() : 'the start'} (${v.note})`).join('; ')}.`);
say();

say('## 1. What changed in the engine, and what did not');
const W = HB.ROLE_WEIGHTS_BY_VERSION;
const diffs = [];
Object.keys(W[2]).forEach((role) => Object.keys(W[2][role]).forEach((g) => { if (W[2][role][g] !== W[3][role][g]) diffs.push(`${role}.${g}: ${W[2][role][g]} -> ${W[3][role][g]}`); }));
say(`- Role weights that differ between v2 and v3: ${diffs.join('; ') || 'none'}. Forward, defender and goalkeeper weights are identical.`);
const nonMid = lines.filter((l) => l.role !== 'midfielder');
say(`- Lines that are not midfielders: ${nonMid.length}; score or any part different between v2 and v3: ${nonMid.filter((l) => l.v2.score !== l.v3.score || JSON.stringify(l.v2.parts) !== JSON.stringify(l.v3.parts)).length} (must be 0).`);
const mids = lines.filter((l) => l.role === 'midfielder');
const otherParts = ['attack', 'possession', 'position', 'discipline', 'team'];
say(`- Midfielder lines: ${mids.length}. Parts other than passing and defense that differ (${otherParts.join(', ')}): ${mids.filter((l) => otherParts.some((g) => l.v2.parts[g] !== l.v3.parts[g])).length} (must be 0).`);
say('- The point weights per action (goal 4, assist 3, pass 0.2 and so on), the win bonus, the scale (19 points = 10) and the out-of-position rule are untouched: this version only multiplies two groups for midfielders.');
say(`- Matches already saved keep the version of their date: lines rated with v1 ${lines.filter((l) => l.cur.version === 1).length}, v2 ${lines.filter((l) => l.cur.version === 2).length}, v3 ${lines.filter((l) => l.cur.version === 3).length} (v3 covers the 10 newest matches at the time of the change and every match after them; older matches stay on v1).`);
say();

say('## 2. Effect on the midfielder lines (v2 vs v3, as if v3 had always applied)');
const quiet = mids.filter((l) => (l.p.goals || 0) + (l.p.assists || 0) === 0), active = mids.filter((l) => !quiet.includes(l));
const fw = lines.filter((l) => l.role === 'forward');
const stat = (label, f) => say(`- ${label}: v2 ${f(R2)}, v3 ${f(R3)}`);
stat('midfielder average rating', (r) => f2(mean(mids.map(r))));
stat(`midfielders with no goal or assist (${quiet.length})`, (r) => f2(mean(quiet.map(r))));
stat(`midfielders with a goal or assist (${active.length})`, (r) => f2(mean(active.map(r))));
stat('quiet midfielder lines rated 7.5 or more', (r) => `${quiet.filter((l) => r(l) >= 7.5).length}/${quiet.length}`);
stat('midfielder lines rated 10', (r) => `${mids.filter((l) => r(l) >= 9.95).length}/${mids.length}`);
stat('Pearson with EA match rating (midfielders)', (r) => f2(pearson(mids.map(r), mids.map((l) => l.p.rating))));
say(`- Forward average (unchanged): ${f2(mean(fw.map(R2)))}. Midfielder average moves from ${f2(mean(mids.map(R2)))} to ${f2(mean(mids.map(R3)))}.`);
const deltas = mids.map((l) => R3(l) - R2(l));
say(`- Change per midfielder line: average ${f2(mean(deltas))}, smallest ${f2(Math.min(...deltas))}, largest ${f2(Math.max(...deltas))}; lines that rise ${deltas.filter((d) => d > 0.05).length}, fall ${deltas.filter((d) => d < -0.05).length}, unchanged ${deltas.filter((d) => Math.abs(d) <= 0.05).length}.`);
say();

say('## 3. Effect per player (all lines, rating v2 -> v3)');
const names = [...new Set(lines.map((l) => l.p.name))];
const rows = names.map((n) => { const g = lines.filter((l) => l.p.name === n); const gm = g.filter((l) => l.role === 'midfielder'); return { n, games: g.length, mids: gm.length, a: mean(g.map(R2)), b: mean(g.map(R3)) }; });
const rank = (key) => [...rows].sort((x, y) => y[key] - x[key]).map((r) => r.n);
const r2 = rank('a'), r3 = rank('b');
say('| Player | Lines (as midfielder) | Average v2 | Average v3 | Change | Rank v2 | Rank v3 |');
say('|---|---|---|---|---|---|---|');
rows.sort((x, y) => y.b - x.b).forEach((r) => say(`| ${r.n} | ${r.games} (${r.mids}) | ${f2(r.a)} | ${f2(r.b)} | ${r.b - r.a >= 0 ? '+' : ''}${f2(r.b - r.a)} | ${r2.indexOf(r.n) + 1} | ${r3.indexOf(r.n) + 1} |`));
say();

say('## 4. GARZEN1312, line by line');
say('| Date | Opponent | Role | v2 | v3 | Change | Tackles+interceptions | Goals+assists |');
say('|---|---|---|---|---|---|---|---|');
lines.filter((l) => l.p.name === 'GARZEN1312').sort((a, b) => b.m.timestamp - a.m.timestamp).forEach((l) => say(`| ${day(l.m.timestamp)} | ${l.m.opponent.name} | ${l.role} | ${f1(R2(l))} | ${f1(R3(l))} | ${R3(l) - R2(l) >= 0 ? '+' : ''}${f1(R3(l) - R2(l))} | ${(l.v2.parts && ((l.p.tacklesWon || 0) + (l.p.interceptions || 0)))} | ${(l.p.goals || 0) + (l.p.assists || 0)} |`));
say();

say(`## 5. All ${mids.length} midfielder lines`);
say('| Date | Opponent | Player | v2 | v3 | Change | Goals+assists | EA rating |');
say('|---|---|---|---|---|---|---|---|');
mids.sort((a, b) => b.m.timestamp - a.m.timestamp).forEach((l) => say(`| ${day(l.m.timestamp)} | ${l.m.opponent.name} | ${l.p.name} | ${f1(R2(l))} | ${f1(R3(l))} | ${R3(l) - R2(l) >= 0 ? '+' : ''}${f1(R3(l) - R2(l))} | ${(l.p.goals || 0) + (l.p.assists || 0)} | ${f1(l.p.rating)} |`));
say();

say('## 6. How to read this');
say('- Version 3 raises every midfielder a little, and raises most those who pass a lot and defend a lot. It does not touch forwards, so forwards and midfielders now average about the same.');
say('- It does not close the gap between a midfielder who scored or assisted and one who did not: that gap comes from the points for goals and assists, not from the role weights.');
say('- It is a hand-chosen weight on a small sample (6 players, no defenders). Whether it is "more true" has to be judged against football judgement, not against these numbers.');

fs.writeFileSync(path.join(root, 'docs/rating-v3-test.md'), `${out.join('\n')}\n`);
console.log(out.join('\n'));
