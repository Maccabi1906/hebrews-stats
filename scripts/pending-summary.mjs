/*
 * Prints "yes" when something still needs a summary: a finished block of 10 matches, or a match newer
 * than where the per-match summaries started. Otherwise "no". Needs no packages, so the hourly job can
 * run it before deciding to start the summary job.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadModel, loadMatches, root } from './load-model.mjs';

const FIRST_MATCHES = 5; /* keep in step with summary.mjs */

const HB = loadModel();
const matches = loadMatches(HB);
let store = {};
try {
  store = JSON.parse(fs.readFileSync(path.join(root, 'data/summaries.json'), 'utf8'));
} catch {
  /* no summaries yet: everything is pending */
}
const blocks = store.blocks || {};
const done = store.matches || {};
const newestFirst = [...matches].sort((a, b) => b.timestamp - a.timestamp);
const since = store.matchesSince ?? newestFirst[Math.min(FIRST_MATCHES, newestFirst.length) - 1]?.timestamp ?? Infinity;

const blockPending = HB.buildBlocks(matches).some((b) => b.complete && !blocks[b.key]);
const matchPending = newestFirst.some((m) => m.timestamp >= since && !done[m.id]);
console.log(blockPending || matchPending ? 'yes' : 'no');
