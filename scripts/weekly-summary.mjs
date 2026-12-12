/*
 * The coach's weekly report (Sunday to Thursday gaming days), written by two agents:
 *   collector  Claude Haiku   gathers the week's extended data into a checked fact sheet
 *   coach      Claude Sonnet  reads the fact sheet and writes conclusions, praise, critique and next week's goals
 * Output: weeks[<Sunday>] in data/summaries.json + data/summaries.js.
 *
 * Usage: node scripts/weekly-summary.mjs [--week YYYY-MM-DD] [--force] [--coach-only] [--dry-run] [--scheduled] [--ignore-cap]
 *   --coach-only  rewrite the report from the saved fact sheet (data/weekly-sheets/), without calling the collector again
 *   --scheduled   from the cron: only runs on Thursday 18:xx Israel time (the cron fires at two UTC hours to cover summer time)
 *   --ignore-cap  run even if the weekly token cap is used up (a manual run you asked for)
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadModel, loadMatches, root } from './load-model.mjs';
import { payload, periodOutliers, ratioClaims } from './summary-prompts.mjs';
import { buildMemory } from './coach-memory.mjs';
import { FactsSchema, COLLECTOR_SYSTEM, WeeklyReportSchema, COACH_SYSTEM, compactMatch, weekOverview, numbersIn } from './weekly-prompts.mjs';
import { MODELS, SUMMARY_MODEL, WEEKLY_TOKEN_CAP, pickClient, callClaude, readStore, writeStore, addUsage, weekKey } from './summary-core.mjs';

const COLLECTOR = { model: MODELS.haiku, effort: 'medium' };
const COACH = { model: SUMMARY_MODEL, effort: 'medium' };
const LAST_DAY_OF_WEEK = 4; /* Thursday, counting Sunday as 0 */

/** Israel weekday (0 = Sunday) and hour right now. */
function israelNow() {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')), hour: Number(get('hour')) };
}

