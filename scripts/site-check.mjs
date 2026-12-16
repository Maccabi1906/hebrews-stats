/*
 * Gate before the site is published (update.yml). No packages: update.yml runs without npm ci.
 * Stops the deploy when the code does not parse, a data file cannot be read, a file the page loads is missing,
 * or the rating gives a number that cannot be right. It does not judge the coach's texts.
 *   node scripts/site-check.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadModel, loadMatches, root } from './load-model.mjs';

const problems = [];
const bad = (m) => problems.push(m);
const at = (f) => path.join(root, f);
const read = (f) => fs.readFileSync(at(f), 'utf8');

/* 1. Every script parses. */
const scripts = [...fs.readdirSync(at('js')).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`),
  ...fs.readdirSync(at('scripts')).filter((f) => f.endsWith('.mjs')).map((f) => `scripts/${f}`)];
scripts.forEach((f) => {
  try { execFileSync(process.execPath, ['--check', at(f)], { stdio: 'pipe' }); } catch (e) { bad(`${f} does not parse: ${String(e.stderr || e.message).split('\n').slice(0, 3).join(' ')}`); }
});

/* 2. The data files the page and the coach read are valid. */
const json = {};
['data/hebrews.json', 'data/history.json', 'data/summaries.json', 'data/seasons.json'].forEach((f) => {
  try { json[f] = JSON.parse(read(f)); } catch (e) { bad(`${f} is missing or not valid JSON: ${e.message}`); }
});
['data/opponents.json', 'data/team-memory.json', 'data/coach-memory.json', 'data/sync.json', 'scripts/owner-feedback.json'].forEach((f) => {
  if (!fs.existsSync(at(f))) return;
  try { JSON.parse(read(f)); } catch (e) { bad(`${f} is not valid JSON: ${e.message}`); }
});
[['data/hebrews.js', 'window.HEBREWS_DATA = '], ['data/summaries.js', 'window.HEBREWS_SUMMARIES = ']].forEach(([f, head]) => {
  try {
    const t = read(f).trim();
    if (!t.startsWith(head)) return bad(`${f} does not start with "${head}"`);
    JSON.parse(t.slice(head.length).replace(/;$/, ''));
  } catch (e) { bad(`${f} is missing or broken: ${e.message}`); }
});
const hist = json['data/history.json'];
if (hist) {
  ['league', 'playoff', 'friendly'].forEach((t) => {
    const list = hist[t];
    if (!Array.isArray(list)) return bad(`history.json has no "${t}" list`);
    const ids = list.map((m) => m.matchId);
    if (new Set(ids).size !== ids.length) bad(`history.json "${t}" holds the same match twice`);
  });
}

/* 3. Every local file index.html loads exists. */
try {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:src|href)="([^"#?]+)(?:\?[^"]*)?"/g)].map((m) => m[1])
    .filter((u) => !/^(https?:|data:|mailto:|\/\/)/.test(u) && /\.(js|css|webmanifest|webp|png|svg|ico)$/.test(u));
  [...new Set(refs)].forEach((u) => { if (!fs.existsSync(at(u))) bad(`index.html loads ${u}, which does not exist`); });
} catch (e) { bad(`index.html cannot be read: ${e.message}`); }

/* 4. The rating: every saved player line gets a finite rating between 1 and 10, and its parts add up to its score. */
try {
  const HB = loadModel();
  const matches = loadMatches(HB);
  if (hist && (hist.league.length + hist.playoff.length) > 0 && !matches.length) bad('the model built no league or playoff match from history.json');
  let lines = 0;
  matches.forEach((m) => m.ourPlayers.forEach((p) => {
    if (!(p.secondsPlayed > 0) && p.secondsPlayed !== undefined) return;
    lines += 1;
    const r = HB.performanceIndex(p, m);
    const rating = HB.toRating(r.score, r.version);
    const who = `${p.name || p.playername || '?'} in match ${m.id || m.matchId}`;
    if (!Number.isFinite(r.score)) return bad(`rating score is not a number for ${who}`);
    if (!Number.isFinite(rating) || rating < 1 || rating > 10) bad(`rating ${rating} is outside 1-10 for ${who}`);
    const sum = Object.values(r.parts || {}).reduce((a, b) => a + b, 0);
    if (Math.abs(sum - r.score) > 0.5) bad(`rating parts (${sum.toFixed(1)}) do not add up to the score (${r.score}) for ${who}`);
  }));
  /* The coach's rating lines and the site's must be the same numbers (scripts/rating-lines.mjs, RATING_LINES in js/performance.js). */
  const { RATING_LINES } = await import('./rating-lines.mjs');
  if (JSON.stringify(Object.entries(RATING_LINES).sort()) !== JSON.stringify(Object.entries(HB.RATING_LINES || {}).sort())) bad('the rating lines in scripts/rating-lines.mjs and js/performance.js differ');
  console.log(`Checked ${scripts.length} scripts, ${matches.length} matches, ${lines} player lines.`);
} catch (e) { bad(`the rating model failed to run: ${e.message}`); }

if (problems.length) {
  problems.slice(0, 30).forEach((p) => console.log(`::error::${p}`));
  console.log(`Site check failed: ${problems.length} problem(s). The site is not published; the last good version stays.`);
  process.exit(1);
}
console.log('Site check passed.');
