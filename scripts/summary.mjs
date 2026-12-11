/*
 * Writes a Hebrew per-player summary for every finished block of 10 matches (matches 1-10, 11-20, ...)
 * with Claude Haiku, from our own performance index. Output: data/summaries.json + data/summaries.js.
 * Auth, first match wins:
 *   CLAUDE_CODE_OAUTH_TOKEN  from `claude setup-token`; runs on the Claude subscription, no extra cost.
 *   ANTHROPIC_API_KEY        pay-as-you-go API key.
 * With neither, it warns and exits cleanly so the hourly site keeps working.
 *
 * Usage: node scripts/summary.mjs [--block N] [--force] [--dry-run]
 * Without --block it writes the missing blocks, newest first, at most MAX_PER_RUN of them.
 * --dry-run prints what would be sent to the model and calls nothing.
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { loadModel, loadMatches, root } from './load-model.mjs';

const MODEL = 'claude-haiku-5-5';
const OUT_JSON = path.join(root, 'data/summaries.json');
const OUT_JS = path.join(root, 'data/summaries.js');
const KEEP = 60; /* blocks kept in the file */
const MAX_PER_RUN = 3;

const SummarySchema = z.object({
  headline: z.string().describe('כותרת קצרה לתקופה, עד 10 מילים'),
  team: z.string().describe('2-3 משפטים על הקבוצה בתקופה: תוצאות ומה בלט בנתונים'),
  players: z.array(z.object({
    name: z.string().describe('שם השחקן בדיוק כפי שהופיע בנתונים'),
    conclusion: z.string().describe('המסקנה העיקרית מ-10 המשחקים, 2-3 משפטים עם מספרים'),
    keyStats: z.array(z.object({
      label: z.string().describe('שם הנתון בעברית, קצר'),
      value: z.string().describe('הערך כפי שמופיע בנתונים, למשל "63%" או "12"'),
    })).describe('4-6 הנתונים שעליהם נשענת המסקנה'),
    strengths: z.array(z.string()).describe('1-3 נקודות חוזק, כל אחת עם מספר ועם מה שזה נותן לקבוצה'),
    critique: z.array(z.string()).describe('1-3 הערות ביקורת, כל אחת עם מספר ועם ההשפעה על הקבוצה: מה זה עולה לנו או מה זה נותן'),
    focus: z.array(z.string()).describe('1-3 דברים להמשיך להתמקד בהם ב-10 המשחקים הבאים, מעשיים'),
  })),
});

const SYSTEM = `אתה אנליסט של קבוצת EA SPORTS FC Pro Clubs בשם The Hebrews. כותבים בעברית, לחברים בקבוצה.
מקבלים JSON עם נתוני 10 המשחקים. כל השדות כבר בעברית: לכל שחקן "סכומים", "אחוזים" (כבר מחושבים, עם המספרים שמאחוריהם), ו"מדד ביצוע" שמחושב מהפעולות.
הציון של EA לא משמש אותנו ואין להזכיר אותו.

מילון מונחים (להשתמש במילים האלה בדיוק):
- בישול: המסירה האחרונה לפני שער.
- בישול שני: המסירה שלפני הבישול. לא לחבר בישולים ובישולים שניים למספר אחד ולא לקרוא להם "מצבי כיבוש".
- עקיפת שחקן: כדרור שעבר יריב. זה לא בישול.
- כדור עומק: מסירה אל מאחורי קו ההגנה של היריב.
- חטיפה: יירוט של מסירה של היריב. זכייה בכדור: לקיחת כדור מהיריב בכל דרך.
- איבוד: כדור שעבר ליריב, מחולק לשליש הגנה / אמצע / התקפה.

כללים:
- כל טענה נשענת על מספר מהנתונים, ומעתיקים מספרים ואחוזים כמו שהם. אסור לחשב אחוז חדש ואסור להמציא נתון.
- שופטים לפי כל הנתונים יחד: ניצול מצבים, דיוק בעיטות, דיוק מסירות, כדורי עומק, בישולים ובישולים שניים, תיקולים, חטיפות, זכיות בכדור, איבודים (ובמיוחד בשליש ההגנה), עבירות וכרטיסים.
- לכל ביקורת ולכל חוזקה להסביר את ההשפעה על הקבוצה, בשפה מקצועית של מאמן. למשל: איבוד בשליש ההגנה פותח מתפרצת ליריבה קרוב לשער שלנו; איבוד בשליש ההתקפה עוצר מתקפה ומחזיר את היריבה למשחק; ניצול מצבים נמוך מבזבז את העבודה של הקבוצה שבנתה את המצב; כרטיס צהוב מגביל את השחקן בתיקולים ומסכן הרחקה; חטיפות וזכיות בכדור מתחילות מתקפות ומורידות לחץ מההגנה.
- העמדה היא העמדה שהשחקן שיחק בה הכי הרבה. לא לקרוא לשחקן שוער אם העמדה שלו אינה שוער, ולא לשפוט שחקן שדה לפי הצלות.
- שחקן עם מעט משחקים: לציין שהמדגם קטן.
- הכל בעברית, בלי מילים באנגלית חוץ משמות שחקנים וקבוצות.
- בנתונים המרכזיים (keyStats): כל נתון בכרטיס משלו, ערך אחד לכל כרטיס, בלי חיבור של שני נתונים עם "+".
- טון ענייני וחברי, בלי הגזמות ובלי אימוג'י. משפטים קצרים.
- להחזיר שחקן אחד לכל שחקן בנתונים, באותו סדר.`;