const addDays = (day, n) => new Date(new Date(`${day}T12:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);

/** Keep only facts whose numbers all appear in the data the collector was given; returns the clean sheet and how many were dropped. */
function checkFacts(sheet, source) {
  const allowed = numbersIn(source);
  let dropped = 0;
  const ok = (f) => {
    const good = [...numbersIn(`${f.value} ${f.context}`)].every((n) => allowed.has(n));
    if (!good) dropped += 1;
    return good;
  };
  const players = sheet.players.map((p) => ({ ...p, facts: p.facts.filter(ok) }));
  return { sheet: { ...sheet, team: sheet.team.filter(ok), players }, dropped };
}

async function main() {
  const args = process.argv.slice(2);
  const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
  const flag = (name) => args.includes(name);

  if (flag('--scheduled')) {
    const { day, hour } = israelNow();
    if (day !== LAST_DAY_OF_WEEK || hour !== 18) {
      console.log(`Not Thursday 18:xx in Israel (day ${day}, hour ${hour}); the other cron hour will run it.`);
      return;
    }
  }

  const client = flag('--dry-run') ? null : pickClient();
  if (!flag('--dry-run') && !client) {
    console.log('::warning::Neither CLAUDE_CODE_OAUTH_TOKEN nor ANTHROPIC_API_KEY is set, skipping the weekly report.');
    return;
  }

  const HB = loadModel();
  const all = loadMatches(HB);
  const key = arg('--week') || HB.weekStart(HB.gamingDay(Math.floor(Date.now() / 1000)));
  const inWeek = all
    .filter((m) => HB.weekStart(HB.gamingDay(m.timestamp)) === key)
    .filter((m) => new Date(`${HB.gamingDay(m.timestamp)}T12:00:00Z`).getUTCDay() <= LAST_DAY_OF_WEEK)
    .sort((a, b) => a.timestamp - b.timestamp);
  if (!inWeek.length) {
    console.log(`No matches from Sunday to Thursday in the week of ${key}`);
    return;
  }

  let store = readStore();
  if (store.weeks[key] && !flag('--force')) {
    console.log(`The report for the week of ${key} already exists (use --force to rewrite it)`);
    return;
  }
  const usageWeek = weekKey();
  const spent = () => store.usage[usageWeek]?.tokens || 0;
  if (client && spent() >= WEEKLY_TOKEN_CAP && !flag('--ignore-cap')) {
    console.log(`::warning::Weekly cap of ${WEEKLY_TOKEN_CAP} tokens already used (${spent()}); the weekly report waits for next week.`);
    return;
  }

  const label = `השבוע שמיום ראשון ${key} עד יום חמישי ${addDays(key, LAST_DAY_OF_WEEK)}`;
  const period = HB.buildAwards(inWeek).weeks[0];
  const overview = weekOverview(inWeek);
  const rawData = { ...payload(period, label, buildMemory(HB, all, store, Math.min(...inWeek.map((m) => m.timestamp)))), 'סיכום השבוע': overview, 'המשחקים (לפי הסדר)': inWeek.map((m) => compactMatch(m, HB.performanceIndex, HB.toRating)) };
  const rawText = JSON.stringify(rawData);

  if (!client) {
    console.log(`${rawText.length} characters of raw data for ${inWeek.length} matches, ${period.rows.length} players`);
    return;
  }

  /* Agent 1: Haiku collects (or the saved sheet is reused with --coach-only). */
  const sheetFile = path.join(root, 'data/weekly-sheets', `${key}.json`);
  let sheet;
  if (flag('--coach-only') && fs.existsSync(sheetFile)) {
    sheet = JSON.parse(fs.readFileSync(sheetFile, 'utf8'));
    console.log(`Collector skipped: using the saved fact sheet for ${key}`);
  } else {
    const collected = await callClaude(client, { ...COLLECTOR, system: COLLECTOR_SYSTEM, schema: FactsSchema, prompt: `נתוני ${label}:\n${rawText}` });
    store = addUsage(store, usageWeek, collected.usage, COLLECTOR.model);
    const checked = checkFacts(collected.data, rawText);
    sheet = checked.sheet;
    const missing = [...new Set(period.rows.map((r) => r.name))].filter((n) => !sheet.players.some((p) => p.name === n));
    console.log(`Collector: ${sheet.team.length} team facts, ${sheet.players.reduce((s, p) => s + p.facts.length, 0)} player facts, ${checked.dropped} dropped (numbers not in the data)${missing.length ? `, missing players: ${missing.join(', ')}` : ''}`);
    if (missing.length) throw new Error('The collector left out a player; not writing the report.');
    fs.mkdirSync(path.dirname(sheetFile), { recursive: true });
    fs.writeFileSync(sheetFile, `${JSON.stringify(sheet, null, 2)}\n`);
  }

  /* Agent 2: Sonnet, the coach, writes from the fact sheet. */
  const teamAvg = payload(period, label)['ממוצע הקבוצה במדד הביצוע (נקודות למשחק)'];
  const sheetText = JSON.stringify({ 'תקופה': label, 'משחקים בשבוע': inWeek.length, 'ממוצע הקבוצה במדד הביצוע (נקודות למשחק)': teamAvg, 'סיכום השבוע (מחושב, מדויק)': overview, 'מספרים חריגים לכל שחקן, לעומת שאר השחקנים (מחושב)': periodOutliers(period.rows), 'גיליון עובדות': sheet });
  let coached = await callClaude(client, { ...COACH, system: COACH_SYSTEM, schema: WeeklyReportSchema, prompt: sheetText });
  store = addUsage(store, usageWeek, coached.usage, COACH.model);
  const bad = ratioClaims(coached.data);
  if (bad.length) {
    /* One more try with the problem named: "פי" claims contradict another player's number. */
    coached = await callClaude(client, { ...COACH, system: COACH_SYSTEM, schema: WeeklyReportSchema, prompt: `${sheetText}\n\nהטקסט הקודם השתמש בניסוח "${bad.join('", "')}". אסור לכתוב "פי". כתוב מחדש עם המספרים עצמם, ובדוק שאף משפט על שחקן אחד לא סותר מספר של שחקן אחר.` });
    store = addUsage(store, usageWeek, coached.usage, COACH.model);
  }

  store = {
    ...store,
    weeks: {
      ...store.weeks,
      [key]: {
        ...coached.data,
        model: COACH.model, collector: COLLECTOR.model, generatedAt: new Date().toISOString(),
        from: key, to: addDays(key, LAST_DAY_OF_WEEK), games: inWeek.length, caveats: sheet.caveats,
      },
    },
  };
  writeStore(store);
  console.log(`Weekly report for ${key}: ${inWeek.length} matches, ${coached.data.players.length} players. This week's usage: ${spent()} tokens (cap ${WEEKLY_TOKEN_CAP}).`);
}

main().catch((error) => {
  console.error(`::error::${error.message}`);
  process.exit(1);
});
