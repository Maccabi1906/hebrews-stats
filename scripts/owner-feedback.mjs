/*
 * The owner's feedback on the coach's texts (owner, 2026-12-14: "training" the coach and the assistant).
 * The model itself cannot be trained here. What improves it is what it is shown: every remark the owner makes about a
 * sentence or a conclusion is saved in scripts/owner-feedback.json as a "not like this / like this" pair with the reason,
 * and goes into every summary after it (coach, assistant coach and game plan). Unlike the phrasebook, which is sampled,
 * the owner's remarks are always sent: the newest ones in full, and a few of the older ones in turn.
 * An item may carry "ban": exact phrases that send a draft back (feedbackChecks).
 * No packages here, and no digits in the texts: a number in the prompt is treated as data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'owner-feedback.json');
const NEWEST = 10;
const OLDER = 4;
const clean = (t) => String(t || '').replace(/\d+([.,]\d+)?/g, '#').trim();

export function loadFeedback() {
  try {
    const items = JSON.parse(fs.readFileSync(FILE, 'utf8')).items;
    return Array.isArray(items) ? items.filter((i) => i && (i.good || i.bad || i.why)) : [];
  } catch { return []; }
}

/** The block added to the coach's prompt and to the assistant's review. Empty when there is no feedback. */
export function feedbackBlock(items = loadFeedback(), rand = Math.random) {
  if (!items.length) return '';
  const sorted = [...items].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const older = sorted.slice(NEWEST).map((v) => [rand(), v]).sort((a, b) => a[0] - b[0]).slice(0, OLDER).map(([, v]) => v);
  const line = (i) => [`- ${clean(i.about) || 'הערה'}:`, i.bad ? `לא: "${clean(i.bad)}"` : '', i.good ? `כן: "${clean(i.good)}"` : '', i.why ? `למה: ${clean(i.why)}` : ''].filter(Boolean).join(' ');
  return `\n\nמשוב של בעל הקבוצה על טקסטים קודמים שלך. זה הטעם שלו, והוא גובר על כל דוגמה אחרת. למד מהסיבה, לא מהמילים: אל תעתיק את המשפטים, והחל את אותו עיקרון על כל משפט דומה:\n${[...sorted.slice(0, NEWEST), ...older].map(line).join('\n')}`;
}

/** Exact phrases the owner rejected ("ban" on an item) that appear in a draft. */
export function feedbackChecks(data, items = loadFeedback()) {
  const text = JSON.stringify(data || '');
  const out = [];
  items.forEach((i) => (i.ban || []).forEach((p) => { if (p && text.includes(p)) out.push(`בעל הקבוצה פסל את הניסוח "${p}"${i.good ? `. כך כן: "${clean(i.good)}"` : ''}`); }));
  return out;
}
