/*
 * Writes a Hebrew per-player summary for the last finished gaming day (and the last finished week)
 * with Claude Haiku, from our own performance index. Output: data/summaries.json + data/summaries.js.
 * Needs ANTHROPIC_API_KEY. Without it, it warns and exits cleanly so the hourly site keeps working.
 *
 * Usage: node scripts/daily-summary.mjs [--day YYYY-MM-DD] [--force] [--dry-run]
 * --dry-run prints what would be sent to the model and calls nothing.
 */
import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { loadModel, loadMatches, root } from './load-model.mjs';

const MODEL = 'claude-haiku-5-5';
const OUT_JSON = path.join(root, 'data/summaries.json');
const OUT_JS = path.join(root, 'data/summaries.js');
const KEEP = 60; /* days / weeks kept in the file */

const SummarySchema = z.object({
  headline: z.string().describe('כותרת קצרה לתקופה, עד 10 מילים'),
  team: z.string().describe('2-3 משפטים על הקבוצה בתקופה: תוצאות ומה בלט בנתונים'),
  players: z.array(z.object({
    name: z.string().describe('שם השחקן בדיוק כפי שהופיע בנתונים'),
    summary: z.string().describe('2-3 משפטים על הביצוע, עם מספרים מהנתונים'),
    strength: z.string().describe('הדבר הכי חזק אצלו בתקופה, משפט אחד'),
    improve: z.string().describe('הדבר שהכי כדאי לשפר, משפט אחד'),
  })),
});

const SYSTEM = `אתה אנליסט של קבוצת EA SPORTS FC Pro Clubs בשם The Hebrews. כותבים בעברית, לחברים בקבוצה.
מקבלים JSON עם נתוני התקופה: לכל שחקן מדד ביצוע (index) שמחושב מפעולות שנספרו, הפירוק שלו לקבוצות, סכומים ויחסי יעילות.
הציון של EA (rating) לא משמש אותנו ואין להזכיר אותו.
כללים:
- שופטים לפי כל הנתונים יחד: ניצול מצבים (shotConversion), דיוק בעיטות, מסירות מוצלחות ודיוק מסירות, כדורי עומק, בישול שני, תיקולים, חטיפות, זכיות בכדור, איבודים (ובמיוחד איבודים בשליש ההגנה), עבירות וכרטיסים.
- כל טענה נשענת על מספר מהנתונים. אסור להמציא נתון שלא קיים.
- שחקן עם מעט משחקים: לציין שהמדגם קטן.
- טון ענייני וחברי, בלי הגזמות ובלי אימוג'י. משפטים קצרים.
- להחזיר שחקן אחד לכל שחקן בנתונים, באותו סדר.`;

const KEY_TOTALS = [
  'goals', 'assists', 'secondAssists', 'shots', 'shotsOn', 'passesmade', 'passattempts', 'throughBalls',
  'tacklesWon', 'tacklesLost', 'interceptions', 'possessionWon', 'possessionLost', 'lostDef', 'lostMid', 'lostAtt',
  'foulsConceded', 'yellows', 'redcards', 'saves', 'beats', 'dribbles',
];

function payload(period, label) {
  return {
    period: label,
    matchesPlayed: period.matches,
    standout: period.winner?.name || null,
    players: period.rows.map((r) => ({
      name: r.name, position: r.pos, games: r.games, wins: r.wins, index: r.index, bestMatchIndex: r.best,
      indexBreakdownPerMatch: r.parts,
      totals: Object.fromEntries(KEY_TOTALS.map((k) => [k, r.totals[k] || 0])),
      efficiency: r.efficiency,
    })),
  };
}

function matchList(matches) {
  return matches.map((m) => ({ opponent: m.opponent.name, score: `${m.gf}-${m.ga}`, result: m.result }));
}

async function summarize(client, label, period, matches) {
  const body = { ...payload(period, label), games: matchList(matches) };
  if (!client) {
    console.log(JSON.stringify(body, null, 1));
    return null;
  }
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: 'low', format: zodOutputFormat(SummarySchema) },
    messages: [{ role: 'user', content: `נתוני ${label}:\n${JSON.stringify(body)}` }],
  });
  if (response.stop_reason === 'refusal') throw new Error(`Refused: ${response.stop_details?.explanation || 'no detail'}`);
  if (response.stop_reason === 'max_tokens') throw new Error('Summary cut off at max_tokens');
  if (!response.parsed_output) throw new Error('Model output did not match the schema');
  return { ...response.parsed_output, model: MODEL, generatedAt: new Date().toISOString() };
}

function readStore() {
  try {
    return JSON.parse(fs.readFileSync(OUT_JSON, 'utf8'));
  } catch {
    return { days: {}, weeks: {} };
  }
}

function trim(obj) {
  return Object.fromEntries(Object.keys(obj).sort().reverse().slice(0, KEEP).map((k) => [k, obj[k]]));
}

function writeStore(store) {
  const clean = { days: trim(store.days), weeks: trim(store.weeks) };
  fs.writeFileSync(OUT_JSON, `${JSON.stringify(clean, null, 2)}\n`);
  fs.writeFileSync(OUT_JS, `window.HEBREWS_SUMMARIES = ${JSON.stringify(clean)};\n`);
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const dayArg = args.includes('--day') ? args[args.indexOf('--day') + 1] : null;
  const dryRun = args.includes('--dry-run');

  if (!dryRun && !process.env.ANTHROPIC_API_KEY) {
    console.log('::warning::ANTHROPIC_API_KEY is not set, skipping the daily summary.');
    return;
  }

  const HB = loadModel();
  const matches = loadMatches(HB);
  const awards = HB.buildAwards(matches);
  const today = HB.gamingDay(Date.now() / 1000);
  const thisWeek = HB.weekStart(today);
  const store = readStore();
  const client = dryRun ? null : new Anthropic();

  const day = dayArg ? awards.days.find((d) => d.key === dayArg) : awards.days.find((d) => d.key < today);
  if (day && (force || !store.days[day.key])) {
    const dayMatches = matches.filter((m) => HB.gamingDay(m.timestamp) === day.key);
    const result = await summarize(client, `יום המשחקים ${day.key}`, day, dayMatches);
    if (result) store.days[day.key] = result;
    console.log(`Day ${day.key}: summary for ${day.rows.length} players`);
  } else {
    console.log(day ? `Day ${day.key} already summarized` : 'No finished gaming day with matches');
  }

  const week = awards.weeks.find((w) => w.key < thisWeek);
  if (week && (force || !store.weeks[week.key])) {
    const weekMatches = matches.filter((m) => HB.weekStart(HB.gamingDay(m.timestamp)) === week.key);
    const result = await summarize(client, `השבוע שהתחיל ב-${week.key}`, week, weekMatches);
    if (result) store.weeks[week.key] = result;
    console.log(`Week ${week.key}: summary for ${week.rows.length} players`);
  }

  if (!dryRun) writeStore(store);
}

main().catch((error) => {
  if (error instanceof Anthropic.AuthenticationError) console.error('::error::ANTHROPIC_API_KEY was rejected.');
  else if (error instanceof Anthropic.RateLimitError) console.error('::error::Rate limited by the Claude API.');
  else if (error instanceof Anthropic.APIError) console.error(`::error::Claude API error ${error.status}: ${error.message}`);
  else console.error(`::error::${error.message}`);
  process.exit(1);
});
