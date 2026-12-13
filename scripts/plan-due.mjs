/*
 * When the next game plan is due. Kept apart from game-plan.mjs on purpose: pending-summary.mjs runs in update.yml
 * without `npm ci`, so anything it imports must not need packages (game-plan.mjs imports zod). When it did, the check
 * crashed, update.yml read the crash as "nothing pending", and new matches were left without a summary.
 */
export const PLAN_EVERY = 30;

/** The plan due now, or null: version 1 when there is none yet, then one every PLAN_EVERY matches after the last. */
export function planDue(store, matchCount) {
  const versions = Object.values(store.plans || {});
  if (!versions.length) return matchCount >= 10 ? { version: 1 } : null;
  const last = versions.sort((a, b) => b.version - a.version)[0];
  return matchCount - (last.matches || 0) >= PLAN_EVERY ? { version: last.version + 1 } : null;
}
