/*
 * Shared by the match/block summaries (summary.mjs) and the weekly coach report (weekly-summary.mjs):
 * calling Claude (subscription CLI or API key), counting tokens against the weekly cap, and the summaries store.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { root } from './load-model.mjs';

export const MODELS = { sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-5-5' };
/* Which model writes what. SUMMARY_MODEL: the match summaries, the standouts, the staff meeting, the assistant coach and the
   plan's internal discussion. ANALYSIS_MODEL (owner, 2026-12-30): what the coach says about the team and the players over time,
   the profile ("דברי המאמן" with the team identity), the decided game plan and the day summary. Each is one line to change. */
export const SUMMARY_MODEL = MODELS.haiku;
export const ANALYSIS_MODEL = MODELS.sonnet;
/* The weekly cap counts tokens at what they cost relative to Sonnet, so cheap Haiku tokens use little of it. */
const COST_WEIGHT = { [MODELS.sonnet]: 1, [MODELS.haiku]: 0.05 };
export const WEEKLY_TOKEN_CAP = Number(process.env.WEEKLY_TOKEN_CAP) || 570000;
/* The weekly coach report may use the whole cap; match and block summaries stop this much earlier so it always fits. */
export const REPORT_RESERVE = 120000;

const OUT_JSON = path.join(root, 'data/summaries.json');
const OUT_JS = path.join(root, 'data/summaries.js');
/* Nothing the coach wrote is dropped (owner, 2026-12-15): the old caps (200 matches, 60 days, 30 standouts) would have
   started deleting texts from the site within weeks. The file is small; Infinity keeps everything. */
const KEEP = { blocks: Infinity, matches: Infinity, usage: Infinity, weeks: Infinity, standouts: Infinity, days: Infinity, profiles: Infinity, staff: Infinity, plans: Infinity };

/* An API key in the environment would take precedence over the subscription token, so drop it. */
function subscriptionEnv() {
  const { ANTHROPIC_API_KEY: _ignored, ...rest } = process.env;
  return rest;
}

/* The CLI adds the CLAUDE.md of the folder it runs in to every call. Inside the repo that was the whole project rule book
   (about 32,000 tokens, more than half of each call) that the coach has no use for: his rules are in the system prompt.
   So it runs in an empty folder. */
let emptyDir = null;
const cliDir = () => { emptyDir = emptyDir || fs.mkdtempSync(path.join(os.tmpdir(), 'coach-')); return emptyDir; };

/* Claude Code in print mode, signed in with the subscription token. No tools, one turn, schema-checked JSON. */
function callSubscription({ model, effort, system, schema, prompt }) {
  /* The CLI's validator doesn't know zod's draft 2020-12 meta-schema URL; the schema itself is plain. */
  const { $schema: _meta, ...plain } = z.toJSONSchema(schema);
  const run = spawnSync('claude', [
    '-p', '--model', model, '--effort', effort, '--output-format', 'json', '--tools', '', '--no-session-persistence',
    '--system-prompt', system, '--json-schema', JSON.stringify(plain),
  ], { input: prompt, cwd: cliDir(), env: subscriptionEnv(), encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, timeout: 15 * 60 * 1000 });
  if (run.error) throw new Error(`Could not run the claude CLI: ${run.error.message}`);
  let out;
  try {
    out = JSON.parse(run.stdout);
  } catch {
    throw new Error(`claude CLI returned no JSON (exit ${run.status}): ${(run.stderr || run.stdout).slice(0, 300)}`);
  }
  if (out.is_error) throw new Error(`claude CLI error: ${String(out.result).slice(0, 300)}`);
  const parsed = schema.safeParse(out.structured_output ?? JSON.parse(out.result));
  if (!parsed.success) throw new Error(`Output did not match the schema: ${parsed.error.message.slice(0, 300)}`);
  return { data: parsed.data, usage: out.usage || {} };
}

async function callApi(client, { model, effort, system, schema, prompt }) {
  const response = await client.messages.parse({
    model,
    max_tokens: 16000,
    system,
    output_config: { effort, format: zodOutputFormat(schema) },
    messages: [{ role: 'user', content: prompt }],
  });
  if (response.stop_reason === 'refusal') throw new Error(`Refused: ${response.stop_details?.explanation || 'no detail'}`);
  if (response.stop_reason === 'max_tokens') throw new Error('Output cut off at max_tokens');
  if (!response.parsed_output) throw new Error('Model output did not match the schema');
  return { data: response.parsed_output, usage: response.usage || {} };
}

/** 'subscription' when the OAuth token is set, an API client when only a key is, else null (nothing to call with). */
export function pickClient() {
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN) return 'subscription';
  return process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
}

export async function callClaude(client, request) {
  return client === 'subscription' ? callSubscription(request) : callApi(client, request);
}

export const tokensOf = (u) => (u.input_tokens || 0) + (u.output_tokens || 0)
  + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);

/* Sunday that starts this week, as YYYY-MM-DD. */
export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}

