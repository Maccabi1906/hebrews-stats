/*
 * Writes Hebrew summaries with Claude Haiku from our own performance index:
 *   - one per finished block of 10 matches (matches 1-10, 11-20, ...): per player, conclusion, stats, strengths, critique, focus;
 *   - one per match, from the 5 newest matches when this started and every match after them: why the result, per-player critique.
 * Output: data/summaries.json + data/summaries.js.
 *
 * Auth, first match wins:
 *   CLAUDE_CODE_OAUTH_TOKEN  from `claude setup-token`; runs on the Claude subscription, no extra cost.
 *   ANTHROPIC_API_KEY        pay-as-you-go API key.
 * With neither, it warns and exits cleanly so the hourly site keeps working.
 *
 * Weekly cap: at most WEEKLY_TOKEN_CAP tokens (input + output) per week, counted from what each call reports.
 * When the cap is reached the rest waits for next week; block summaries go first.
 *
 * Usage: node scripts/summary.mjs [--block N] [--match ID] [--force] [--dry-run]
 * --dry-run prints what would be sent to the model and calls nothing.
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { loadModel, loadMatches, root } from './load-model.mjs';
import { SummarySchema, SYSTEM, payload, matchList, MatchSchema, MATCH_SYSTEM, matchPayload } from './summary-prompts.mjs';

const MODEL = 'claude-haiku-5-5';
const EFFORT = 'high'; /* more thinking before writing gives clearer sentences; costs more tokens per summary */
const OUT_JSON = path.join(root, 'data/summaries.json');
const OUT_JS = path.join(root, 'data/summaries.js');
const KEEP_BLOCKS = 60;
const KEEP_MATCHES = 200;
const KEEP_WEEKS = 12;
const MAX_BLOCKS_PER_RUN = 3;
const MAX_MATCHES_PER_RUN = 12;
const FIRST_MATCHES = 5; /* on the first run, summarize the 5 newest matches; after that every newer one */
const WEEKLY_TOKEN_CAP = Number(process.env.WEEKLY_TOKEN_CAP) || 400000;

/* An API key in the environment would take precedence over the subscription token, so drop it. */
function subscriptionEnv() {
  const { ANTHROPIC_API_KEY: _ignored, ...rest } = process.env;
  return rest;
}

/* Claude Code in print mode, signed in with the subscription token. No tools, one turn, schema-checked JSON. */
function callSubscription(system, schema, prompt) {
  /* The CLI's validator doesn't know zod's draft 2020-12 meta-schema URL; the schema itself is plain. */
  const { $schema: _meta, ...plain } = z.toJSONSchema(schema);
  const run = spawnSync('claude', [
    '-p', '--model', MODEL, '--effort', EFFORT, '--output-format', 'json', '--tools', '', '--no-session-persistence',
    '--system-prompt', system, '--json-schema', JSON.stringify(plain),
  ], { input: prompt, env: subscriptionEnv(), encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, timeout: 5 * 60 * 1000 });
  if (run.error) throw new Error(`Could not run the claude CLI: ${run.error.message}`);
  let out;
  try {
    out = JSON.parse(run.stdout);
  } catch {
    throw new Error(`claude CLI returned no JSON (exit ${run.status}): ${(run.stderr || run.stdout).slice(0, 300)}`);
  }
  if (out.is_error) throw new Error(`claude CLI error: ${String(out.result).slice(0, 300)}`);
  const parsed = schema.safeParse(out.structured_output ?? JSON.parse(out.result));
  if (!parsed.success) throw new Error(`Summary did not match the schema: ${parsed.error.message.slice(0, 300)}`);
  return { data: parsed.data, usage: out.usage || {} };
}

async function callApi(client, system, schema, prompt) {
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    system,
    output_config: { effort: EFFORT, format: zodOutputFormat(schema) },
    messages: [{ role: 'user', content: prompt }],
  });
  if (response.stop_reason === 'refusal') throw new Error(`Refused: ${response.stop_details?.explanation || 'no detail'}`);
  if (response.stop_reason === 'max_tokens') throw new Error('Summary cut off at max_tokens');
  if (!response.parsed_output) throw new Error('Model output did not match the schema');
  return { data: response.parsed_output, usage: response.usage || {} };
}

const tokensOf = (u) => (u.input_tokens || 0) + (u.output_tokens || 0)
  + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);

/* Sunday that starts this week, as YYYY-MM-DD. */
function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}

function readStore() {
  try {
    const s = JSON.parse(fs.readFileSync(OUT_JSON, 'utf8'));
    return { blocks: s.blocks || {}, matches: s.matches || {}, matchesSince: s.matchesSince || null, usage: s.usage || {} };
  } catch {
    return { blocks: {}, matches: {}, matchesSince: null, usage: {} };
  }
}

function newest(obj, n, order) {
  return Object.fromEntries(Object.entries(obj).sort(order).slice(0, n));
}

