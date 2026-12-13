/*
 * When a gaming day is over, so its day summary can be written (owner, 2026-12-13): three hours without a match (the rule that
 * ends a session), or, once midnight (Israel time) has passed after the day's date, half an hour without a match. A match that
 * joins the day later still rewrites the summary (its match count changes). No packages: pending-summary.mjs imports this, and
 * update.yml runs it without `npm ci`.
 */
export const DAY_OVER_SECONDS = 3 * 3600;
export const AFTER_MIDNIGHT_QUIET_SECONDS = 30 * 60;

const israelDate = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

/** dayKey "YYYY-MM-DD", lastMatch in seconds, now in seconds. */
export function dayOver(dayKey, lastMatch, now = Math.floor(Date.now() / 1000)) {
  const quiet = now - lastMatch;
  if (quiet >= DAY_OVER_SECONDS) return true;
  return israelDate(now * 1000) > dayKey && quiet >= AFTER_MIDNIGHT_QUIET_SECONDS;
}
