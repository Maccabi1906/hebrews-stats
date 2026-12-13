/*
 * New-match watcher (Cloudflare Worker with a Cron Trigger), at the owner's request (2026-12-13).
 * EA has no webhook, so this small worker asks EA every few minutes for our newest match id only (a few KB, no model,
 * no GitHub run). Only when the id is new does it send a repository_dispatch "new-match" to GitHub, which starts
 * update.yml: fetch the data, then the coach summary. GitHub's own */10 schedule fires only every 1-2 hours.
 *
 * Settings (Cloudflare dashboard, set by the owner only):
 *   secret  GITHUB_TOKEN  fine-grained token, this repository only, permission "Contents: Read and write"
 *   KV      SEEN          a KV namespace bound as SEEN (remembers the last match id)
 *   cron    every 5 minutes (Triggers > Cron Triggers)
 */
const CLUB = '482660';
const REPO = 'Maccabi1906/hebrews-stats';
const TYPES = ['leagueMatch', 'playoffMatch', 'friendlyMatch'];
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  Referer: 'https://www.ea.com/',
  Origin: 'https://www.ea.com',
  'Accept-Language': 'en-US,en;q=0.9',
};

async function newestMatch() {
  let best = null;
  for (const type of TYPES) {
    const url = `https://proclubs.ea.com/api/fc/clubs/matches?platform=common-gen5&clubIds=${CLUB}&matchType=${type}&maxResultCount=1`;
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error(`EA ${type}: HTTP ${res.status}`);
    const [m] = await res.json();
    if (m && (!best || m.timestamp > best.timestamp)) best = { id: String(m.matchId), timestamp: m.timestamp };
  }
  return best;
}

async function check(env) {
  const m = await newestMatch();
  if (!m) return 'no matches';
  const seen = await env.SEEN.get('last');
  if (seen === m.id) return `no new match (${m.id})`;
  const res = await fetch(`https://api.github.com/repos/${REPO}/dispatches`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'hebrews-new-match-watcher' },
    body: JSON.stringify({ event_type: 'new-match', client_payload: { matchId: m.id } }),
  });
  if (!res.ok) throw new Error(`GitHub dispatch: HTTP ${res.status}`);
  await env.SEEN.put('last', m.id); /* only after GitHub took it, so a failed send is retried next time */
  return `new match ${m.id}: update started`;
}

export default {
  async scheduled(_event, env, ctx) { ctx.waitUntil(check(env).then(console.log, (e) => console.error(String(e)))); },
  /* Opening the worker's address runs one check by hand and shows the answer (to test the setup). */
  async fetch(_req, env) {
    try { return new Response(await check(env)); } catch (e) { return new Response(String(e), { status: 502 }); }
  },
};
