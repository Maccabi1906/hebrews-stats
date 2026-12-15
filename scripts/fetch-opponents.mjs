/*
 * Opponent strength for each saved match: the opponent's EA skill rating and league, kept from the first time we see the club
 * (we fetch every few minutes, so that is close to the time of the match), with our own skill rating at the same moment.
 * EA answers one club per request. Writes data/opponents.json; a failure leaves the old file as it is.
 *   node scripts/fetch-opponents.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(root, 'data/opponents.json');
const BASE = 'https://proclubs.ea.com/api/fc';
const PLATFORM = 'common-gen5';
const CLUB_ID = '482660';
const MAX_PER_RUN = 30; /* new opponents fetched per run; the rest wait for the next run */
const HEADERS = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json', 'Accept-Language': '*' };
const read = (f, fallback) => { try { return JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8')); } catch { return fallback; } };
/* EA's gate (Akamai) answers 403 to Node's fetch from GitHub's runners, and lets through a request that looks like Chrome's
   (the same curl options as fetch-data.sh). Since 2026-12-13 every new opponent failed, so curl goes first and fetch is the fallback. */
const CURL = ['--http2', '--compressed', '-s', '-m', '30', '-w', '\n%{http_code}',
  '-A', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  '-H', 'Accept: application/json, text/plain, */*', '-H', 'Referer: https://www.ea.com/', '-H', 'Origin: https://www.ea.com',
  '-H', 'Accept-Language: en-US,en;q=0.9', '-H', 'sec-fetch-site: same-site', '-H', 'sec-fetch-mode: cors', '-H', 'sec-fetch-dest: empty',
  '-H', 'sec-ch-ua: "Chromium";v="131", "Not_A Brand";v="24"', '-H', 'sec-ch-ua-mobile: ?0', '-H', 'sec-ch-ua-platform: "macOS"'];
function curlGet(url) {
  const run = spawnSync('curl', [...CURL, url], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (run.error || run.status !== 0) return null;
  const cut = run.stdout.lastIndexOf('\n');
  if (run.stdout.slice(cut + 1).trim() !== '200') return null;
  try { return JSON.parse(run.stdout.slice(0, cut)); } catch { return null; }
}
const get = async (q) => {
  const viaCurl = curlGet(`${BASE}/${q}`);
  if (viaCurl !== null) return viaCurl;
  const r = await fetch(`${BASE}/${q}`, { headers: HEADERS });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${q.split('?')[0]}`);
  return r.json();
};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

/* The rating each opponent had when we first met it cannot be fetched again, so a broken file stops the run and stays
   as it is (owner, 2026-12-15) instead of being written over by an empty list. */
if (fs.existsSync(FILE)) { try { JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { console.error(`opponents.json is not valid JSON, left as it is: ${e.message}`); process.exit(1); } }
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
    /* Without both ratings the entry is useless and would never be fetched again: leave the club for the next run. */
    if (!ours || !Number(stats.skillRating)) throw new Error('no skill rating yet');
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
