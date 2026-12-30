/*
 * Writes Hebrew summaries with SUMMARY_MODEL (matches, standouts, staff) and ANALYSIS_MODEL (day, profile, plan; summary-core.mjs) from our own performance index:
 *   - one per finished block of 10 matches (matches 1-10, 11-20, ...): per player, conclusion, stats, strengths, critique, focus;
 *   - one per match, from the 5 newest matches when this started and every match after them: why the result, per-player critique;
 *   - the day and week standouts' write-ups;
 *   - the coach's day summary, once a gaming day is over (3 hours without a match);
 *   - the coach's player profiles, every 15 league and playoff matches.
 * Output: data/summaries.json + data/summaries.js, data/coach-memory.json, data/team-memory.json.
 *
 * Auth, first match wins:
 *   CLAUDE_CODE_OAUTH_TOKEN  from `claude setup-token`; runs on the Claude subscription, no extra cost.
 *   ANTHROPIC_API_KEY        pay-as-you-go API key.
 * With neither, it warns and exits cleanly so the site update keeps working.
 *
 * Weekly cap: WEEKLY_TOKEN_CAP tokens per week (weighted by cost: a Haiku token counts 1/20 of a Sonnet token), minus
 * REPORT_RESERVE. Only the 10-match blocks stop at it; matches, standouts, day summaries and profiles always run.
 *
 * Usage: node scripts/summary.mjs [--block N] [--match ID] [--force] [--redo] [--redo-last N] [--ignore-cap] [--dry-run]
 * --dry-run prints what would be sent to the model and calls nothing.
 */
import Anthropic from '@anthropic-ai/sdk';
import { loadModel, loadMatches } from './load-model.mjs';
import { buildMemory, writeMemory } from './coach-memory.mjs';
import { lossContext } from './loss-context.mjs';
import { buildTeamMemory, matchInContext, updateTeamMemoryFile, learnedFindings } from './team-memory.mjs';
import { PERSONA, DaySchema, DAY_SYSTEM, dayPayload, ProfilesSchema, PROFILES_SYSTEM, profilesPayload, PROFILE_EVERY, ratioClaims, unverifiedNumbers, misattributedNumbers, unsupportedClaims, hebrewTells, reviewChecks, StandoutSchema, STANDOUT_SYSTEM, standoutPayload, SummarySchema, SYSTEM, payload, matchList, MatchSchema, MATCH_SYSTEM, matchPayload, callName, proName } from './summary-prompts.mjs';
import { phraseBlock, styleChecks } from './coach-phrasebook.mjs';
import { feedbackBlock, feedbackChecks } from './owner-feedback.mjs';
import { REVIEW_SYSTEM, ReviewSchema, reviewPrompt, reviewNotes, praiseCheck, toneChecks, STAFF_EVERY, staffSheet, STAFF_ASSISTANT_SYSTEM, StaffFindingsSchema, STAFF_COACH_SYSTEM, StaffSchema, staffAgreements } from './assistant-coach.mjs';
import { dayOver } from './day-over.mjs';
import { planDue, planSheet, PLAN_ASSISTANT_OPEN, PlanProposalSchema, PLAN_COACH_REPLY, PlanReplySchema, PLAN_ASSISTANT_REBUT, PlanRebuttalSchema, PLAN_COACH_DECIDE, PlanSchema } from './game-plan.mjs';
import { autoFix, learn, lessonsBlock } from './coach-lessons.mjs';
import { positionCompare, partnerships, lineupShapes, pairChecks, obviousChecks } from './position-compare.mjs';
import { goalMenu, goalCheck, goalChecks, measureNow, weeklyMissions } from './period-goals.mjs';
import { absenceChecks, buildAbsences, missingNow, withAbsences } from './absences.mjs';
import { SUMMARY_MODEL, ANALYSIS_MODEL, WEEKLY_TOKEN_CAP, REPORT_RESERVE, pickClient, callClaude, readStore, writeStore, addUsage, weekKey, withDisplayNames, onHold, FAIL_MAX, FAIL_WAIT_H } from './summary-core.mjs';

