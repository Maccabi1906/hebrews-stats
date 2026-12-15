#!/usr/bin/env node
/*
 * Seasons (owner, 2026-12-13): the matches saved so far are Season 3. When EA starts a new season, the next one is
 * Season 4, and so on. Playoff matches stay apart from league matches (history.json keeps them by type), and each
 * match gets its season from the boundaries kept here.
 *
 * How a new season is noticed: EA's current-season entry (data/current_season.json) counts the club's games this
 * season. When that count drops below the last one we saw, the season has reset. The matches of the new season are
 * the newest `gamesPlayed` league matches; everything older stays in the closing season.
 *
 * data/seasons.json: { current, lastGamesPlayed, seasons: [{ n, start, end }] }  (start/end: unix seconds; end null
 * while the season runs; start null for the first season we saved, which began before our archive).
 * Run by fetch-data.sh after history.json is merged. Never fails the update: on any problem the file stays as it was.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(root, 'data/seasons.json');
const FIRST_SEASON = 3; /* the owner: what we saved until now is Season 3 */
const CLUB_ID = '482660';

const read = (f, fallback) => { try { return JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8')); } catch { return fallback; } };

try {
  /* A broken file is left as it is (owner, 2026-12-15): the season boundaries in it cannot be rebuilt. */
  if (fs.existsSync(FILE)) JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const state = read('seasons.json', null) || { current: FIRST_SEASON, lastGamesPlayed: null, seasons: [{ n: FIRST_SEASON, start: null, end: null }] };
  const entry = (read('current_season.json', []) || []).find((c) => String(c.clubId) === CLUB_ID);
  const games = entry ? Number(entry.gamesPlayed) : NaN;
  if (Number.isFinite(games)) {
    if (state.lastGamesPlayed !== null && games < state.lastGamesPlayed) {
      const league = (read('history.json', {}).league || []).slice().sort((a, b) => b.timestamp - a.timestamp);
      /* the oldest match of the new season, or now if none is saved yet */
      const first = games > 0 ? league[games - 1] : null;
      const boundary = first ? Number(first.timestamp) : Math.floor(Date.now() / 1000);
      const open = state.seasons[state.seasons.length - 1];
      open.end = boundary - 1;
      state.current = open.n + 1;
      state.seasons.push({ n: state.current, start: boundary, end: null });
      console.log(`New season: ${state.current} from ${new Date(boundary * 1000).toISOString()} (EA games ${state.lastGamesPlayed} -> ${games})`);
    }
    state.lastGamesPlayed = games;
  }
  fs.writeFileSync(FILE, `${JSON.stringify(state, null, 2)}\n`);
  console.log(`Season ${state.current}, EA games this season: ${state.lastGamesPlayed}`);
} catch (err) {
  console.error(`seasons.mjs: ${err.message} (left as it was)`);
}