/* Hebrew names for the totals, so the model never sees (or repeats) English field names. */
const TOTALS_HE = [
  ['goals', 'שערים'], ['assists', 'בישולים'], ['secondAssists', 'בישולים שניים'], ['shots', 'בעיטות'],
  ['shotsOn', 'בעיטות למסגרת'], ['passesmade', 'מסירות מוצלחות'], ['passattempts', 'ניסיונות מסירה'],
  ['throughBalls', 'כדורי עומק'], ['tacklesmade', 'תיקולים מוצלחים'], ['tackleattempts', 'ניסיונות תיקול'],
  ['interceptions', 'חטיפות'], ['possessionWon', 'זכיות בכדור'], ['possessionLost', 'איבודים'],
  ['lostDef', 'איבודים בשליש ההגנה'], ['lostMid', 'איבודים באמצע'], ['lostAtt', 'איבודים בשליש ההתקפה'],
  ['beats', 'עקיפות שחקן'], ['dribbles', 'כדרורים מוצלחים'], ['foulsConceded', 'עבירות'],
  ['yellows', 'כרטיסים צהובים'], ['redcards', 'כרטיסים אדומים'], ['saves', 'הצלות'],
];

const POS_HE = { goalkeeper: 'שוער', defender: 'הגנה', midfielder: 'קישור', forward: 'התקפה' };
const PART_HE = { attack: 'התקפה', passing: 'מסירות', defense: 'הגנה', possession: 'איבודים', discipline: 'משמעת', team: 'תוצאה ושער נקי' };

/* "63% (12 מתוך 19)": the percentage with the counts behind it, so nothing needs computing. */
const ratio = (made, total) => (total ? `${Math.round((made / total) * 100)}% (${made} מתוך ${total})` : 'אין נתון');

function percentages(t, games) {
  return {
    'ניצול מצבים (שערים מתוך בעיטות)': ratio(t.goals || 0, t.shots || 0),
    'דיוק בעיטות (למסגרת מתוך בעיטות)': ratio(t.shotsOn || 0, t.shots || 0),
    'דיוק מסירות': ratio(t.passesmade || 0, t.passattempts || 0),
    'הצלחת תיקולים': ratio(t.tacklesmade || 0, t.tackleattempts || 0),
    'איבודים למשחק': games ? Math.round(((t.possessionLost || 0) / games) * 10) / 10 : 0,
  };
}

function payload(period, label) {
  return {
    'תקופה': label,
    'משחקים בתקופה': period.matches,
    'המצטיין לפי המדד': period.winner?.name || null,
    'שחקנים': period.rows.map((r) => ({
      'שם': r.name,
      'עמדה': POS_HE[r.pos] || r.pos,
      'משחקים': r.games,
      'ניצחונות': r.wins,
      'מדד ביצוע ממוצע למשחק': r.index,
      'מדד במשחק הכי טוב': r.best,
      'פירוק המדד למשחק': Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [PART_HE[k] || k, v])),
      'סכומים': Object.fromEntries(TOTALS_HE.map(([k, he]) => [he, r.totals[k] || 0])),
      'אחוזים': percentages(r.totals, r.games),
    })),
  };
}

function matchList(matches) {
  const RESULT_HE = { W: 'ניצחון', D: 'תיקו', L: 'הפסד' };
  return matches.map((m) => ({ 'יריבה': m.opponent.name, 'תוצאה': `${m.gf}-${m.ga}`, 'סיום': RESULT_HE[m.result] || m.result }));
}

