# EA SPORTS FC Pro Clubs: unofficial API reference

Tested live from this machine on 2026-12-11 (the current game is FC 27; the `/api/fc/` paths are the same ones FC 25 and FC 26 used). The Hebrews = **clubId `482660`**, platform `common-gen5`.

## 1. Access: what works and what doesn't (tested)

| Client | Result |
|---|---|
| **Node 22 `fetch()` (undici), no custom headers** | **200**. Works reliably. A burst of 20 parallel requests all returned 200 in about 0.3 s. |
| Node `https.get` with no UA, or with only UA + Accept | 403 |
| Node `https.get` with `User-Agent: Mozilla/5.0`, `Accept: */*`, `Accept-Language: *`, `Sec-Fetch-Mode: cors`, `Accept-Encoding: gzip, deflate` | 200 |
| macOS `curl` 8.7.1 (LibreSSL/SecureTransport), any header combination | 403 Akamai "Access Denied", or a hang (000) when the default curl UA is sent |
| Python `urllib` | 403 / timeout |
| **Any request carrying a foreign `Origin` header** (e.g. `https://example.com`) | **403**, including OPTIONS preflight |
| `Origin: https://www.ea.com` or `https://proclubs.ea.com` | 200, with `Access-Control-Allow-Origin` echoed back |

**Conclusions**
- Akamai fingerprints the client (TLS/JA3 plus header set). The stock macOS curl is blocked whatever headers you send, so **no curl command worked from this machine**. Server-side Node `fetch` is the verified path.
- **Browser CORS does not work.** A browser on any non-EA origin sends `Origin`, and Akamai returns 403 before CORS headers are even considered. Popular projects fetch server-side (Node/Next.js API routes, serverless functions, Discord bots, scheduled jobs that cache JSON) and serve their own front end from that data.
- The responses send `cache-control: max-age=300`, so data is cached for about 5 minutes. I hit no rate limit. The `proclubs-sdk` handles 429 + `Retry-After`, so throttle anyway: cache 5 min and send at most a few requests per second.
- The API is undocumented and has had outages. An EA forum thread reports an outage around 2026-06-19 (expired certificate). Handle 5xx and HTML error pages.

**Verified working command (Node):**
```bash
node -e 'fetch("https://proclubs.ea.com/api/fc/allTimeLeaderboard/search?platform=common-gen5&clubName=the%20hebrews").then(r=>r.json()).then(j=>console.log(JSON.stringify(j,null,2)))'
```
The equivalent curl failed here (403), whatever headers were added:
```bash
curl "https://proclubs.ea.com/api/fc/allTimeLeaderboard/search?platform=common-gen5&clubName=the%20hebrews" \
  -A "Mozilla/5.0 ..." -H "Accept: application/json" -H "Referer: https://www.ea.com/"   # -> 403 on macOS curl
```

## 2. Platforms

| Value | Status (tested) |
|---|---|
| `common-gen5` | Cross-play current gen (PS5/XSX/PC). **Use this.** |
| `nx` | Switch / Switch 2 pool. 200 |
| `ps5`, `pc`, `xbox-series-xs` | Accepted (200, same data as common-gen5 for this club). Legacy aliases. |
| `common-gen4` | **400 "Invalid query parameter: platform"** (deprecated in FC 27) |
| `ps4`, `xboxone` | 500 (backend error) |

## 3. Endpoints

Base URL: `https://proclubs.ea.com/api/fc`. Watch the singular and plural forms: `club` vs `clubs`, `clubId` vs `clubIds`. `clubIds` accepts **one id only**; a comma-separated list returns 400.

