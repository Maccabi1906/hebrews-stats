/*
 * The owner's weekly status report (at his request), every Thursday morning, written on Sonnet: the project's status,
 * what changed this week, how the system and its two agents (Avi Nimni the coach, Yoav Ziv the assistant) are learning,
 * what they argued about at first and what they agree on now, what the data taught us, and conclusions.
 * Everything is gathered and computed in code (no gathering agent, no tools); one Sonnet call writes it.
 * Saved as docs/status/<date>.md, with a snapshot in docs/status/state.json so next week's report can compare.
 * The workflow (status-report.yml) also opens it as a GitHub issue, which GitHub emails to the owner.
 *
 * Usage: node scripts/status-report.mjs [--dry-run]   (RUNS_JSON = optional file with this week's workflow runs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { loadModel, loadMatches, root } from './load-model.mjs';
import { learnedFindings } from './team-memory.mjs';
import { autoFix } from './coach-lessons.mjs';
import { MODELS, pickClient, callClaude, readStore, writeStore, addUsage, weekKey } from './summary-core.mjs';

const MODEL = MODELS.sonnet; /* the owner asked for this report on Sonnet */
const DIR = path.join(root, 'docs/status');
const STATE = path.join(DIR, 'state.json');
const DAY = 86400 * 1000;
const count = (list) => list.reduce((o, k) => ({ ...o, [k]: (o[k] || 0) + 1 }), {});

/* This week's entries in docs/CHANGELOG.md: the version headers dated in the last 7 days, with their lines. */
function changelogSince(sinceIso) {
  const text = fs.readFileSync(path.join(root, 'docs/CHANGELOG.md'), 'utf8');
  return text.split(/^## /m).slice(1).map((block) => {
    const [head, ...lines] = block.trim().split('\n');
    const date = (head.match(/(\d{4}-\d{2}-\d{2})/) || [])[1];
    return { version: head.trim(), date, items: lines.map((l) => l.replace(/^-\s*/, '').trim()).filter(Boolean) };
  }).filter((v) => v.date && v.date >= sinceIso);
}

/* How the coach and his assistant are working together, from what is saved: the plan debate, the staff meeting, the review notes. */
function staffRelationship(store) {
  const plans = Object.values(store.plans || {}).sort((a, b) => a.version - b.version);
  const staff = Object.values(store.staff || {}).sort((a, b) => a.matches - b.matches);
  const reviewNotes = Object.entries(store.lessons || {}).filter(([k]) => k.startsWith('עוזר המאמן'));
  return {
    'תוכניות משחק': plans.map((p) => ({
      'גרסה': p.version, 'על סמך משחקים': p.matches, 'נכתבה': p.generatedAt,
      'תשובות המאמן להצעות העוזר': count((p.discussion?.reply?.replies || []).map((r) => r.stance)),
      'תשובות העוזר למאמן': count((p.discussion?.rebuttal?.replies || []).map((r) => r.stance)),
      'האתגרים שהעוזר הציב למאמן': p.discussion?.proposal?.challenges || [],
      'נושאי ויכוח ואיך הוכרעו': (p.debate || []).map((d) => ({ 'נושא': d.topic, 'העוזר': d.assistant, 'המאמן': d.coach, 'הוחלט': d.decision })),
      'ההחלטה': p.headline,
    })),
    'פגישות צוות': staff.map((s) => ({ 'אחרי משחקים': s.matches, 'כותרת': s.headline, 'ממצאי העוזר': s.assistant?.overall || null, 'הסכמות': s.agreements || [] })),
    'הערות העוזר על טיוטות של המאמן (לפני פרסום)': reviewNotes.map(([k, v]) => ({ 'נושא': k.replace(/^עוזר המאמן\s*/, ''), 'פעמים': v.count, 'דוגמה': v.example?.slice(0, 220) })),
  };
}

/* What the code checks keep rejecting, and whether the first drafts are getting cleaner. */
function systemLearning(store) {
  const lessons = Object.entries(store.lessons || {}).map(([k, v]) => ({ 'טעות': k, 'פעמים': v.count, 'לאחרונה': v.last?.slice(0, 10) }));
  return {
    'טעויות שהבדיקות בקוד תפסו (נספרות ונשלחות למאמן לפני כל כתיבה)': lessons.sort((a, b) => b['פעמים'] - a['פעמים']).slice(0, 15),
    'סך הכל פסילות שנספרו': lessons.reduce((n, l) => n + l['פעמים'], 0),
  };
}

