/*
 * Missing-match alarm (owner, 2026-12-15: our data must never be lost silently). EA keeps only the last 10 matches of
 * each type, so a long outage during a session can drop matches before we save them. EA's all-time record (wins, losses,
 * draws) counts every match; our archive (data/history.json) should grow by the same number. When EA counted more matches
 * than we saved, the gap is recorded in data/archive-check.json and the run turns red once (exit 1).
 * Runs in update.yml after fetch-data.sh, without packages.
 *   node scripts/archive-check.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (f) => path.join(root, 'data', f);
const FILE = at('archive-check.json');
const readJson = (f) => JSON.parse(fs.readFileSync(at(f), 'utf8'));

const hebrews = readJson('hebrews.json');
const history = readJson('history.json');
const sync = fs.existsSync(at('sync.json')) ? readJson('sync.json') : {};
const o = hebrews.overall?.[0] || {};
const eaGames = ['wins', 'losses', 'ties'].reduce((s, k) => s + (Number(o[k]) || 0), 0);
const saved = ['league', 'playoff', 'friendly'].reduce((s, t) => s + (history[t] || []).length, 0);
if (!eaGames) { console.log('Archive check: no EA record in this pull, skipped.'); process.exit(0); }

/* offset = matches EA counted before our archive began; set once, from the first run. */
const state = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { offset: eaGames - saved, knownMissing: 0, lost: [] };
const missing = eaGames - saved - state.offset;
const failed = sync.failed || [];
/* Only a pull in which EA's record and every match list answered can prove a loss; otherwise the gap may close next run. */
const complete = !['overall_stats.json', 'matches_league.json', 'matches_playoff.json', 'matches_friendly.json'].some((f) => failed.includes(f));
state.checkedAt = new Date().toISOString();
state.eaGames = eaGames;
state.saved = saved;

let newLoss = 0;
if (missing > state.knownMissing && complete) {
  newLoss = missing - state.knownMissing;
  state.lost.push({ at: state.checkedAt, matches: newLoss });
  state.knownMissing = missing;
}
fs.writeFileSync(FILE, `${JSON.stringify(state, null, 2)}\n`);

if (newLoss) {
  console.log(`::error::${newLoss} match(es) were played but are not in our archive: they fell out of EA's last-10 window before a pull saved them.`);
  process.exit(1);
}
if (missing > state.knownMissing) console.log(`::warning::EA counts ${missing - state.knownMissing} match(es) we have not saved yet; this pull was partial, the next one may bring them.`);
console.log(`Archive check: EA ${eaGames} matches, saved ${saved}, before the archive ${state.offset}, lost so far ${state.knownMissing}.`);
