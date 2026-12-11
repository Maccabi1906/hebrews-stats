/*
 * Prints "yes" when a finished block of 10 matches has no summary yet, otherwise "no".
 * Needs no packages, so the hourly job can run it before deciding to start the summary job.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadModel, loadMatches, root } from './load-model.mjs';

const HB = loadModel();
const complete = HB.buildBlocks(loadMatches(HB)).filter((b) => b.complete);
let done = {};
try {
  done = JSON.parse(fs.readFileSync(path.join(root, 'data/summaries.json'), 'utf8')).blocks || {};
} catch {
  /* no summaries yet: every complete block is pending */
}
console.log(complete.some((b) => !done[b.key]) ? 'yes' : 'no');