/* An API key in the environment would take precedence over the subscription token, so drop it. */
function subscriptionEnv() {
  const { ANTHROPIC_API_KEY: _ignored, ...rest } = process.env;
  return rest;
}

/* Claude Code in print mode, signed in with the subscription token. No tools, one turn, schema-checked JSON. */
function summarizeWithSubscription(prompt) {
  /* The CLI's validator doesn't know zod's draft 2020-12 meta-schema URL; the schema itself is plain. */
  const { $schema: _meta, ...plain } = z.toJSONSchema(SummarySchema);
  const schema = JSON.stringify(plain);
  const run = spawnSync('claude', [
    '-p', '--model', MODEL, '--output-format', 'json', '--tools', '', '--no-session-persistence',
    '--system-prompt', SYSTEM, '--json-schema', schema,
  ], { input: prompt, env: subscriptionEnv(), encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, timeout: 5 * 60 * 1000 });
  if (run.error) throw new Error(`Could not run the claude CLI: ${run.error.message}`);
  let out;
  try {
    out = JSON.parse(run.stdout);
  } catch {
    throw new Error(`claude CLI returned no JSON (exit ${run.status}): ${(run.stderr || run.stdout).slice(0, 300)}`);
  }
  if (out.is_error) throw new Error(`claude CLI error: ${String(out.result).slice(0, 300)}`);
  const raw = out.structured_output ?? JSON.parse(out.result);
  const parsed = SummarySchema.safeParse(raw);
  if (!parsed.success) throw new Error(`Summary did not match the schema: ${parsed.error.message.slice(0, 300)}`);
  return parsed.data;
}

async function summarize(client, label, period, matches) {
  const body = { ...payload(period, label), 'המשחקים': matchList(matches) };
  if (!client) {
    console.log(JSON.stringify(body, null, 1));
    return null;
  }
  const prompt = `נתוני ${label}:\n${JSON.stringify(body)}`;
  if (client === 'subscription') {
    return { ...summarizeWithSubscription(prompt), model: MODEL, generatedAt: new Date().toISOString() };
  }
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: 'low', format: zodOutputFormat(SummarySchema) },
    messages: [{ role: 'user', content: prompt }],
  });
  if (response.stop_reason === 'refusal') throw new Error(`Refused: ${response.stop_details?.explanation || 'no detail'}`);
  if (response.stop_reason === 'max_tokens') throw new Error('Summary cut off at max_tokens');
  if (!response.parsed_output) throw new Error('Model output did not match the schema');
  return { ...response.parsed_output, model: MODEL, generatedAt: new Date().toISOString() };
}

function readStore() {
  try {
    const stored = JSON.parse(fs.readFileSync(OUT_JSON, 'utf8'));
    return { blocks: stored.blocks || {} };
  } catch {
    return { blocks: {} };
  }
}

function writeStore(store) {
  const keys = Object.keys(store.blocks).sort((a, b) => Number(b) - Number(a)).slice(0, KEEP);
  const clean = { blocks: Object.fromEntries(keys.map((k) => [k, store.blocks[k]])) };
  fs.writeFileSync(OUT_JSON, `${JSON.stringify(clean, null, 2)}\n`);
  fs.writeFileSync(OUT_JS, `window.HEBREWS_SUMMARIES = ${JSON.stringify(clean)};\n`);
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const blockArg = args.includes('--block') ? args[args.indexOf('--block') + 1] : null;
  const dryRun = args.includes('--dry-run');

  const useSubscription = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN);
  if (!dryRun && !useSubscription && !process.env.ANTHROPIC_API_KEY) {
    console.log('::warning::Neither CLAUDE_CODE_OAUTH_TOKEN nor ANTHROPIC_API_KEY is set, skipping the summary.');
    return;
  }

  const HB = loadModel();
  const blocks = HB.buildBlocks(loadMatches(HB)).filter((b) => b.complete);
  const store = readStore();
  const client = dryRun ? null : useSubscription ? 'subscription' : new Anthropic();

  const todo = blockArg
    ? blocks.filter((b) => b.key === blockArg && (force || !store.blocks[b.key]))
    : blocks.filter((b) => !store.blocks[b.key]).slice(0, MAX_PER_RUN);
  if (!todo.length) {
    console.log('No new block of 10 matches to summarize');
    return;
  }
  for (const block of todo) {
    const result = await summarize(client, `משחקים ${block.first}-${block.last}`, block, block.games);
    if (result) store.blocks[block.key] = { ...result, first: block.first, last: block.last };
    console.log(`Block ${block.key} (matches ${block.first}-${block.last}): summary for ${block.rows.length} players`);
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
