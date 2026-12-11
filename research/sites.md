# Pro Clubs stats sites: feature inventory

Researched 2026-12-11. Sources: live fetches of fcclub.gg, proclubstracker.com, easychamp.com and the ZurmelyClubsTracker README. proclubshead.com blocks automated visits with a Cloudflare bot check (HTTP 403), so its entry is pieced together from search-result snippets and its URL structure. proclubs.io and proclubstats.ru did not come up in search or did not respond. No dedicated VPG stats page turned up.

## 1. FCClub.gg (`fcclub.gg/en/clubs/{id}`)
- **Header:** crest, name, reputation tag ("Elite Players"), division tag ("Div 1"), Follow button. Stats strip: Skill rating, Games, Form.
- **Season highlights:** win streak, unbeaten run, points/game, goal difference, clean sheet %, best division, promotions, relegations, biggest win (score + opponent), clean sheets in the last 10.
- **Club history:** overall record W/D/L, league appearances, playoff appearances, goals scored, goals conceded, scored/match, conceded/match.
- **Trophy case & rankings:** link to "All rankings".
- **Squad form chart:** last 10 games on a 0–100 scale where 50 = typical.
- **Squad rankings (last 10):** tabs All / League / Playoff / Friendlies, plus a "Player Power" bar chart.
- **Recent matches:** tabs Competitive / Friendlies. Each row: competition tag (League/Playoff), W/D/L marker, both crests and names, score, relative time ("7 days ago"). Link to "View all matches".
- **Squad cards:** OVR, position badge (ATT), height, name/gamertag, avg rating, passes/game, tackles/game, stat strip RTG / PASS / SHOT / TKL / WIN / CRE / GLS, last matches, recent seasons.
- **Site-wide:** leaderboards for top clubs (by skill rating), top scorers, top assists and best rated, plus club Compare.

## 2. Pro Clubs Tracker (`proclubstracker.com/club/{id}?platform=common-gen5`)
- **Overview:** W/D/L, division, skill rating, current form, win/loss streaks, goals for, goals against, goal difference.
- **Form graphs** of W/D/L over recent matches. The free tier covers the last 10 matches.
- **Match history** with per-game breakdowns (full history is paid).
- **Players:** goals, assists, pass accuracy, tackle success rate, shots on target, clean sheets, MOTM, overall rating, per-game averages, plus player-vs-player compare.
- **Head to head (`/compare`):** 13 stat categories, win rates, goals, skill rating, and top scorer / assister / highest rated per squad.
- **Extras:** "Red Flag Detector" (players with weak stats), chemistry combos. A paid team profile scores Attack, Defending, Control and Ball Security out of 100. Paid advanced stats add second assists and completed dribbles. Also session reports, a starting-XI poster and a stream overlay.

## 3. ProClubsHead (`proclubshead.com/{season}/…`, partial)
- **Page types:** `club-league-matches` (match list; per-match score and player list with aggregated goals, shots and passes), `club-squad-ranking` (players ranked by matches played, win rate, average rating), `compare-clubs-squads` (matches played, win rate, average height), `compare-clubs-league-form` ("league form in last matches"), `leaderboard-all-time`.
- **League-form metrics:** wins, MOTM, goals, shots, shot success rate, assists, pass success rate, tackling, goalkeeping. Player rankings by rating per match and MOTM count, plus GK clean sheets and rate and defender clean sheets.

## 4. Zurmely Clubs Tracker (open source, FC 26)
- **Club page:** header in kit colours, points won, goal difference, streaks, recent form, squad highlights, and a player table you can sort and filter by sector (ATT/MID/DEF/GK).
- **Best XI:** pitch view in 3-5-2, 4-3-3 or 4-4-2, picked by average rating adjusted for games played. Out-of-position picks are flagged.
- **Leaderboards:** 7 tabs (rating, goals, assists, MOTM, passing, tackling, finishing). Averages need at least 5 games.
- **Athlete DNA (player profile):** archetype (Finisher, Creator, Link man, Stopper…), a 6-axis radar against the squad average, medals, a match-by-match rating trend line, and a recent performances table.
- **Match analysis:** scoreline, auto-written summary, best player per side, 8-row side-by-side comparison bars, lineups in tabs, and H2H history if the opponent repeats.
- **Data note:** EA only exposes the last ~20 league/playoff matches. Percentage stats appear only in the season view. Stores matches locally and merges them by match ID to build long-term history.

## 5. EasyChamp (league tool, `easychamp.com/pro-clubs`)
- **Match player line:** Rtg, G, A, Min, Pass%, Sh, Tkl, Dist, MOTM, position.
- **Event log:** goals, assists, subs, injuries, penalties, cards, MOTM, with x/y pitch positions.
- **League table:** Pos, Team, P, W, D, L, Goals, GD, Pts, sim title odds %, Form (last 5 W/D/L), promotion and relegation zones.
- **Player pages:** appearances, goals, form, career across seasons.

## Consolidated "everything to show"

**Header:** crest/kit colours, name, platform, division (current + best), skill rating, reputation tier, stadium, last-5 form.

**Record:** GP, W/D/L, win %, points/game, GF, GA, GD, GF/game, GA/game, clean sheets + CS %, league vs playoff split, promotions/relegations, friendlies kept separate.

**Streaks & records:** current streak (W/L), longest win streak, unbeaten run, biggest win, heaviest loss, highest-scoring match, clean sheets in last 10.

**Form:** last 5/10 W/D/L, form chart (rating or 0–100 index over time), rolling GF/GA.

**Recent matches:** date/relative time, competition, result, score, opponent, MOTM, link to detail.

**Match detail:** scoreline, team comparison (shots, shots on target, shot %, passes made/attempted, pass %, tackles made/attempted, tackle %, possession proxy, red cards, saves), lineups with positions, player lines (rating, G, A, shots, passes/pass %, tackles/tackle %, saves, MOTM, minutes), best player each side, auto summary, previous meetings.

**Player leaderboard (sortable):** GP, goals, assists, G+A, goals/game, assists/game, avg rating, MOTM (count and rate), shots, shot accuracy / conversion, passes, pass %, tackles, tackle %, clean sheets (GK/DEF), saves, red cards, win % with the player, position.

**Player profile:** archetype, OVR, position, height, 6-axis radar against the squad average, rating trend line, recent performances, medals/achievements, season and career splits.

**Opponents/H2H:** most-played opponents, record vs each, club-vs-club compare (category bars), top scorer/assister/rated per side.

**Derived metrics:** win %, PPG, GF/GA per game, CS %, pass/tackle/shot accuracy, G+A and G+A per game, MOTM rate, rating adjusted for games played (minimum games cutoff), streaks, biggest win, best XI.

## UX patterns worth copying
- W/D/L form pills (green/grey/red), last 5 in the header and last 10 in the form section.
- Tabs for Competitive / Playoff / Friendlies on both matches and rankings.
- "Season highlights" grid of tiles for streaks, biggest win and PPG.
- Sortable player table with position-sector filter chips. Leaderboard tabs with a minimum-games cutoff.
- Player cards with an OVR badge, position chip and mini stat strip.
- Radar per player against the squad average. Rating sparkline/trend line.
- Match rows as compact timeline cards (crest, score, opponent, time ago) that expand into a box score with mirrored comparison bars.
- Best-XI pitch graphic.
- Rating colour scale (red under 6, amber 6–7, green 7–8, bright over 8). This is a common convention, not confirmed on these sites.
- Kit-colour theming of the header. Monogram fallback when there's no crest.
- Data-freshness caveat: EA keeps about 20 matches, so persist history locally and merge by match ID.
