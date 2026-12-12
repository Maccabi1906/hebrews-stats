/*
 * The coach's weekly report (Sunday to Thursday gaming days), written by two agents:
 *   data       plain code     computes every number (no model, no tokens)
 *   coach      Claude         reads the calculated data and writes conclusions, praise, critique and next week's goals
 * Output: weeks[<Sunday>] in data/summaries.json + data/summaries.js.
 *
 * Usage: node scripts/weekly-summary.mjs [--week YYYY-MM-DD] [--force] [--dry-run] [--scheduled] [--ignore-cap]
 *   --scheduled   from the cron: only runs on Thursday 18:xx Israel time (the cron fires at two UTC hours to cover summer time)
 *   --ignore-cap  run even if the weekly token cap is used up (a manual run you asked for)
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadModel, loadMatches, root } from './load-model.mjs';
import { payload, periodOutliers, ratioClaims } from './summary-prompts.mjs';
import { buildMemory } from './coach-memory.mjs';
import { buildTeamMemory, updateTeamMemoryFile, learnedFindings } from './team-memory.mjs';
import { WeeklyReportSchema, COACH_SYSTEM, compactMatch, weekOverview } from './weekly-prompts.mjs';
import { SUMMARY_MODEL, WEEKLY_TOKEN_CAP, pickClient, callClaude, readStore, writeStore, addUsage, weekKey } from './summary-core.mjs';

const COACH = { model: SUMMARY_MODEL, effort: 'medium' };
const LAST_DAY_OF_WEEK = 4; /* Thursday, counting Sunday as 0 */

/** Israel weekday (0 = Sunday) and hour right now. */
function israelNow() {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')), hour: Number(get('hour')) };
}

const addDays = (day, n) => new Date(new Date(`${day}T12:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);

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
  const teamNow = buildTeamMemory(HB, all, Math.max(...inWeek.map((m) => m.timestamp)) + 1);
  const teamShown = teamNow && (({ _findings, _perf, ...shown }) => shown)(teamNow);
  const rawData = { ...payload(period, label, buildMemory(HB, all, store, Math.min(...inWeek.map((m) => m.timestamp))), teamShown && { memory: teamShown, learned: learnedFindings() }), 'סיכום השבוע': overview, 'המשחקים (לפי הסדר)': inWeek.map((m) => compactMatch(m, HB.performanceIndex, HB.toRating)) };
  const rawText = JSON.stringify(rawData);

  if (!client) {
    console.log(`${rawText.length} characters of raw data for ${inWeek.length} matches, ${period.rows.length} players`);
    return;
  }

  /* No collector agent: every number is computed in code (payload, week overview, outliers, memory), so the coach reads the
     calculated data directly. The data is saved next to the report so it can be read and checked. */
  const caveats = period.rows.filter((r) => r.games < 3).map((r) => `${r.name} שיחק רק ${r.games} משחקים, מדגם קטן`);
  const sheet = { 'שחקנים': rawData['שחקנים'], 'המשחקים (לפי הסדר)': rawData['המשחקים (לפי הסדר)'], caveats };
  const sheetFile = path.join(root, 'data/weekly-sheets', `${key}.json`);
  fs.mkdirSync(path.dirname(sheetFile), { recursive: true });
  fs.writeFileSync(sheetFile, `${JSON.stringify(sheet, null, 2)}\n`);

  /* The coach writes from the calculated data. */
  const teamAvg = payload(period, label)['ממוצע הקבוצה במדד הביצוע (נקודות למשחק)'];
  const sheetText = JSON.stringify({ 'תקופה': label, 'משחקים בשבוע': inWeek.length, 'ממוצע הקבוצה במדד הביצוע (נקודות למשחק)': teamAvg, 'סיכום השבוע (מחושב, מדויק)': overview, 'מספרים חריגים לכל שחקן, לעומת שאר השחקנים (מחושב)': periodOutliers(period.rows), 'נתוני השחקנים והמשחקים (מחושב)': sheet, ...(teamShown ? { 'זיכרון המאמן על הקבוצה': teamShown, 'מה למדתי עד עכשיו על הקבוצה': learnedFindings() } : {}) });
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
        model: COACH.model, generatedAt: new Date().toISOString(),
        from: key, to: addDays(key, LAST_DAY_OF_WEEK), games: inWeek.length, caveats,
      },
    },
  };
  writeStore(store);
  if (teamNow) updateTeamMemoryFile(teamNow);
  console.log(`Weekly report for ${key}: ${inWeek.length} matches, ${coached.data.players.length} players. This week's usage: ${spent()} tokens (cap ${WEEKLY_TOKEN_CAP}).`);
}

main().catch((error) => {
  console.error(`::error::${error.message}`);
  process.exit(1);
});
