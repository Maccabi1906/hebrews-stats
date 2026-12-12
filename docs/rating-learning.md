# What the saved matches say, by role

Sample: 21 matches, 78 lines of 25+ minutes. Only forwards and midfielders exist in the data (EA lists the club's players in those two groups, plus a rare keeper label), so nothing here covers defenders or goalkeepers. With a sample this small these are directions, not measurements.

## forward (26 lines)
| Action per 90 minutes | Typical (mean) | Link with the team's goal difference in that match (Pearson) | Link with possession lost |
|---|---|---|---|
| goals | 1.7 | 0.37 | 0.14 |
| assists | 0.6 | 0.15 | -0.31 |
| through balls | 2.0 | 0.10 | -0.22 |
| shots on target | 2.8 | 0.42 | 0.10 |
| forward passes | 6.6 | -0.02 | -0.09 |
| backward passes | 4.8 | -0.47 | 0.40 |
| sideways passes | 4.5 | -0.31 | 0.26 |
| long passes | 0.5 | -0.11 | 0.16 |
| tackles won | 0.9 | 0.18 | -0.32 |
| interceptions | 0.7 | -0.18 | -0.08 |
| possession won | 1.3 | -0.04 | -0.09 |
| possession lost | 4.0 | -0.45 | 1.00 |
| losses attacking third | 3.0 | -0.38 | 0.94 |
| players beaten | 2.2 | -0.50 | 0.55 |
| dribble touches | 15.0 | -0.16 | 0.05 |
- Do creators lose more balls? Extra mid/attacking-third losses per creative action (through ball, assist, second assist): -0.25.
- More creative half: team goal difference 2.23, losses per 90 3.3. Less creative half: 1.23, 4.7.

## midfielder (52 lines)
| Action per 90 minutes | Typical (mean) | Link with the team's goal difference in that match (Pearson) | Link with possession lost |
|---|---|---|---|
| goals | 0.5 | 0.25 | -0.15 |
| assists | 1.1 | 0.19 | 0.22 |
| through balls | 4.1 | 0.25 | 0.31 |
| shots on target | 1.1 | 0.20 | -0.30 |
| forward passes | 10.3 | -0.12 | 0.41 |
| backward passes | 4.4 | -0.15 | 0.04 |
| sideways passes | 4.1 | -0.09 | 0.25 |
| long passes | 1.8 | 0.27 | 0.17 |
| tackles won | 1.5 | 0.10 | 0.17 |
| interceptions | 2.3 | 0.15 | -0.23 |
| possession won | 2.6 | 0.14 | 0.10 |
| possession lost | 3.5 | -0.35 | 1.00 |
| losses attacking third | 1.5 | -0.32 | 0.81 |
| players beaten | 2.9 | -0.04 | 0.33 |
| dribble touches | 18.9 | -0.11 | 0.49 |
- Do creators lose more balls? Extra mid/attacking-third losses per creative action (through ball, assist, second assist): 0.14.
- More creative half: team goal difference 2.23, losses per 90 4.0. Less creative half: 0.77, 2.9.

## Conclusions used for the rating (version 4)
1. **Pass volume is not rewarded for its own sake.** Successful passes in total, and backward and sideways passes in particular, are linked with a lower team goal difference (forwards: about -0.4 to -0.5), forward passes are about neutral. Pass credit now depends on direction: 0.3 for a forward pass, 0.1 for a backward or sideways one (it was 0.2 for all). The average credit stays about the same (4.46 to 4.58 points per line): the change moves credit towards players who move the ball forward.
2. **Losses really cost the team.** Possession lost is linked with a lower goal difference in both roles (about -0.45 forwards, -0.35 midfielders), so the loss weights stay.
3. **Creative risk exists only for midfielders.** A midfielder loses about 0.15 more mid/attacking-third balls per creative action. A forward does not (his losses do not rise with creativity, and the more creative half loses fewer balls). So only midfielders get a small allowance, for that many mid/attacking-third losses; own-third losses never get one.
4. **Creating pays off for the result.** The more creative half of the lines has the higher team goal difference in both roles, which supports the weight on through balls and assists.
5. **Not changed for lack of evidence:** the weights for defenders and goalkeepers (no such lines), the credit for "players beaten" (it is linked with a lower goal difference for forwards, but on 26 lines), and anything about location, chance quality or pass type beyond direction, which EA does not give.
