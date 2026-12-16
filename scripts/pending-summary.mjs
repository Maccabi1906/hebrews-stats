/*
 * Prints "yes" when something still needs a summary: a new match, a finished gaming day without its day summary,
 * player profiles that are due (every 15 matches), or a finished block of 10 matches while the weekly cap has room.
 * Otherwise "no". Needs no packages, so update.yml (every 10 minutes) can run it before starting the summary job.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadModel, loadMatches, root } from './load-model.mjs';
import { planDue } from './plan-due.mjs';
import { dayOver } from './day-over.mjs'; /* not game-plan.mjs: it needs zod, and update.yml has no npm ci */

const FIRST_MATCHES = 5; /* keep in step with summary.mjs */

const HB = loadModel();
const matches = loadMatches(HB);
let store = {};
try {
  store = JSON.parse(fs.readFileSync(path.join(root, 'data/summaries.json'), 'utf8'));
} catch {
  /* no summaries yet: everything is pending */
}
/* An item that failed 3 times in a row waits 24 hours (onHold in summary-core.mjs, which needs packages; keep in step). */
const held = (what) => { const f = store.failures?.[what]; return Boolean(f && f.count >= 3 && Date.now() - Date.parse(f.last) < 24 * 3600e3); };
const blocks = store.blocks || {};
const done = store.matches || {};
const newestFirst = [...matches].sort((a, b) => b.timestamp - a.timestamp);
const since = store.matchesSince ?? newestFirst[Math.min(FIRST_MATCHES, newestFirst.length) - 1]?.timestamp ?? Infinity;

/* The 10-match summaries stopped at the owner's request (2026-12-13): a finished block no longer starts a run. */
const blockPending = false;
const matchPending = newestFirst.some((m) => m.timestamp >= since && !done[m.id] && !held(`Match ${m.id}`));

/* Budget: the summary job stops at the weekly cap (minus what is kept for the weekly report), so starting it when the cap is
   full only wastes a run. Once the week resets on Sunday, the first check after it finds budget and starts the job,
   which then writes every match that waited. Keep in step with summary-core.mjs and summary.mjs. */
const CAP = (Number(process.env.WEEKLY_TOKEN_CAP) || 570000) - 120000;
const weekKey = (d = new Date()) => {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - x.getUTCDay());
  return x.toISOString().slice(0, 10);
};
const spent = store.usage?.[weekKey()]?.tokens || 0;
const hasBudget = spent < CAP;

/* A finished day (no match for 3 hours, or past midnight with none for half an hour; day-over.mjs) without the coach's day summary, among the newest 3 days. Exempt from the cap like matches. */
const nowS = Math.floor(Date.now() / 1000);
const dayPending = HB.buildAwards(matches).days.slice(0, 3).some((d) => {
  const games = matches.filter((m) => HB.dayOf(m) === d.key);
  return games.length >= 2 && dayOver(d.key, Math.max(...games.map((m) => m.timestamp)), nowS) && store.days?.[d.key]?.matches !== games.length && !held(`Day ${d.key}`);
});
/* A new match or a finished day is always started; a block of 10 waits for budget (matches are exempt from the cap, see summary.mjs). */
/* The coach's player profiles, every 15 matches. */
const profilePending = matches.length >= 15 && !store.profiles?.[String(Math.floor(matches.length / 15))] && !held('Profiles');
/* The coach and assistant coach meeting, every 20 matches. Keep in step with STAFF_EVERY in assistant-coach.mjs. */
const staffPending = matches.length >= 20 && !store.staff?.[String(Math.floor(matches.length / 20))] && !held('Staff meeting');
/* The game plan of the coach and his assistant: version 1 now, then every 30 matches. */
const planPending = Boolean(planDue(store, matches.length)) && !held('Game plan');
console.log(matchPending || dayPending || profilePending || staffPending || planPending || (blockPending && hasBudget) ? 'yes' : 'no');
if (blockPending || matchPending) console.error(hasBudget ? `Summary pending, ${CAP - spent} tokens of budget left this week` : `Summary pending, but the weekly cap is used (${spent} of ${CAP}); it starts on its own after the reset`);
