/* Loads the page's own scripts into a sandbox so Node computes exactly what the page shows. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = ['js/util.js', 'js/events.js', 'js/model.js', 'js/performance.js', 'js/goal-weeks.js'];

export function loadModel() {
  /* Opponent strength is read by model.js from window.HEBREWS_OPPONENTS, as on the page. */
  let opponents = {};
  try { opponents = JSON.parse(fs.readFileSync(path.join(root, 'data/opponents.json'), 'utf8')); } catch { /* none yet */ }
  const window = { HEBREWS_OPPONENTS: opponents };
  const context = vm.createContext({ window, document: undefined, console, Intl, Date, Math });
  SCRIPTS.forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), context, { filename: f }));
  return window.HB;
}

export function loadMatches(HB) {
  const history = JSON.parse(fs.readFileSync(path.join(root, 'data/history.json'), 'utf8'));
  /* Summaries and ratings use league and playoff matches only; friendlies are left out. */
  return HB.competitive(HB.buildMatches({ history, clubId: 482660 }));
}

export { root };