function teamWeek(HB, matches, sinceMs) {
  const week = matches.filter((m) => m.timestamp * 1000 >= sinceMs);
  const r = count(week.map((m) => m.result));
  return {
    'משחקי ליגה ופלייאוף עד היום': matches.length,
    'משחקים השבוע': week.length,
    'מאזן השבוע (ניצחונות-תיקו-הפסדים)': `${r.W || 0}-${r.D || 0}-${r.L || 0}`,
    'שערים השבוע (שלנו-שלהם)': `${week.reduce((n, m) => n + m.gf, 0)}-${week.reduce((n, m) => n + m.ga, 0)}`,
    'שחקנים ששיחקו השבוע': [...new Set(week.flatMap((m) => m.ourPlayers.filter((p) => p.secondsPlayed > 0).map((p) => p.name)))],
  };
}

const ReportSchema = z.object({
  headline: z.string().describe('משפט אחד: איפה הפרויקט עומד השבוע'),
  status: z.string().describe('3-5 משפטים: סטטוס הפרויקט, מה עובד ומה עוד לא'),
  updates: z.array(z.string()).describe('העדכונים של השבוע, מקובצים לפי נושא, משפט לכל אחד, במילים של בעל הפרויקט ולא של קוד'),
  systemLearning: z.string().describe('3-5 משפטים: מצב הלמידה של המערכת: אילו טעויות הבדיקות תופסות, מה חוזר, ואם הטיוטות הראשונות נקיות יותר'),
  agents: z.object({
    learnedAboutEachOther: z.string().describe('2-4 משפטים: מה אבי ויואב לומדים אחד על השני (על מה העוזר מעיר שוב ושוב, איפה המאמן מקבל ואיפה עומד על שלו)'),
    disputesThen: z.array(z.string()).describe('על מה התווכחו בהתחלה, משפט לכל נושא'),
    agreeNow: z.array(z.string()).describe('על מה מסכימים היום, משפט לכל נושא'),
  }),
  dataLearning: z.string().describe('3-5 משפטים: מה למדנו מהנתונים על הקבוצה ועל השחקנים (ממצאים שחוזרים, שהתהפכו או שנחלשו, יעדים)'),
  conclusions: z.array(z.string()).describe('3-5 מסקנות'),
  comparedToLast: z.string().describe('2-3 משפטים: מה השתנה מול הדוח הקודם. אם אין דוח קודם: זו נקודת ההתחלה, ומה כדאי לבדוק בדוח הבא'),
  nextWeek: z.array(z.string()).describe('2-4 דברים שכדאי לשים לב אליהם בשבוע הבא'),
});

const SYSTEM = `אתה כותב לבעל הפרויקט דוח שבועי מפורט על אתר הסטטיסטיקות של הקבוצה שלו ב-EA SPORTS FC Pro Clubs. במערכת יש שני סוכנים: אבי נמני, המאמן שכותב את כל הסיכומים, ויואב זיו, עוזר המאמן שבודק אותו ומתווכח איתו. שניהם דמויות שכותב Claude.
מקבלים JSON שחושב בקוד: העדכונים מיומן הגרסאות, מצב הקבוצה, הדיונים וההסכמות בין המאמן לעוזר, מה הבדיקות בקוד תופסות, מה המערכת למדה על הקבוצה, השימוש בטוקנים, הריצות של השבוע, והתמונה מהדוח הקודם אם יש.
- עברית פשוטה וברורה, משפטים קצרים, בלי מונחים של קוד ובלי שמות קבצים. מספר רק כשהוא מוסיף, ותמיד עם הסבר על מה הוא.
- רק מה שבנתונים. אין המצאות. כשמשהו לא ידוע, אומרים את זה.
- כנה: מה עובד, מה לא, ומה עוד לא נבדק.
- עברית של כדורגל: "כחלוץ", "בהתקפה" או "בעמדת החלוץ", אף פעם לא "בחלוצה". בלי ז'רגון של פרשן ובלי תרגום מאנגלית.`;

