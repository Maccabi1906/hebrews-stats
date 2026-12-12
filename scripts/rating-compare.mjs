/*
 * Compares two rating versions on every saved line: what changed, what did not, and who moves. Usage:
 *   node scripts/rating-compare.mjs 3 4     (writes docs/rating-v3-vs-v4.md)
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadModel, loadMatches, root } from './load-model.mjs';

const A = Number(process.argv[2] || 3), B = Number(process.argv[3] || 4);
const HB = loadModel();
const matches = loadMatches(HB).sort((a, b) => b.timestamp - a.timestamp);
const out = [];
const say = (s = '') => out.push(s);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const f2 = (n) => (Number.isFinite(n) ? n.toFixed(2) : 'n/a');
const pearson = (xs, ys) => { const mx = mean(xs), my = mean(ys); let a = 0, b = 0, c = 0; xs.forEach((x, i) => { a += (x - mx) * (ys[i] - my); b += (x - mx) ** 2; c += (ys[i] - my) ** 2; }); return a / Math.sqrt(b * c); };
const lines = matches.flatMap((m) => m.ourPlayers.map((p) => ({ m, p, role: HB.roleOf(p), a: HB.performanceIndex(p, m, { version: A }), b: HB.performanceIndex(p, m, { version: B }), cur: HB.performanceIndex(p, m) })));
const Ra = (l) => HB.toRating(l.a.score), Rb = (l) => HB.toRating(l.b.score);

say(`# Rating version ${B} vs version ${A}`);
say();
say(`Data: ${matches.length} matches, ${lines.length} player lines. ${HB.RATING_VERSIONS.map((v) => `v${v.version} from ${v.from ? new Date(v.from * 1000).toISOString() : 'the start'}: ${v.note}`).join('. ')}.`);
say();
say('## What changed and what did not (per part of the rating, in points, per line)');
const groups = Object.keys(lines[0].a.parts);
['forward', 'midfielder', 'defender', 'goalkeeper'].forEach((role) => {
  const g = lines.filter((l) => l.role === role);
  if (!g.length) return;
  say(`- ${role} (${g.length} lines): ${groups.map((k) => { const d = mean(g.map((l) => l.b.parts[k] - l.a.parts[k])); return Math.abs(d) < 0.005 ? null : `${k} ${d >= 0 ? '+' : ''}${f2(d)}`; }).filter(Boolean).join(', ') || 'no change in any part'}.`);
});
const unchanged = ['attack', 'defense', 'discipline', 'position', 'team'];
say(`- Lines where attack, defense, discipline, position or team differ between v${A} and v${B}: ${lines.filter((l) => unchanged.some((k) => l.a.parts[k] !== l.b.parts[k])).length} (must be 0).`);
say(`- Forward lines where the possession part differs: ${lines.filter((l) => l.role === 'forward' && l.a.parts.possession !== l.b.parts.possession).length} (must be 0: forwards get no creative-risk allowance, because in the saved matches their losses do not rise with creativity).`);
say(`- Average pass credit per line: v${A} ${f2(mean(lines.map((l) => l.a.parts.passing)))}, v${B} ${f2(mean(lines.map((l) => l.b.parts.passing)))} points: the pass change moves credit between players, it does not raise the level.`);
say(`- Versions in use now: ${[1, 2, 3, 4].map((v) => `v${v}: ${lines.filter((l) => l.cur.version === v).length} lines`).join(', ')}.`);
say();
say('## Effect');
['forward', 'midfielder'].forEach((role) => {
  const g = lines.filter((l) => l.role === role);
  say(`- ${role} average rating: v${A} ${f2(mean(g.map(Ra)))}, v${B} ${f2(mean(g.map(Rb)))}; Pearson with EA match rating v${A} ${f2(pearson(g.map(Ra), g.map((l) => l.p.rating)))}, v${B} ${f2(pearson(g.map(Rb), g.map((l) => l.p.rating)))}.`);
});
const d = lines.map((l) => Rb(l) - Ra(l));
say(`- Change per line: smallest ${f2(Math.min(...d))}, largest ${f2(Math.max(...d))}; rise ${d.filter((x) => x > 0.05).length}, fall ${d.filter((x) => x < -0.05).length}, unchanged ${d.filter((x) => Math.abs(x) <= 0.05).length}.`);
say();
say('| Player | Lines | Average v' + A + ' | Average v' + B + ' | Change |');
say('|---|---|---|---|---|');
[...new Set(lines.map((l) => l.p.name))].map((n) => { const g = lines.filter((l) => l.p.name === n); return { n, k: g.length, a: mean(g.map(Ra)), b: mean(g.map(Rb)) }; }).sort((x, y) => y.b - x.b)
  .forEach((r) => say(`| ${r.n} | ${r.k} | ${f2(r.a)} | ${f2(r.b)} | ${r.b - r.a >= 0 ? '+' : ''}${f2(r.b - r.a)} |`));
fs.writeFileSync(path.join(root, `docs/rating-v${A}-vs-v${B}.md`), `${out.join('\n')}\n`);
console.log(out.join('\n'));
