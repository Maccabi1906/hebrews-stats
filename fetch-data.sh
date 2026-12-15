#!/usr/bin/env bash
# Re-download EA SPORTS FC Pro Clubs data for "The Hebrews" and combine into data/hebrews.json
set -uo pipefail

CLUB_ID="482660"
PLATFORM="common-gen5"
CLUB_NAME="the%20hebrews"

BASE="https://proclubs.ea.com/api/fc"
DIR="$(cd "$(dirname "$0")" && pwd)/data"
mkdir -p "$DIR"

# Akamai only lets through requests that look like a Chrome fetch (HTTP/2 + sec-* headers).
CURL_OPTS=(--http2 --compressed -s -m 30
  -A 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  -H 'Accept: application/json, text/plain, */*'
  -H 'Referer: https://www.ea.com/'
  -H 'Origin: https://www.ea.com'
  -H 'Accept-Language: en-US,en;q=0.9'
  -H 'sec-fetch-site: same-site'
  -H 'sec-fetch-mode: cors'
  -H 'sec-fetch-dest: empty'
  -H 'sec-ch-ua: "Chromium";v="131", "Not_A Brand";v="24"'
  -H 'sec-ch-ua-mobile: ?0'
  -H 'sec-ch-ua-platform: "macOS"')

FAILED=0
OK_FILES=""   # the sources that answered in this run (for data/sync.json)