export function readStore() {
  /* A missing file is a first run. A file that exists but does not parse stops the run (owner, 2026-12-15: data is never
     lost): an empty store here would be written over every saved coach text. */
  if (fs.existsSync(OUT_JSON)) {
    let s;
    try { s = JSON.parse(fs.readFileSync(OUT_JSON, 'utf8')); } catch (e) { throw new Error(`data/summaries.json is not valid JSON, nothing written: ${e.message}`); }
    return { blocks: s.blocks || {}, matches: s.matches || {}, matchesSince: s.matchesSince || null, usage: s.usage || {}, weeks: s.weeks || {}, standouts: s.standouts || {}, days: s.days || {}, profiles: s.profiles || {}, staff: s.staff || {}, plans: s.plans || {}, lessons: s.lessons || {}, failures: s.failures || {} };
  }
  return { blocks: {}, matches: {}, matchesSince: null, usage: {}, weeks: {}, standouts: {}, days: {}, profiles: {}, staff: {}, plans: {}, lessons: {}, failures: {} };
}

const newest = (obj, n, order) => Object.fromEntries(Object.entries(obj).sort(order).slice(0, n));

/* Gamertag -> FIFA name, from the saved club data. */
function displayNames() {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(root, 'data/hebrews.json'), 'utf8'));
    return (data.members?.members || []).filter((m) => m.proName && m.proName !== m.name).map((m) => [m.name, m.proName]).sort((a, b) => b[0].length - a[0].length);
  } catch {
    return [];
  }
}

/** Every text in the summaries uses the FIFA name; the `name` fields keep the gamertag, which the page links by. */
export function withDisplayNames(value, pairs = displayNames(), key = '') {
  if (typeof value === 'string') return key === 'name' ? value : pairs.reduce((t, [tag, pro]) => t.split(tag).join(pro), value);
  if (Array.isArray(value)) return value.map((v) => withDisplayNames(v, pairs));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withDisplayNames(v, pairs, k)]));
  return value;
}

export function writeStore(store) {
  const pairs = displayNames();
  const clean = {
    blocks: withDisplayNames(newest(store.blocks, KEEP.blocks, ([a], [b]) => Number(b) - Number(a)), pairs),
    matches: withDisplayNames(newest(store.matches, KEEP.matches, ([, a], [, b]) => (b.timestamp || 0) - (a.timestamp || 0)), pairs),
    matchesSince: store.matchesSince,
    weeks: withDisplayNames(newest(store.weeks, KEEP.weeks, ([a], [b]) => b.localeCompare(a)), pairs),
    profiles: withDisplayNames(newest(store.profiles || {}, KEEP.profiles, ([a], [b]) => Number(b) - Number(a)), pairs),
    staff: withDisplayNames(newest(store.staff || {}, KEEP.staff, ([a], [b]) => Number(b) - Number(a)), pairs),
    plans: withDisplayNames(newest(store.plans || {}, KEEP.plans, ([a], [b]) => Number(b) - Number(a)), pairs),
    days: withDisplayNames(newest(store.days || {}, KEEP.days, ([a], [b]) => b.localeCompare(a)), pairs),
    standouts: withDisplayNames(newest(store.standouts || {}, KEEP.standouts, ([, a], [, b]) => (b.generatedAt || '').localeCompare(a.generatedAt || '')), pairs),
    usage: newest(store.usage, KEEP.usage, ([a], [b]) => b.localeCompare(a)),
    lessons: store.lessons || {},
    failures: store.failures || {},
  };
  fs.writeFileSync(OUT_JSON, `${JSON.stringify(clean, null, 2)}\n`);
  // The staff meeting is internal (owner, 2026-12-13): the coaches read it from the store, the site never gets it.
  const { staff, failures, ...site } = clean;
  fs.writeFileSync(OUT_JS, `window.HEBREWS_SUMMARIES = ${JSON.stringify(site)};\n`);
}

/* An item that keeps failing (for example a draft whose checks never pass) is not started again and again: after
   FAIL_MAX failures in a row it waits FAIL_WAIT_H hours. Each failed try spends tokens, and pending-summary.mjs would
   otherwise start a run for it every hour. Keep in step with pending-summary.mjs. */
export const FAIL_MAX = 3;
export const FAIL_WAIT_H = 24;
export function onHold(store, what, now = Date.now()) {
  const f = store.failures?.[what];
  return Boolean(f && f.count >= FAIL_MAX && now - Date.parse(f.last) < FAIL_WAIT_H * 3600e3);
}

/** Adds one call's tokens to this week's usage and returns the new store (the input is not changed). */
export function addUsage(store, week, usage, model = MODELS.sonnet) {
  const prev = store.usage[week] || { tokens: 0, calls: 0 };
  return { ...store, usage: { ...store.usage, [week]: { tokens: Math.round(prev.tokens + tokensOf(usage) * (COST_WEIGHT[model] ?? 1)), calls: prev.calls + 1 } } };
}

export { Anthropic };