/* The same one-answer fixes the coach gets ("בחלוצה" and the rest). A quoted word is a mention of the rule, so it stays. */
function fixReport(r) {
  const kept = [];
  const masked = JSON.parse(JSON.stringify(r).replace(/\\"[^"\\]{1,20}\\"/g, (m) => `@@${kept.push(m) - 1}@@`));
  return JSON.parse(JSON.stringify(autoFix(masked)).replace(/@@(\d+)@@/g, (_, i) => kept[i]));
}

function toMarkdown(r, date, data) {
  const list = (items) => items.map((t) => `- ${t}`).join('\n');
  return `# דוח שבועי: ${date}

**${r.headline}**

## סטטוס הפרויקט
${r.status}

## עדכונים השבוע
${list(r.updates)}

## מצב הלמידה של המערכת
${r.systemLearning}

## אבי נמני ויואב זיו
${r.agents.learnedAboutEachOther}

**על מה התווכחו בהתחלה**
${list(r.agents.disputesThen)}

**על מה מסכימים היום**
${list(r.agents.agreeNow)}

## מה למדנו מהנתונים
${r.dataLearning}

## מסקנות
${list(r.conclusions)}

## מול הדוח הקודם
${r.comparedToLast}

## לשבוע הבא
${list(r.nextWeek)}

---
${data['קבוצה']['משחקי ליגה ופלייאוף עד היום']} משחקי ליגה ופלייאוף עד היום. נכתב על ידי Claude (${MODEL}) מתוך נתונים שחושבו בקוד.
`;
}

/* --add-usage: count the report's tokens in this week's cap, on the freshest summaries.json. */
function addReportUsage() {
  const file = path.join(DIR, '.usage.json');
  if (!fs.existsSync(file)) return;
  writeStore(addUsage(readStore(), weekKey(), JSON.parse(fs.readFileSync(file, 'utf8')), MODEL));
  fs.unlinkSync(file);
}

async function main() {
  if (process.argv.includes('--add-usage')) { addReportUsage(); return; }
  const dryRun = process.argv.includes('--dry-run');
  const HB = loadModel();
  const matches = loadMatches(HB);
  const store = readStore();
  const now = Date.now();
  const date = new Date(now).toISOString().slice(0, 10);
  const prev = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : null;
  const since = prev?.date && prev.date < date ? new Date(prev.date).getTime() : now - 7 * DAY;
  const runs = process.env.RUNS_JSON && fs.existsSync(process.env.RUNS_JSON) ? JSON.parse(fs.readFileSync(process.env.RUNS_JSON, 'utf8')) : null;
  const data = {
    'תאריך': date,
    'מאז': new Date(since).toISOString().slice(0, 10),
    'עדכונים מיומן הגרסאות': changelogSince(new Date(since).toISOString().slice(0, 10)),
    'קבוצה': teamWeek(HB, matches, since),
    'המאמן ועוזר המאמן': staffRelationship(store),
    'למידת המערכת': systemLearning(store),
    'מה המערכת למדה על הקבוצה': learnedFindings(),
    'יעדים מההערכה האחרונה': Object.values(store.profiles || {}).sort((a, b) => b.matches - a.matches)[0]?.goalCheck || 'עוד אין: היעדים נבדקים בהערכה הבאה',
    'שימוש בטוקנים לפי שבוע (משוקלל לפי עלות, תקרה שבועית 570,000)': store.usage,
    'ריצות השבוע': runs,
    'הדוח הקודם': prev ? { 'תאריך': prev.date, 'כותרת': prev.headline, 'מסקנות': prev.conclusions, 'הסכמות אז': prev.agreeNow, 'ויכוחים אז': prev.disputesThen, 'משחקים אז': prev.matches, 'פסילות אז': prev.rejections } : null,
  };
  if (dryRun) { console.log(JSON.stringify(data, null, 1)); return; }
  const client = pickClient();
  if (!client) { console.log('::error::No CLAUDE_CODE_OAUTH_TOKEN or ANTHROPIC_API_KEY'); process.exit(1); }
  const { data: raw, usage } = await callClaude(client, { model: MODEL, effort: 'high', system: SYSTEM, schema: ReportSchema, prompt: `נתוני הדוח:\n${JSON.stringify(data)}` });
  const report = fixReport(raw);
  fs.mkdirSync(DIR, { recursive: true });
  /* The usage goes into the weekly cap in a separate step, right before the push, so it never clashes with a summary run. */
  fs.writeFileSync(path.join(DIR, '.usage.json'), JSON.stringify(usage));
  const md = toMarkdown(report, date, data);
  fs.writeFileSync(path.join(DIR, `${date}.md`), md);
  fs.writeFileSync(STATE, `${JSON.stringify({ date, headline: report.headline, conclusions: report.conclusions, agreeNow: report.agents.agreeNow, disputesThen: report.agents.disputesThen, matches: matches.length, rejections: data['למידת המערכת']['סך הכל פסילות שנספרו'] }, null, 1)}\n`);
  fs.writeFileSync(path.join(DIR, 'latest.md'), md);
  console.log(`Status report ${date} written (${(usage.output_tokens || 0)} output tokens)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
