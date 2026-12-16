/*
 * Faster summaries without dropping a single check (at the owner's request). Three things, all plain code, no tokens:
 *   1. autoFix: slips with one right answer are fixed in code instead of a rewrite: a semicolon becomes a full stop, and the
 *      translated phrases that have a fixed replacement ("על מנת" -> "כדי") are replaced. A rewrite is left for what needs judgement.
 *   2. Lessons: every reason a draft was rejected is counted (lessons in data/summaries.json). The coach gets his most frequent
 *      recent mistakes in the prompt before he writes, so with time the first draft passes and retries become rare.
 *   3. The retry itself is a fix, not a new summary: the coach gets his draft and the reasons, changes only what was rejected,
 *      and thinks less (effort low). The data and every check stay the same.
 */

const FIXED = [
  [/\s*;\s*/g, '. '],
  [/על מנת/g, 'כדי'],
  [/במידה ו/g, 'אם '],
  [/היות ו/g, 'כי '],
  [/בסופו של יום,?\s*/g, ''],
  [/באופן משמעותי/g, 'הרבה'],
  [/(^|\s)ששה(?=\s|$)/g, '$1שישה'],
  [/(^|[^\u0590-\u05FF])(ו?)שחקת(?![\u0590-\u05FF])/g, '$1$2שיחקת'], /* not inside "משחקת" */
  [/הכדור נגמר לך/g, 'איבדת את הכדור'],
  /* "חלוצה" is not a position in Hebrew football talk (owner): up front is "בהתקפה" or "עמדת החלוץ". */
  [/(^|[\s"(])(ו?)ב(?:ה)?חלוצה/g, '$1$2בהתקפה'],
  [/(^|[\s"(])(ו?)ל(?:ה)?חלוצה/g, '$1$2לעמדת החלוץ'],
  [/(^|[\s"(])(ו?)מה?חלוצה/g, '$1$2מעמדת החלוץ'],
  [/(^|[\s"(])(ו?)החלוצה/g, '$1$2עמדת החלוץ'],
  [/(^|[\s"(])(ו?)חלוצה(?=[\s.,:!?")]|$)/g, '$1$2עמדת החלוץ'],
  /* "בחלוץ" for a position is not Hebrew (owner, 2026-12-15): he plays "כחלוץ". */
  [/(^|[\s"(])(ו?)בחלוץ(?=[\s.,:!?")]|$)/g, '$1$2כחלוץ'],
];

/** The draft with the one-answer slips fixed. Names (key "name") are never touched. */
export function autoFix(value, key = '') {
  if (typeof value === 'string') return key === 'name' ? value : FIXED.reduce((t, [re, to]) => t.replace(re, to), value).replace(/\s{2,}/g, ' ').trim();
  if (Array.isArray(value)) return value.map((v) => autoFix(v));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, autoFix(v, k)]));
  return value;
}

/** One rejection reason as a lesson: the general rule, without the numbers or names of this one summary. */
export function lessonKey(reason) {
  if (reason.startsWith('אצל ') && reason.includes('שחקן אחר')) return 'מספר של שחקן אחר יוחס לשחקן';
  const assistant = reason.match(/^עוזר המאמן \([^)]*\):\s*(.*)/);
  if (assistant) return `עוזר המאמן: ${assistant[1].replace(/\d+([.,]\d+)?/g, '#').slice(0, 60)}`;
  return reason.split(/[:：]/)[0].replace(/\d+([.,]\d+)?/g, '#').trim().slice(0, 140);
}

/** Counts this summary's rejection reasons into the lessons. Returns the new lessons (the input is not changed). */
export function learn(lessons = {}, reasons = []) {
  const now = new Date().toISOString();
  const out = { ...lessons };
  for (const key of new Set(reasons.map(lessonKey))) out[key] = { count: (out[key]?.count || 0) + 1, last: now, example: reasons.find((r) => lessonKey(r) === key).slice(0, 220) };
  /* Keep the 40 that came most recently, so an old habit he has dropped stops being repeated to him. */
  return Object.fromEntries(Object.entries(out).sort(([, a], [, b]) => b.last.localeCompare(a.last)).slice(0, 40));
}

/** The mistakes he made most in the last 30 days, for the prompt. Empty while there are none. */
export function lessonsBlock(lessons = {}, max = 6) {
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const top = Object.values(lessons).filter((l) => l.last >= since).sort((a, b) => b.count - a.count).slice(0, max);
  if (!top.length) return '';
  return `\n\nהטעויות שחזרו אצלך בסיכומים האחרונים, ובגללן כתבת מחדש. הימנע מהן כבר בכתיבה הראשונה:\n${top.map((l) => `- ${l.example.replace(/\d+([.,]\d+)?/g, '#')}${l.count >= 3 ? ' (חוזר הרבה)' : ''}`).join('\n')}`;
}