| Endpoint | Params | Tested |
|---|---|---|
| `/allTimeLeaderboard/search` | `platform`, `clubName` (substring match, case-insensitive), `maxResultCount` | 200, array |
| `/currentSeasonLeaderboard/search` | `platform`, `clubName`, `maxResultCount` | 200, array |
| `/allTimeLeaderboard` | `platform` (returns the top 100) | 200 |
| `/currentSeasonLeaderboard` | `platform` (returns the top 100) | 200 |
| `/clubs/info` | `platform`, `clubIds` | 200, object keyed by clubId |
| `/clubs/overallStats` | `platform`, `clubIds` | 200, array |
| `/clubs/matches` | `platform`, `clubIds`, `matchType` = `leagueMatch` \| `playoffMatch` \| `friendlyMatch` (**required**: omitting it gives 400), `maxResultCount` (default 5, **capped at 10**) | 200, array |
| `/members/stats` | `platform`, `clubId` | 200 |
| `/members/career/stats` | `platform`, `clubId` | 200 |
| `/club/playoffAchievements` | `platform`, `clubId` | 200, array |
| `/settings` | none | 200: division rules |
| `/clubs/search`, `/seasonRankLeaderboard`, `/clubRankLeaderboard`, `/playerLeaderboard`, `/clubs/seasonalStats` | n/a | **404** (these do not exist) |

There is no paging and no history beyond the last 10 matches per type. To build full history, poll and store matches yourself, deduplicating by `matchId`.

## 4. Response shapes

All numbers come back as **strings** unless noted.

### Search / leaderboard rows (`*Leaderboard/search`)
`clubId, clubName, platform, wins, losses, ties, gamesPlayed, gamesPlayedPlayoff, goals, goalsAgainst, cleanSheets, points, reputationtier, promotions, relegations, bestDivision, currentDivision, clubInfo{...}`.
The top-100 leaderboard rows add `rank` (number), `skillRating`, `reputationlevel`, `goalsPerGame`, `goalsAgainstPerGame`, `bestFinishGroup` and drop `points`/`promotions`/`relegations`.
Live sample for The Hebrews (all-time): 144W 115L 27T, 286 GP, 788 GF / 679 GA, promotions 6, relegations 3, bestDivision 2.

### `clubInfo` (also returned by `/clubs/info` and `match.clubs[id].details`)
`name, clubId (number), regionId, teamId, customKit{ stadName, kitId, seasonalTeamId, seasonalKitId, selectedKitType, customKitId, kitColor1..4, customAwayKitId, kitAColor1..4, customThirdKitId, kitThrdColor1..4, dCustomKit, customKeeperKitId, crestColor, crestAssetId }`.
Kit colours are decimal RGB: `15921906` = `#F2F2F2`. The Hebrews: teamId `1369`, crestAssetId `99090705`, stadium "Stadion am Böl".

### `/clubs/overallStats` (array, one row)
`clubId, skillRating, wins, losses, ties, gamesPlayed, gamesPlayedPlayoff, goals, goalsAgainst, promotions, relegations, bestDivision, bestFinishGroup, finishesInDivision{1..6}Group1, leagueAppearances, reputationtier, wstreak, unbeatenstreak, lastMatch0..9, lastOpponent0..9` (club ids).
`lastMatchN = -1` means no match. The other codes are not verified: the latest match here was a 4-4 draw and showed `lastMatch0 = 3`.
There are **no `titlesWon` or `currentDivision` fields here**; take `currentDivision` from the search endpoint. This club's live overall figures: 362W 296L 84T, skillRating 1825.

