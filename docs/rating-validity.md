# Rating validity report

Data: 21 matches (league and playoff), 82 player lines, 6 players. Every number below comes from this small sample, so it is a first look and not a proof.
The sample is not "hundreds of matches": it grows by itself as matches are saved, and this report can be run again at any time.

## 1. Agreement with outside signals (convergent validity)
EA's match rating is another model, not the truth, so agreement means "points the same way", not "is correct".
- Our rating vs EA's match rating, all lines: Pearson 0.62, Spearman 0.76.
- forward: n=28, Pearson vs EA 0.58.
- midfielder: n=54, Pearson vs EA 0.64.
- Our rating vs goals+assists in the match: Pearson 0.60 (this partly follows from the weights, so it is expected to be positive).
- Our rating vs the team winning: Pearson 0.47. A high value here is a warning sign, not a good sign: it would mean the result, not the player, drives the rating (see 2).

## 2. Win bonus: can it lift a weak player?
- The win bonus is worth 0.95 rating points (a draw 0.24).
- Weakest quarter of lines by their own actions (no bonus): 21 lines, 7 of them in wins. Their average rating in wins is 3.14 and in losses 2.04; without the bonus it would be 2.23 in wins.
- Spearman of the player ranking with vs without the bonus: 1.00.
- Reading: the bonus is small next to the actions, but it is the same for everyone on the team, so it cannot reorder teammates in one match; it only moves a player between matches (a win vs a loss).

## 3. Does the rating reward simple passes?
- Successful passes are worth 0.2 each, failed -0.4, a through ball 1.
- Pass volume vs rating: Pearson 0.24. Average share of the score coming from the passing group: 34.51%.
- Lines with above-average passes but no goal, assist or through ball: 1; their average rating is 7.20 against 6.32 for all lines. EA does not tell us whether a pass was safe or valuable, so a recycled pass and a good pass look the same; the failed-pass penalty is the only correction.

## 4. A player who creates chances but gets no assist
- Lines with 4+ through balls and no assist: 9, average rating 7.44. Lines with an assist: 41, average 7.31.
- The model credits what EA counts (assists, second assists, through balls, shots). EA has no "key pass" or "chance created" field, so a good pass that the striker wastes earns no assist and no credit beyond the pass itself. This is a limit of the data, not something a weight can fix.

## 5. Is a goal worth the same for every role?
- forward: 28 lines, 1.68 goals per match; goals are 52.18% of the average score.
- midfielder: 54 lines, 0.39 goals per match; goals are 13.83% of the average score.
- Right now a goal is worth 4 points in every role, and the role weights scale the attack group, goals included. Whether a defender's goal should count more than a striker's (it is rarer) is a judgement the data cannot answer; it is a choice to be made by the owner.

## 5b. Can a player with no goal or assist still rate high? (by role)
- forward: 28 lines; 1 with no goal or assist, average rating 1.60 (all lines 6.60); 0 of the quiet ones reach 7.5 or more, 11 of 27 scorers/assisters do.
- midfielder: 54 lines; 20 with no goal or assist, average rating 4.45 (all lines 6.17); 3 of the quiet ones reach 7.5 or more, 15 of 34 scorers/assisters do.
- There are no defenders in the saved matches (EA lists the club's players as forward or midfielder), so the defender weights (defending x1.3) have not been tested on real data at all.

## 6. Sensitivity to the weights
- Every weight randomly moved by up to ±25%, 500 times: the same player stays first in 82% of runs; the player ranking keeps a Spearman of 0.90 on average (worst 0.71); the order of single player-matches keeps 0.99 (worst 0.94).
- Taking one weight at a time out entirely (the ranking of players by their average, Spearman vs now):
  - without "goals": players 0.09, single matches 0.84
  - without "throughBalls": players 0.77, single matches 0.91
  - without "interceptions": players 0.71, single matches 0.92
  - without "assists": players 0.83, single matches 0.94
  - without "lostMid": players 0.83, single matches 0.95
  - without "tacklesWon": players 0.83, single matches 0.96
  - without "lostDef": players 0.89, single matches 0.97
  - without "passOk": players 0.83, single matches 0.97
  (the lowest values are the weights the rating leans on most).

## 7. What this does not show
- No comparison with human coaches: nobody has rated these player-matches by hand. That is the one test that would say whether the model agrees with football judgement. A sample of 30-40 player-matches, rated 1-10 by a coach before seeing our number, would let us measure it (Spearman against our rating).
- The weights are chosen by hand and the role weights are an estimate; the sensitivity above says how much the answer depends on them, not whether they are right.
- The sample is small, so every figure here has wide error bars.
