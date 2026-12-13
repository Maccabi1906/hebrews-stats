/*
 * Opponent strength for each saved match: the opponent's EA skill rating and league, kept from the first time we see the club
 * (we fetch every few minutes, so that is close to the time of the match), with our own skill rating at the same moment.
 * EA answers one club per request. Writes data/opponents.json; a failure leaves the old file as it is.
 *   node scripts/fetch-opponents.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(root, 'data/opponents.json');
const BASE = 'https://proclubs.ea.com/api/fc';
const PLATFORM = 'common-gen5';
const CLUB_ID = '482660';
const MAX_PER_RUN = 30; /* new opponents fetched per run; the rest wait for the next run */
const HEADERS = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json', 'Accept-Language': '*' };
const read = (f, fallback) => { try { return JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8')); } catch { return fallback; } };
const get = async (q) => { const r = await fetch(`${BASE}/${q}`, { headers: HEADERS }); if (!r.ok) throw new Error(`HTTP ${r.status} for ${q.split('?')[0]}`); return r.json(); };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const known = read('opponents.json', {});
const history = read('history.json', {});
const opponents = new Map();
Object.values(history).flat().forEach((m) => Object.entries(m.clubs || {}).forEach(([id, c]) => { if (id !== CLUB_ID) opponents.set(id, c.details?.name || id); }));
const ours = await get(`clubs/overallStats?platform=${PLATFORM}&clubIds=${CLUB_ID}`).then((d) => Number(d[0]?.skillRating) || null).catch(() => null);

let added = 0, failed = 0;
for (const [id, name] of opponents) {
  if (known[id] || added + failed >= MAX_PER_RUN) continue;
  try {
    const stats = (await get(`clubs/overallStats?platform=${PLATFORM}&clubIds=${id}`))[0] || {};
    const season = await get(`currentSeasonLeaderboard/search?platform=${PLATFORM}&clubName=${encodeURIComponent(name)}`).catch(() => []);
    const entry = (Array.isArray(season) ? season : []).find((c) => String(c.clubId) === id);
    known[id] = {
      name, skillRating: Number(stats.skillRating) || null, bestDivision: Number(stats.bestDivision) || null,
      currentDivision: entry ? Number(entry.currentDivision) || null : null, ourSkillRating: ours, fetchedAt: new Date().toISOString(),
    };
    added += 1;
  } catch (e) { failed += 1; console.error(`Opponent ${id}: ${e.message}`); }
  await sleep(400);
}
if (added || !fs.existsSync(FILE.replace(/\.json$/, '.js'))) {
  fs.writeFileSync(FILE, `${JSON.stringify(known, null, 1)}\n`);
  fs.writeFileSync(FILE.replace(/\.json$/, '.js'), `window.HEBREWS_OPPONENTS = ${JSON.stringify(known)};\n`);
}
console.log(`Opponents: ${added} added, ${failed} failed, ${Object.keys(known).length} known (our skill rating ${ours ?? 'unknown'})`);