# Node's fetch has a different network fingerprint than curl; Akamai sometimes lets one through and not the other.
node_fetch() {
  command -v node >/dev/null 2>&1 || return 1
  node -e '
    fetch(process.argv[1], { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json", "Accept-Language": "*" } })
      .then(async (r) => { if (!r.ok) { console.error("HTTP " + r.status); process.exit(2); } process.stdout.write(await r.text()); })
      .catch((e) => { console.error(e.message); process.exit(3); });
  ' "$1" >"$2"
}

# fetch <output-file> <path?query>
fetch() {
  local out="$1" url="$BASE/$2" tmp code via="curl"
  tmp="$(mktemp)"
  code=$(curl "${CURL_OPTS[@]}" -o "$tmp" -w '%{http_code}' "$url")
  if [[ "$code" != "200" ]] || ! jq -e . "$tmp" >/dev/null 2>&1; then
    if node_fetch "$url" "$tmp" && jq -e . "$tmp" >/dev/null 2>&1; then
      code="200"; via="node"
    fi
  fi
  if [[ "$code" == "200" ]] && jq -e . "$tmp" >/dev/null 2>&1; then
    mv "$tmp" "$DIR/$out"
    OK_FILES="$OK_FILES $out"
    printf 'OK   %-28s HTTP %s via %-4s %6s bytes\n' "$out" "$code" "$via" "$(wc -c <"$DIR/$out" | tr -d ' ')"
  else
    rm -f "$tmp"
    printf 'FAIL %-28s HTTP %s  (%s)\n' "$out" "$code" "$url"
    FAILED=$((FAILED + 1))
  fi
}

P="platform=$PLATFORM"
fetch search_results.json      "allTimeLeaderboard/search?$P&clubName=$CLUB_NAME"
fetch current_season.json      "currentSeasonLeaderboard/search?$P&clubName=$CLUB_NAME"
fetch club_info.json           "clubs/info?$P&clubIds=$CLUB_ID"
fetch overall_stats.json       "clubs/overallStats?$P&clubIds=$CLUB_ID"
fetch members_stats.json       "members/stats?$P&clubId=$CLUB_ID"
fetch members_career.json      "members/career/stats?$P&clubId=$CLUB_ID"
fetch matches_league.json      "clubs/matches?$P&clubIds=$CLUB_ID&matchType=leagueMatch&maxResultCount=100"
fetch matches_playoff.json     "clubs/matches?$P&clubIds=$CLUB_ID&matchType=playoffMatch&maxResultCount=100"
fetch matches_friendly.json    "clubs/matches?$P&clubIds=$CLUB_ID&matchType=friendlyMatch&maxResultCount=100"
fetch playoff_achievements.json "club/playoffAchievements?$P&clubId=$CLUB_ID"
fetch division_settings.json   "settings?$P"
fetch alltime_leaderboard.json "allTimeLeaderboard?$P"
fetch current_leaderboard.json "currentSeasonLeaderboard?$P"

# When each source last answered (data/sync.json). A source that failed keeps its old time, so a partial pull does not
# look like a full one: "fetchedAt" is the oldest time among the sources the pages are built on (matches, members, club).
NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
SYNC="$DIR/sync.json"
PREV_FETCHED="$(jq -r '.fetchedAt // empty' "$DIR/hebrews.json" 2>/dev/null || true)"
[[ -f "$SYNC" ]] && jq -e . "$SYNC" >/dev/null 2>&1 || echo '{}' >"$SYNC"
ALL_FILES="search_results.json current_season.json club_info.json overall_stats.json members_stats.json members_career.json matches_league.json matches_playoff.json matches_friendly.json playoff_achievements.json division_settings.json alltime_leaderboard.json current_leaderboard.json"
CORE_FILES="matches_league.json matches_playoff.json members_stats.json overall_stats.json"
jq -n --slurpfile old "$SYNC" --arg now "$NOW" --arg prev "$PREV_FETCHED" --arg ok "$OK_FILES" --arg all "$ALL_FILES" --arg core "$CORE_FILES" '
  ($ok | split(" ") | map(select(length > 0))) as $okl
  | ($old[0].sources // {}) as $o
  | ([$all | split(" ")[] | {key: ., value: (if (. as $f | $okl | index($f)) != null then $now else ($o[.] // (if $prev == "" then null else $prev end)) end)}] | from_entries) as $src
  | ([$core | split(" ")[] | $src[.]]) as $c
  | {checkedAt: $now,
     fetchedAt: (if ($c | any(. == null)) then (if $prev == "" then $now else $prev end) else ($c | min) end),
     failed: [$all | split(" ")[] | select(. as $f | ($okl | index($f)) == null)],
     sources: $src}' >"$SYNC.tmp" && mv "$SYNC.tmp" "$SYNC" || { echo "Failed to write sync.json" >&2; exit 1; }
FETCHED_AT="$(jq -r '.fetchedAt' "$SYNC")"

# Combine (missing files become null / empty arrays)
rd() { [[ -f "$DIR/$1" ]] && cat "$DIR/$1" || echo "$2"; }
jq -n \
  --arg fetchedAt "$FETCHED_AT" \
  --slurpfile sync "$SYNC" \
  --arg platform "$PLATFORM" --arg clubId "$CLUB_ID" \
  --argjson info     "$(rd club_info.json null)" \
  --argjson overall  "$(rd overall_stats.json null)" \
  --argjson members  "$(rd members_stats.json null)" \
  --argjson career   "$(rd members_career.json null)" \
  --argjson league   "$(rd matches_league.json '[]')" \
  --argjson playoff  "$(rd matches_playoff.json '[]')" \
  --argjson friendly "$(rd matches_friendly.json '[]')" \
  --argjson playoffAch "$(rd playoff_achievements.json null)" \
  --argjson divisions "$(rd division_settings.json null)" \
  --argjson atl      "$(rd alltime_leaderboard.json '[]')" \
  --argjson search   "$(rd search_results.json '[]')" \
  --argjson current  "$(rd current_season.json '[]')" \
  --argjson curlb    "$(rd current_leaderboard.json '[]')" \
  '{fetchedAt: $fetchedAt, sync: {checkedAt: $sync[0].checkedAt, failed: $sync[0].failed}, platform: $platform, clubId: $clubId,
    info: $info, overall: $overall, members: $members, career: $career,
    matches: {league: $league, playoff: $playoff, friendly: $friendly},
    playoffAchievements: $playoffAch, divisionSettings: $divisions,
    currentSeasonEntry: ([$current[] | select((.clubId|tostring) == $clubId)] | first),
    seasonEntry: ([$search[] | select((.clubId|tostring) == $clubId)] | first),
    leaderboards: (def slim: map({rank, clubId, clubName, skillRating, wins, ties, losses, gamesPlayed,
                                  goals, goalsAgainst, currentDivision,
                                  regionId: .clubInfo.regionId, crest: .clubInfo.customKit.crestAssetId});
                   {current: ($curlb | slim), allTime: ($atl | slim)}),
    allTimeLeaderboardEntry: ([$atl[] | select((.clubInfo.clubId|tostring) == $clubId)] | first)}' \
  >"$DIR/hebrews.json.tmp" && mv "$DIR/hebrews.json.tmp" "$DIR/hebrews.json" \
  || { rm -f "$DIR/hebrews.json.tmp"; echo "Failed to build hebrews.json (the last good one stays)" >&2; exit 1; }

echo "Wrote $DIR/hebrews.json ($FAILED endpoint failures)"

# EA only keeps the last ~10 matches per type, so keep our own archive merged by matchId.
HIST="$DIR/history.json"
[[ -f "$HIST" ]] || echo '{"league":[],"playoff":[],"friendly":[]}' >"$HIST"
jq -s '
  .[0] as $old | .[1].matches as $new
  | reduce ("league","playoff","friendly") as $t ({};
      .[$t] = ((($old[$t] // []) + ($new[$t] // []))
               | unique_by(.matchId) | sort_by(-.timestamp)))' \
  "$HIST" "$DIR/hebrews.json" >"$HIST.tmp" && mv "$HIST.tmp" "$HIST" \
  || { echo "Failed to merge history.json" >&2; exit 1; }
echo "History: $(jq '.league|length' "$HIST") league, $(jq '.playoff|length' "$HIST") playoff, $(jq '.friendly|length' "$HIST") friendly matches"

# Skill rating next to the record, saved whenever the club played since the last snapshot.
# Comparing snapshots tells us how many rating points a win (or a loss) is worth for us.
RLOG="$DIR/rating-log.json"
[[ -f "$RLOG" ]] || echo '[]' >"$RLOG"
jq -s '
  .[0] as $log | (.[1].overall[0] // {}) as $o
  | ({t: (now|floor), rating: ($o.skillRating|tonumber? // null), w: ($o.wins|tonumber? // 0),
      l: ($o.losses|tonumber? // 0), d: ($o.ties|tonumber? // 0)}) as $snap
  | if $snap.rating == null then $log
    elif ($log|length) > 0 and ($log[-1] | .w == $snap.w and .l == $snap.l and .d == $snap.d) then $log
    else ($log + [$snap]) | .[-500:] end' \
  "$RLOG" "$DIR/hebrews.json" >"$RLOG.tmp" && mv "$RLOG.tmp" "$RLOG" \
  || { echo "Failed to update rating-log.json" >&2; exit 1; }

# Seasons (owner, 2026-12-13): what we saved so far is Season 3; a reset of EA's current-season count opens the next.
SEAS="$DIR/seasons.json"
command -v node >/dev/null 2>&1 && node "$(dirname "$0")/scripts/seasons.mjs" || true
[[ -f "$SEAS" ]] || echo '{"current":3,"lastGamesPlayed":null,"seasons":[{"n":3,"start":null,"end":null}]}' >"$SEAS"

# Page data: works when index.html is opened straight from disk (no server, no CORS).
{ printf 'window.HEBREWS_DATA = '
  jq -c --slurpfile h "$HIST" --slurpfile r "$RLOG" --slurpfile s "$SEAS" '.history = $h[0] | .ratingLog = $r[0] | .seasons = $s[0] | del(.matches)' "$DIR/hebrews.json"
  printf ';\n'; } >"$DIR/hebrews.js.tmp" && mv "$DIR/hebrews.js.tmp" "$DIR/hebrews.js" \
  || { rm -f "$DIR/hebrews.js.tmp"; echo "Failed to write hebrews.js (the last good one stays)" >&2; exit 1; }
echo "Wrote $DIR/hebrews.js"
[[ $FAILED -eq 0 ]]