const MODEL = SUMMARY_MODEL;
const EFFORT = 'high'; /* more thinking before writing: better Hebrew and fewer slips, at a few more Haiku tokens */
const ANALYSIS_EFFORT = 'medium'; /* Sonnet costs 20 times a Haiku token, so it thinks at medium */
const MAX_BLOCKS_PER_RUN = 3;
const MAX_MATCHES_PER_RUN = 12;
const FIRST_MATCHES = 5; /* on the first run, summarize the 5 newest matches; after that every newer one */
/* The weekly coach report keeps the last REPORT_RESERVE tokens of the cap for itself. */
const CAP = WEEKLY_TOKEN_CAP - REPORT_RESERVE;

/* The team memory as the coach reads it: without the internal fields. */
const teamShown = ({ _findings, _perf, ...shown }) => shown;

async function main() {
  const args = process.argv.slice(2);
  const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
  const force = args.includes('--force');
  const dryRun = args.includes('--dry-run');
  const redo = args.includes('--redo'); /* rewrite every existing summary; nothing is saved unless the whole run succeeds */
  const ignoreCap = args.includes('--ignore-cap'); /* a manual run you asked for may go past the cap */
  const redoLast = Number(arg('--redo-last')) || 0; /* rewrite the summaries of only the N newest matches */
  const blockArg = arg('--block');
  const matchArg = arg('--match');
  const dayArg = arg('--day'); /* rewrite the coach's summary of this gaming day (YYYY-MM-DD), and nothing else of that day */

  const client = dryRun ? null : pickClient();
  if (!dryRun && !client) {
    console.log('::warning::Neither CLAUDE_CODE_OAUTH_TOKEN nor ANTHROPIC_API_KEY is set, skipping the summary.');
    return;
  }

  const HB = loadModel();
  const matches = loadMatches(HB);
  /* Fair comparison within each position (weighted by matches played) and partnerships, for the profiles and the game plan. */
  const fairCompare = (ms) => ({ 'השוואה בתוך העמדה (משוקלל לפי מספר המשחקים)': positionCompare(HB, ms), 'שיתופי פעולה (זוגות ששיחקו יחד)': partnerships(HB, ms, 3, callName, proName), 'הרכבים שחזרו (מי מהקבועים שיחק איפה, מ-3 משחקים)': lineupShapes(HB, ms, callName) });
  const periodChecks = (data, menu) => {
    const out = [];
    if (/(?:ב|ל)?משחק(?:ים)? (?:הבא|הקרוב|הבאים)/.test(JSON.stringify(data))) out.push('זו הערכה של תקופה: אין "במשחק הבא" או "במשחק הקרוב". כתוב מגמה ויעד עד ההערכה הבאה');
    /* Every target is the menu's number, on the list of its position (main, second or shared), within the counts allowed. */
    if (menu && menu !== true) out.push(...goalChecks(data, menu));
    return out;
  };
  /* The day summary sums up a day that is over (owner, 2026-12-15): no "next match", and no counting recipe for a player. */
  const dayChecks = (data) => {
    const out = []; const text = JSON.stringify(data);
    if (/(?:ב|ל)?משחק(?:ים)? (?:הבא|הקרוב|הבאים)/.test(text)) out.push('סיכום היום מסכם יום שנגמר: אין "במשחק הבא" או "במשחק הקרוב". כתוב על מה עובדים מעכשיו');
    if (/ספור לעצמך|תספור|אחרי איבוד אחד/.test(text)) out.push('זה מתכון טכני. אמור מה הבעיה עושה לקבוצה ותן כיוון (לשחרר מהר, תנועה לחבר), והשחקן ימצא את הפתרון');
    /* Last alignment (owner, 2026-12-15): the headline is a conclusion and not the day's record, a forward's many losses are
       not waved away, and every critique of a player ends with a direction. Word lists, so partial. */
    const head = String(data?.headline || '');
    if (['ניצח', 'תיקו', 'הפסד'].filter((w) => head.includes(w)).length >= 2) out.push('הכותרת היא מאזן של היום ולא מסקנה. כתוב בכותרת את המסקנה המרכזית של היום: מה קרה לנו ולמה');
    if (/נסלח/.test(text)) out.push('אל תכתוב שאיבודים "נסלחים": כמות גבוהה של איבודים של חלוץ היא כנראה בעיה. אמור מה היא עושה לקבוצה ותן כיוון (לשחרר מהר, תנועה לקשרים, לא לנסות לבד)');
    const DIRECTION = /שחרר|תנועה|זווית|חפש|בדוק|מצא|עבוד|נסה|תחשוב|שאל את עצמך|פנוי|כסה|מכס/;
    (data?.players || []).forEach((pl) => (pl.critique || []).forEach((c) => { if (c && !DIRECTION.test(c)) out.push(`הביקורת על ${pl.name} נעצרת בנתון או בציפייה. הוסף סיבה משוערת וכיוון לעבודה שמעודד אותו למצוא פתרון`); }));
    return out;
  };
  const opponentNames = [...new Set(matches.map((m) => m.opponent?.name).filter(Boolean))];
  let store = readStore();
  const week = weekKey();
  const spent = () => store.usage[week]?.tokens || 0;

  /* One item failing must not lose the ones already written: they are saved, and the run still ends as failed. */
  const failures = [];
  const fail = (what, error) => {
    failures.push(what); console.error(`::error::${what} failed: ${error.message}`);
    const prev = store.failures?.[what];
    store = { ...store, failures: { ...(store.failures || {}), [what]: { count: (prev?.count || 0) + 1, last: new Date().toISOString(), error: String(error.message).slice(0, 200) } } };
    if (!dryRun) writeStore(store);
  };
  const ok = (what) => { if (store.failures?.[what]) { const { [what]: _, ...rest } = store.failures; store = { ...store, failures: rest }; } };
  /* A manual run that names what to write always tries; the automatic run skips an item on hold (see onHold). */
  const manual = args.some((a) => a !== '--dry-run' && a.startsWith('--'));
  const held = (what) => {
    if (manual || !onHold(store, what)) return false;
    console.log(`::warning::${what} failed ${FAIL_MAX} times in a row; it waits ${FAIL_WAIT_H} hours before the next try.`);
    return true;
  };

  /* review: the assistant coach reads the draft before it is published. At the owner's request only for the bigger picture
     (the all-matches profiles and the 10-match blocks) and, since 2026-12-15, the day summary (owner: Avi and Yoav analyse the
     whole day together). Not for a single match. */
  async function ask(system, schema, prompt, body = null, { review = false, effort = EFFORT, period = null, day = false, model = MODEL } = {}) {
    if (!client) {
      console.log(prompt + phraseBlock() + feedbackBlock());
      return null;
    }
    let note = '';
    /* A fresh random handful from the phrasebook for this item, the same across its retries, and the latest staff agreements. */
    const phrases = phraseBlock() + staffAgreements(store) + lessonsBlock(store.lessons) + feedbackBlock();
    let reviewed = false;
    const rejected = [];
    for (let attempt = 1; ; attempt++) {
      const t0 = Date.now();
      /* The first draft thinks at full effort; a retry only fixes what was rejected, so it thinks less. */
      const r = await callClaude(client, { model, effort: attempt === 1 ? effort : 'low', system, schema, prompt: prompt + phrases + note });
      const usage = r.usage;
      const data = autoFix(r.data);
      store = addUsage(store, week, usage, model);
      const secs = Math.round((Date.now() - t0) / 1000);
      const tok = (usage?.input_tokens || 0) + (usage?.output_tokens || 0) + (usage?.cache_read_input_tokens || 0) + (usage?.cache_creation_input_tokens || 0);
      const bad = [...ratioClaims(data), ...hebrewTells(data), ...styleChecks(data, opponentNames), ...pairChecks(data, body), ...obviousChecks(data), ...feedbackChecks(data)];
      const unknown = unverifiedNumbers(data, `${system}\n${prompt}`);
      if (unknown.length) bad.push(`מספרים שלא מופיעים בנתונים: ${unknown.join(', ')}`);
      /* A period assessment (profile, plan) talks about the period until the next one, never the next match, and its targets are the menu's. */
      if (period) periodChecks(data, period).forEach((u) => bad.push(u));
      if (day) dayChecks(data).forEach((u) => bad.push(u));
      if (body) {
        unsupportedClaims(data, body).forEach((u) => bad.push(u));
        reviewChecks(data, body).forEach((u) => bad.push(u));
        praiseCheck(data, body).forEach((u) => bad.push(u));
        toneChecks(data, body).forEach((u) => bad.push(u));
        absenceChecks(data, body).forEach((u) => bad.push(u));
        const wrong = misattributedNumbers(data, body);
        wrong.forEach((w) => bad.push(`אצל ${w.name} כתבת ${w.numbers.join(', ')}, מספרים שמופיעים רק בנתונים של שחקן אחר. השתמש רק במספרים מהנתונים של השחקן עצמו (כולל הממוצע והגבוה ביותר של שאר השחקנים שבמספרים החריגים שלו), או ציין בשם את השחקן האחר`));
      }
      /* The assistant coach reads a draft that passed the code checks, once per item; the coach rewrites with his notes. */
      if (review && !bad.length && !reviewed && attempt < 3) {
        reviewed = true;
        try {
          const r = await callClaude(client, { model: MODEL, effort: 'medium', system: REVIEW_SYSTEM, schema: ReviewSchema, prompt: reviewPrompt(prompt, data) + feedbackBlock() });
          store = addUsage(store, week, r.usage, MODEL);
          const notes = reviewNotes(r.data);
          console.log(notes.length ? `Assistant coach: ${notes.length} notes` : 'Assistant coach: agreed');
          bad.push(...notes);
        } catch (error) { console.log(`::warning::Assistant coach review skipped: ${error.message}`); }
      }
      console.log(`  call ${attempt} (${model}): ${secs}s, ${tok} tokens (in ${usage?.input_tokens || 0}, cache write ${usage?.cache_creation_input_tokens || 0}, cache read ${usage?.cache_read_input_tokens || 0}, out ${usage?.output_tokens || 0}), system ${(system.length / 1000).toFixed(0)}k chars, prompt ${(prompt.length / 1000).toFixed(0)}k chars${bad.length ? `, rejected: ${bad.map((b) => b.slice(0, 80)).join(' | ')}` : ''}`);
      /* A second try with the problem named; after that the text is kept (and the warning shows in the log). */
      rejected.push(...bad);
      if (!bad.length || attempt >= 3) {
        if (rejected.length) store.lessons = learn(store.lessons, rejected);
        if (bad.length) console.log(`::warning::Unverified wording kept after ${attempt} tries: ${bad.join(' | ')}`);
        return { ...data, model, generatedAt: new Date().toISOString() };
      }
      note = `\n\nזו הטיוטה שכתבת:\n${JSON.stringify(data)}\n\nהיא נפסלה בגלל: ${bad.map((b) => `"${b}"`).join(', ')}. אל תכתוב סיכום חדש: תקן רק את המשפטים שנפסלו, והשאר את כל השאר כמו שהוא. הערה של עוזר המאמן שלא מתאימה לנתונים: השאר את המשפט שלך. אסור לכתוב "פי", אסור לכתוב מספר שלא מופיע בנתונים, ואסור לטעון דבר שאין עליו נתון. החזר את כל ה-JSON המתוקן.`;
    }
  }

  /* Blocks of 10 first: they are the bigger picture and come once per 10 matches. */
  const blocks = HB.buildBlocks(matches).filter((b) => b.complete);
  const blockTodo = redoLast
    ? []
    : redo
    ? []
    : blockArg
    ? blocks.filter((b) => b.key === blockArg && (force || !store.blocks[b.key]))
    : []; /* the 10-match summaries stopped at the owner's request (2026-12-13): only by hand, with --block N */

  /* Matches: the 5 newest when this started, then every newer one. */
  const newestFirst = [...matches].sort((a, b) => b.timestamp - a.timestamp);
  if (!store.matchesSince && newestFirst.length) {
    store.matchesSince = newestFirst[Math.min(FIRST_MATCHES, newestFirst.length) - 1].timestamp;
  }
  const matchTodo = redoLast
    ? newestFirst.slice(0, redoLast).filter((m) => store.matches[m.id])
    : redo
    ? newestFirst.filter((m) => store.matches[m.id])
    : matchArg
    ? newestFirst.filter((m) => String(m.id) === matchArg && (force || !store.matches[m.id]))
    : newestFirst.filter((m) => m.timestamp >= store.matchesSince && !store.matches[m.id]).slice(0, MAX_MATCHES_PER_RUN);

  /* The day's and the week's standout each get a warm write-up, rewritten when a match joins the period or the winner changes. */
  const awards = HB.buildAwards(matches);
  /* The week's write-up only for a finished week (owner, 2026-12-14): the running week has a leader, not a standout. */
  /* The day's write-up is written once, when the day is over (owner, 2026-12-14; it was rewritten with every match of the day,
     17 calls on a 17-match day), and again only if a late match joins the day or the winner changes. */
  const nowS = Math.floor(Date.now() / 1000);
  const dayIsOver = (d) => dayOver(d.key, Math.max(...matches.filter((m) => HB.dayOf(m) === d.key).map((m) => m.timestamp)), nowS);
  /* --redo-last rewrites the day texts only of the days those matches belong to (owner asked for "today's matches"), not older days or the week. */
  const redoDays = new Set(redoLast ? newestFirst.slice(0, redoLast).map((m) => HB.dayOf(m)) : []);
  const standoutTodo = [...awards.days.slice(0, 2).filter(dayIsOver).map((d) => ['day', d]), ['week', awards.weeks.find((w) => w.done)]]
    .filter(([, period]) => period?.winner)
    .map(([kind, period]) => ({ kind, period, id: `${kind}:${period.key}` }))
    .filter(({ kind, id, period }) => {
      const cur = store.standouts?.[id];
      /* The store keeps the FIFA name (writeStore runs withDisplayNames on every field but `name`), the awards the gamertag:
         compare both, or every run rewrote the day and week standout texts for nothing. */
      const sameWinner = cur && (cur.winner === period.winner.name || cur.winner === withDisplayNames(period.winner.name));
      if (redo || (kind === 'day' && redoDays.has(period.key)) || !cur || !sameWinner) return true;
      if (cur.matches === period.matches) return false;
      /* A finished day is rewritten only when a late match joined it. A week is rewritten at most once per gaming day. */
      const dayOf = (ms) => HB.gamingDay(Math.floor(ms / 1000));
      return kind === 'day' || dayOf(Date.parse(cur.generatedAt)) !== dayOf(Date.now());
    });

  /* The coach's day summary, once the day is over (day-over.mjs: no match for 3 hours, or past midnight with none for half an hour).
     Written for the newest finished days that have none, or again if a late match joined the day. */
  const dayTodo = awards.days.filter((d, i) => i < 3 || d.key === dayArg).filter((d) => {
    const games = matches.filter((m) => HB.dayOf(m) === d.key);
    const over = dayOver(d.key, Math.max(...games.map((m) => m.timestamp)), nowS);
    const cur = store.days?.[d.key];
    return games.length >= 2 && over && (redo || redoDays.has(d.key) || dayArg === d.key || !cur || cur.matches !== games.length);
  });

  /* The coach's player profiles: once every 15 matches (league and playoff), from all of them. */
  const profileKey = String(Math.floor(matches.length / PROFILE_EVERY));
  const profileTodo = matches.length >= PROFILE_EVERY && (redo || args.includes('--profiles') || !store.profiles?.[profileKey]);

  /* The coach and his assistant meet every STAFF_EVERY league and playoff matches. */
  const staffKey = String(Math.floor(matches.length / STAFF_EVERY));
  const staffTodo = !redoLast && matches.length >= STAFF_EVERY && (redo || !store.staff?.[staffKey]);

  /* The game plan: version 1 now, then every PLAN_EVERY matches. Runs even when the cap is full, like the profiles. */
  /* --plan rewrites the latest plan version on today's data (owner's request), without moving the next version. */
  const latestPlan = Object.values(store.plans || {}).sort((a, b) => b.version - a.version)[0];
  const planTodo = args.includes('--plan') && latestPlan ? { version: latestPlan.version, matches: latestPlan.matches } : redoLast ? null : planDue(store, matches.length);

  if (!blockTodo.length && !matchTodo.length && !standoutTodo.length && !dayTodo.length && !profileTodo && !staffTodo && !planTodo) {
    console.log('Nothing new to summarize');
    return;
  }

  /* Save after every item and stop starting new ones near the job's time limit, so a long run (a redo) never loses
     what it already wrote: the job used to be cancelled at 45 minutes with nothing committed. */
  const deadline = Date.now() + (Number(process.env.SUMMARY_MINUTES) || 35) * 60_000;
  let outOfTime = false;
  const late = () => {
    if (Date.now() < deadline) return false;
    if (!outOfTime) console.log('::warning::Time budget used: saving what was written, the rest waits for the next run.');
    return (outOfTime = true);
  };
  const save = () => { if (!dryRun) writeStore(store); };

  for (const block of blockTodo) {
    if (late()) break;
    if (!ignoreCap && spent() >= CAP) break;
    const label = `משחקים ${block.first}-${block.last}`;
    const blockTeam = buildTeamMemory(HB, matches, block.to + 1);
    const body = { ...payload(block, label, buildMemory(HB, matches, store, block.from), blockTeam && { memory: teamShown(blockTeam), learned: learnedFindings() }), 'המשחקים': matchList(block.games) };
    try {
      const result = await ask(SYSTEM, SummarySchema, `נתוני ${label}:\n${JSON.stringify(body)}`, body, { review: true });
      if (result) store.blocks[block.key] = { ...result, first: block.first, last: block.last };
      console.log(`Block ${block.key} (matches ${block.first}-${block.last}) done`); save();
    } catch (error) { fail(`Block ${block.key}`, error); }
  }

  /* A player's position over all stored matches, so one odd line doesn't name him a keeper. */
  const posByName = Object.fromEntries(HB.playerPeriod(matches).map((r) => [r.name, r.pos]));
  /* Match summaries are not held back by the weekly cap: they run on Haiku (a few thousand tokens each) and every new match
     must get one right away, at the owner's request. Only the 10-match blocks and the weekly report respect the cap. */
  for (const m of matchTodo) {
    if (late()) break;
    if (held(`Match ${m.id}`)) continue;
    const teamBefore = buildTeamMemory(HB, matches, m.timestamp);
    const body = matchPayload(m, HB.performanceIndex, (name) => posByName[name], buildMemory(HB, matches, store, m.timestamp, Object.fromEntries(m.ourPlayers.map((p) => [p.name, HB.roleOf(p)]))), teamBefore && { memory: teamShown(teamBefore), context: matchInContext(HB, m, teamBefore) }, lossContext(HB, matches).byMatch[m.id] || {});
    const missing = missingNow(HB, matches, [m], callName);
    if (missing) body['מי חסר במשחק הזה'] = missing;
    try {
      /* Medium thinking for a single match and a day (owner's choice, for speed); the bigger summaries keep EFFORT. */
      const result = await ask(MATCH_SYSTEM, MatchSchema, `נתוני המשחק:\n${JSON.stringify(body)}`, body, { effort: 'medium' });
      if (result) store.matches[m.id] = { ...result, timestamp: m.timestamp };
      ok(`Match ${m.id}`); console.log(`Match ${m.id} (${m.gf}-${m.ga} vs ${m.opponent.name}) done`); save();
    } catch (error) { fail(`Match ${m.id}`, error); }
  }

  for (const { kind, period, id } of standoutTodo) {
    if (late()) break;
    if (held(`Standout ${id}`)) continue;
    const inPeriod = matches.filter((m) => (kind === 'day' ? HB.dayOf(m) === period.key : HB.weekStart(HB.dayOf(m)) === period.key));
    const label = kind === 'day' ? `יום המשחקים ${period.key}` : `השבוע שמתחיל ב-${period.key}`;
    const body = standoutPayload(kind, period, label, buildMemory(HB, matches, store, Math.min(...inPeriod.map((m) => m.timestamp))), inPeriod);
    try {
      const result = await ask(STANDOUT_SYSTEM, StandoutSchema, `נתוני ${label}:\n${JSON.stringify(body)}`);
      if (result) store.standouts = { ...(store.standouts || {}), [id]: { ...result, kind, key: period.key, winner: period.winner.name, matches: period.matches } };
      ok(`Standout ${id}`); console.log(`Standout ${id} (${period.winner.name}) done`); save();
    } catch (error) { fail(`Standout ${id}`, error); }
  }

  if (profileTodo && !late() && !held('Profiles')) {
    const rows = HB.playerPeriod(matches).filter((r) => r.games >= 3);
    const period = { matches: matches.length, rows, winner: null };
    const team = buildTeamMemory(HB, matches);
    /* The previous assessment: the one before this key (a rewrite of the same key looks at the one before it). */
    const prevProfile = Object.values(store.profiles || {}).filter((p) => (p.matches || 0) < matches.length && String(p.key) !== String(profileKey)).sort((a, b) => b.matches - a.matches)[0];
    const menu = goalMenu(HB, matches, PROFILE_EVERY);
    const check = goalCheck(HB, matches, prevProfile);
    const missions = weeklyMissions(HB, matches, prevProfile);
    const body = { ...withAbsences(profilesPayload(period, buildMemory(HB, matches, store), team && { memory: teamShown(team), learned: learnedFindings() }), buildAbsences(HB, matches, Infinity, callName)), ...fairCompare(matches),
      [`יעדים אפשריים להערכה הבאה (אחרי עוד ${PROFILE_EVERY} משחקים)`]: menu, ...(check ? { 'היעדים מההערכה הקודמת': check } : {}), ...(missions ? { 'המשימות השבועיות (צעד שבועי אל כל יעד, מאז ההערכה הקודמת)': missions } : {}) };
    try {
      const result = await ask(PROFILES_SYSTEM, ProfilesSchema, `נתוני כל המשחקים:\n${JSON.stringify(body)}`, body, { review: true, period: menu, model: ANALYSIS_MODEL, effort: ANALYSIS_EFFORT });
      if (result) {
        /* Each target keeps where it started, so the next assessment can say how far it moved. */
        (result.players || []).forEach((p) => (p.goals || []).forEach((g) => { g.from = measureNow(menu, p.name, g.measure, g.role); }));
        (result.period?.teamGoals || []).forEach((g) => { g.from = measureNow(menu, null, g.measure); });
        store.profiles = { ...(store.profiles || {}), [profileKey]: { ...result, key: profileKey, matches: matches.length, every: PROFILE_EVERY, ...(check ? { goalCheck: check } : {}) } };
      }
      ok('Profiles'); console.log(`Profiles after ${matches.length} matches done`); save();
    } catch (error) { fail('Profiles', error); }
  }

  if (staffTodo && !late() && !held('Staff meeting')) {
    const team = buildTeamMemory(HB, matches);
    const prev = Object.entries(store.staff || {}).sort(([a], [b]) => Number(b) - Number(a))[0]?.[1];
    const sheet = { ...staffSheet(HB, matches, store), 'זיכרון הקבוצה': team ? teamShown(team) : null, 'מה למדנו על הקבוצה': learnedFindings(), 'ההסכמות מהפגישה הקודמת': prev?.agreements || [] };
    try {
      const findings = await ask(STAFF_ASSISTANT_SYSTEM, StaffFindingsSchema, `נתוני ${STAFF_EVERY} המשחקים האחרונים:\n${JSON.stringify(sheet)}`);
      const result = findings && await ask(STAFF_COACH_SYSTEM(PERSONA), StaffSchema, `נתוני ${STAFF_EVERY} המשחקים האחרונים:\n${JSON.stringify(sheet)}\n\nהממצאים של עוזר המאמן:\n${JSON.stringify(findings)}`);
      if (result) store.staff = { ...(store.staff || {}), [staffKey]: { ...result, assistant: findings, key: staffKey, matches: matches.length } };
      ok('Staff meeting'); console.log(`Staff meeting after ${matches.length} matches done`); save();
    } catch (error) { fail('Staff meeting', error); }
  }

  if (planTodo && !late() && !held('Game plan')) {
    const team = buildTeamMemory(HB, matches);
    const rows = HB.playerPeriod(matches);
    const base = { ...withAbsences(profilesPayload({ matches: matches.length, rows, winner: null }, buildMemory(HB, matches, store), team && { memory: teamShown(team), learned: learnedFindings() }), buildAbsences(HB, matches, Infinity, callName)), ...fairCompare(matches) };
    const sheet = `נתוני כל ${matches.length} המשחקים:\n${JSON.stringify(planSheet(base, store))}`;
    try {
      const proposal = await ask(PLAN_ASSISTANT_OPEN, PlanProposalSchema, sheet);
      const reply = proposal && await ask(PLAN_COACH_REPLY(PERSONA), PlanReplySchema, `${sheet}\n\nההצעה של עוזר המאמן:\n${JSON.stringify(proposal)}`);
      const rebuttal = reply && await ask(PLAN_ASSISTANT_REBUT, PlanRebuttalSchema, `${sheet}\n\nההצעה שלך:\n${JSON.stringify(proposal)}\n\nהתשובה של המאמן:\n${JSON.stringify(reply)}`);
      const result = rebuttal && await ask(PLAN_COACH_DECIDE(PERSONA), PlanSchema, `${sheet}\n\nההצעה של עוזר המאמן:\n${JSON.stringify(proposal)}\n\nהתשובה שלך:\n${JSON.stringify(reply)}\n\nהתשובה של העוזר:\n${JSON.stringify(rebuttal)}`, base, { period: true, model: ANALYSIS_MODEL, effort: ANALYSIS_EFFORT });
      if (result) store.plans = { ...(store.plans || {}), [planTodo.version]: { ...result, version: planTodo.version, matches: planTodo.matches ?? matches.length, discussion: { proposal, reply, rebuttal } } };
      ok('Game plan'); console.log(`Game plan v${planTodo.version} after ${matches.length} matches done`); save();
    } catch (error) { fail('Game plan', error); }
  }

  for (const d of dayTodo) {
    if (late()) break;
    if (held(`Day ${d.key}`)) continue;
    const games = matches.filter((m) => HB.dayOf(m) === d.key).sort((a, b) => a.timestamp - b.timestamp);
    /* Each player's memory is that of the role he played most that day. */
    const rolesOfDay = Object.fromEntries([...new Set(games.flatMap((m) => m.ourPlayers.map((p) => p.name)))].map((name) => {
      const counts = games.flatMap((m) => m.ourPlayers.filter((p) => p.name === name)).reduce((c, p) => { const r = HB.roleOf(p); return { ...c, [r]: (c[r] || 0) + 1 }; }, {});
      return [name, Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]];
    }));
    const dayTeam = buildTeamMemory(HB, matches, games[0].timestamp);
    const label = `יום המשחקים ${d.key}`;
    const body = dayPayload(d, label, buildMemory(HB, matches, store, games[0].timestamp, rolesOfDay), dayTeam && { memory: teamShown(dayTeam), learned: learnedFindings() }, games, lossContext(HB, matches).byMatch);
    const missing = missingNow(HB, matches, games, callName);
    if (missing) body['מי חסר ביום הזה'] = missing;
    try {
      const result = await ask(DAY_SYSTEM, DaySchema, `נתוני ${label}:\n${JSON.stringify(body)}`, body, { review: true, effort: ANALYSIS_EFFORT, day: true, model: ANALYSIS_MODEL });
      if (result) store.days = { ...(store.days || {}), [d.key]: { ...result, key: d.key, matches: games.length } };
      ok(`Day ${d.key}`); console.log(`Day ${d.key} (${games.length} matches) done`); save();
    } catch (error) { fail(`Day ${d.key}`, error); }
  }

  if (!ignoreCap && spent() >= CAP) {
    console.log(`::warning::Cap of ${CAP} tokens reached (${spent()}): the rest waits for next week.`);
  }
  console.log(`This week: ${spent()} tokens in ${store.usage[week]?.calls || 0} calls (cap ${WEEKLY_TOKEN_CAP}, ${REPORT_RESERVE} kept for the weekly report).`);
  if (!dryRun) {
    writeStore(store);
    writeMemory(buildMemory(HB, matches, store)); /* the coach's memory as it stands now, saved for the next summary and to read */
    updateTeamMemoryFile(buildTeamMemory(HB, matches)); /* the team memory, with what the coach has learned over time */
  }
  if (failures.length) throw new Error(`${failures.length} failed (${failures.join(', ')}); the rest was saved`);
}

main().catch((error) => {
  if (error instanceof Anthropic.AuthenticationError) console.error('::error::ANTHROPIC_API_KEY was rejected.');
  else if (error instanceof Anthropic.RateLimitError) console.error('::error::Rate limited by the Claude API.');
  else if (error instanceof Anthropic.APIError) console.error(`::error::Claude API error ${error.status}: ${error.message}`);
  else console.error(`::error::${error.message}`);
  process.exit(1);
});