function writeStore(store) {
  const clean = {
    blocks: newest(store.blocks, KEEP_BLOCKS, ([a], [b]) => Number(b) - Number(a)),
    matches: newest(store.matches, KEEP_MATCHES, ([, a], [, b]) => (b.timestamp || 0) - (a.timestamp || 0)),
    matchesSince: store.matchesSince,
    usage: newest(store.usage, KEEP_WEEKS, ([a], [b]) => b.localeCompare(a)),
  };
  fs.writeFileSync(OUT_JSON, `${JSON.stringify(clean, null, 2)}\n`);
  fs.writeFileSync(OUT_JS, `window.HEBREWS_SUMMARIES = ${JSON.stringify(clean)};\n`);
}

async function main() {
  const args = process.argv.slice(2);
  const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
  const force = args.includes('--force');
  const dryRun = args.includes('--dry-run');
  const blockArg = arg('--block');
  const matchArg = arg('--match');

  const useSubscription = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN);
  if (!dryRun && !useSubscription && !process.env.ANTHROPIC_API_KEY) {
    console.log('::warning::Neither CLAUDE_CODE_OAUTH_TOKEN nor ANTHROPIC_API_KEY is set, skipping the summary.');
    return;
  }
  const client = dryRun ? null : useSubscription ? 'subscription' : new Anthropic();

  const HB = loadModel();
  const matches = loadMatches(HB);
  const store = readStore();
  const week = weekKey();
  const spent = () => store.usage[week]?.tokens || 0;

  async function ask(system, schema, prompt) {
    if (!client) {
      console.log(prompt);
      return null;
    }
    const { data, usage } = client === 'subscription'
      ? callSubscription(system, schema, prompt)
      : await callApi(client, system, schema, prompt);
    const prev = store.usage[week] || { tokens: 0, calls: 0 };
    store.usage[week] = { tokens: prev.tokens + tokensOf(usage), calls: prev.calls + 1 };
    return { ...data, model: MODEL, generatedAt: new Date().toISOString() };
  }

  /* Blocks of 10 first: they are the bigger picture and come once per 10 matches. */
  const blocks = HB.buildBlocks(matches).filter((b) => b.complete);
  const blockTodo = blockArg
    ? blocks.filter((b) => b.key === blockArg && (force || !store.blocks[b.key]))
    : blocks.filter((b) => !store.blocks[b.key]).slice(0, MAX_BLOCKS_PER_RUN);

  /* Matches: the 5 newest when this started, then every newer one. */
  const newestFirst = [...matches].sort((a, b) => b.timestamp - a.timestamp);
  if (!store.matchesSince && newestFirst.length) {
    store.matchesSince = newestFirst[Math.min(FIRST_MATCHES, newestFirst.length) - 1].timestamp;
  }
  const matchTodo = matchArg
    ? newestFirst.filter((m) => String(m.id) === matchArg && (force || !store.matches[m.id]))
    : newestFirst.filter((m) => m.timestamp >= store.matchesSince && !store.matches[m.id]).slice(0, MAX_MATCHES_PER_RUN);

  if (!blockTodo.length && !matchTodo.length) {
    console.log('Nothing new to summarize');
    return;
  }

  for (const block of blockTodo) {
    if (spent() >= WEEKLY_TOKEN_CAP) break;
    const label = `משחקים ${block.first}-${block.last}`;
    const body = { ...payload(block, label), 'המשחקים': matchList(block.games) };
    const result = await ask(SYSTEM, SummarySchema, `נתוני ${label}:\n${JSON.stringify(body)}`);
    if (result) store.blocks[block.key] = { ...result, first: block.first, last: block.last };
    console.log(`Block ${block.key} (matches ${block.first}-${block.last}) done`);
  }

  /* A player's position over all stored matches, so one odd line doesn't name him a keeper. */
  const posByName = Object.fromEntries(HB.playerPeriod(matches).map((r) => [r.name, r.pos]));
  for (const m of matchTodo) {
    if (spent() >= WEEKLY_TOKEN_CAP) break;
    const body = matchPayload(m, HB.performanceIndex, (name) => posByName[name]);
    const result = await ask(MATCH_SYSTEM, MatchSchema, `נתוני המשחק:\n${JSON.stringify(body)}`);
    if (result) store.matches[m.id] = { ...result, timestamp: m.timestamp };
    console.log(`Match ${m.id} (${m.gf}-${m.ga} vs ${m.opponent.name}) done`);
  }

  if (spent() >= WEEKLY_TOKEN_CAP) {
    console.log(`::warning::Weekly cap of ${WEEKLY_TOKEN_CAP} tokens reached (${spent()}). The rest waits for next week.`);
  }
  console.log(`This week: ${spent()} tokens in ${store.usage[week]?.calls || 0} calls (cap ${WEEKLY_TOKEN_CAP}).`);
  if (!dryRun) writeStore(store);
}

main().catch((error) => {
  if (error instanceof Anthropic.AuthenticationError) console.error('::error::ANTHROPIC_API_KEY was rejected.');
  else if (error instanceof Anthropic.RateLimitError) console.error('::error::Rate limited by the Claude API.');
  else if (error instanceof Anthropic.APIError) console.error(`::error::Claude API error ${error.status}: ${error.message}`);
  else console.error(`::error::${error.message}`);
  process.exit(1);
});