### `/clubs/matches` (array of matches)
`matchId, timestamp (unix, number), timeAgo{number,unit}, clubs{<clubId>: …}, players{<clubId>: {<playerId>: …}}, aggregate{<clubId>: …}`.
- `clubs[id]`: `date, gameNumber, goals, goalsAgainst, wins, losses, ties, result, score, matchType, season_id, TEAM, winnerByDnf, details{clubInfo}`. One 4-4 draw showed `result "4"`, `ties "1"`. Compute W/D/L from `goals` vs `goalsAgainst` rather than relying on the result code.
- **Per-player fields:** `playername, pos` (goalkeeper/defender/midfielder/forward), `rating` ("8.10"), `goals, assists, shots, passesmade, passattempts, tacklesmade, tackleattempts, saves, goalsconceded, cleansheetsany, cleansheetsdef, cleansheetsgk, redcards, mom, secondsPlayed, gameTime, realtimegame, realtimeidle, SCORE, wins, losses, userResult, archetypeid, vproattr, vprohackreason, namespace` (platform hint; always "0" in friendlies), the GK-save breakdown (`ballDiveSaves, crossSaves, goodDirectionSaves, parrySaves, punchSaves, reflexSaves`), and `match_event_aggregate_0..3` (`"eventId:count,..."`; decoded in repo #1, e.g. 215 = passes completed, 216 = passes failed).
- `aggregate[id]`: the same numeric keys summed for the team.
- In the latest 10 matches available, The Hebrews had 10 league matches and 0 playoff or friendly matches.

### `/members/stats`: `{ members: [...], positionCount: {midfielder, goalkeeper, forward, defender} }`
Per member: `name, proName, gamesPlayed, winRate, goals, assists, cleanSheetsDef, cleanSheetsGK, shotSuccessRate, passesMade, passSuccessRate, ratingAve, tacklesMade, tackleSuccessRate, manOfTheMatch, redCards, favoritePosition, proPos, proStyle, proHeight, proNationality` (numeric id), `proOverall, proOverallStr, prevGoals, prevGoals1..10`. Rates are integer percentages. Example: agatzi has 123 GP, 68 goals, 68 assists, rating 7.9, OVR 86.
### `/members/career/stats`: same envelope; per member: `name, proPos, gamesPlayed, goals, assists, manOfTheMatch, ratingAve, prevGoals, favoritePosition`.
### `/club/playoffAchievements`: `[{seasonId, seasonName ("CLUBS_LEAGUE_CLOSED_SEASON_02"), bestDivision, bestFinishGroup}]`
### `/settings`: `{ "<divisionId>": {divisionName, divisionId, pointsForPromotion, pointsToHoldDivision, pointsToTitle} }` for divisions 1–10.

## 5. Images (all tested 200 unless noted; static CDN, no Akamai block, safe to hotlink from a browser)

- **Crest:** `https://eafc24.content.easports.com/fifa/fltOnlineAssets/24B23FDE-7835-41C2-87A2-F453DFDB2E82/2024/fcweb/crests/256x256/l{id}.png`
  - `{id}` = `crestAssetId` for a custom crest, or `teamId` for a real-club badge. The best choice is the match endpoint's `clubs[id].TEAM`, which equals whichever one is in use. The Hebrews: `l99090705.png` works, and so does `l1369.png` (the real-club badge).
  - Fallback: `https://media.contentapi.ea.com/content/dam/eacom/fc/pro-clubs/notfound-crest.png`
- **Division badge:** `https://media.contentapi.ea.com/content/dam/eacom/fc/pro-clubs/divisioncrest{1-6}.png` (7–10 return **404**, although `/settings` lists 10 divisions).
- **Reputation tier:** `https://media.contentapi.ea.com/content/dam/eacom/fc/pro-clubs/reputation-tier{0-3}.png`

## 6. Most useful repos

1. **Interactive-63/eafc-pro-clubs-api-research**: endpoint list, asset URLs, decoded `match_event_aggregate` event IDs. https://github.com/Interactive-63/eafc-pro-clubs-api-research
2. **alex-jordan547/proclubs-sdk**: TypeScript SDK (FC 27, maintained Dec 2026) with retry/429 handling, platform notes and fixtures of real responses. https://github.com/alex-jordan547/proclubs-sdk
3. **proclubs-api** (npm; source on GitLab, firstTerraner): older Node wrapper. https://gitlab.com/firstTerraner/proclubs-api
4. **leogsantos5/ProClubsPlayerFinder**: Blazor FC 24 app, an example of server-side fetching. https://github.com/leogsantos5/ProClubsPlayerFinder
5. **MeelanFC/FC-27-ClubsXI**: match collector and stats tracker that stores matches over time. https://github.com/MeelanFC/FC-27-ClubsXI

Sources also used: EA forum threads on API access and outages (forums.ea.com: "fc-26-clubs-api--documentation", "ea-pro-clubs-api-endpoints-have-been-down-since-friday-june-19-2026").
