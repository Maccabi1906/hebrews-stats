# Rating validity report

Data: 46 matches (league and playoff), 155 player lines, 6 players. Every number below comes from this small sample, so it is a first look and not a proof.
The sample is not "hundreds of matches": it grows by itself as matches are saved, and this report can be run again at any time.

## 1. Agreement with outside signals (convergent validity)
EA's match rating is another model, not the truth, so agreement means "points the same way", not "is correct".
- Our rating vs EA's match rating, all lines: Pearson 0.83, Spearman 0.84.
- forward: n=54, Pearson vs EA 0.90.
- midfielder: n=101, Pearson vs EA 0.81.
- Our rating vs goals+assists in the match: Pearson 0.70 (this partly follows from the weights, so it is expected to be positive).
- Our rating vs the team winning: Pearson 0.48. A high value here is a warning sign, not a good sign: it would mean the result, not the player, drives the rating (see 2).

## 2. Win bonus: can it lift a weak player?
- The win bonus is worth 0.95 rating points (a draw 0.24).
- Weakest quarter of lines by their own actions (no bonus): 39 lines, 13 of them in wins. Their average rating in wins is 5.32 and in losses 4.16; without the bonus it would be 4.38 in wins.
- Spearman of the player ranking with vs without the bonus: 0.94.
- Reading: the bonus is small next to the actions, but it is the same for everyone on the team, so it cannot reorder teammates in one match; it only moves a player between matches (a win vs a loss).

## 3. Does the rating reward simple passes?
- Successful passes are worth 0.2 each, failed -0.4, a through ball 1.
- Pass volume vs rating: Pearson 0.26. Average share of the score coming from the passing group: 29.00%.
- Lines with above-average passes but no goal, assist or through ball: 2; their average rating is 6.05 against 7.06 for all lines. EA does not tell us whether a pass was safe or valuable, so a recycled pass and a good pass look the same; the failed-pass penalty is the only correction.

## 4. A player who creates chances but gets no assist
- Lines with 4+ through balls and no assist: 15, average rating 7.32. Lines with an assist: 81, average 7.85.
- The model credits what EA counts (assists, second assists, through balls, shots). EA has no "key pass" or "chance created" field, so a good pass that the striker wastes earns no assist and no credit beyond the pass itself. This is a limit of the data, not something a weight can fix.

## 5. Is a goal worth the same for every role?
- forward: 54 lines, 1.96 goals per match; goals are 61.96% of the average score.
- midfielder: 101 lines, 0.46 goals per match; goals are 15.36% of the average score.
- Right now a goal is worth 4 points in every role, and the role weights scale the attack group, goals included. Whether a defender's goal should count more than a striker's (it is rarer) is a judgement the data cannot answer; it is a choice to be made by the owner.

## 5b. Can a player with no goal or assist still rate high? (by role)
- forward: 54 lines; 6 with no goal or assist, average rating 4.18 (all lines 6.92); 0 of the quiet ones reach 7.5 or more, 25 of 48 scorers/assisters do.
- midfielder: 101 lines; 31 with no goal or assist, average rating 5.81 (all lines 7.14); 7 of the quiet ones reach 7.5 or more, 52 of 70 scorers/assisters do.
- There are no defenders in the saved matches (EA lists the club's players as forward or midfielder), so the defender weights (defending x1.3) have not been tested on real data at all.

## 6. Sensitivity to the weights
- Every weight randomly moved by up to ±25%, 500 times: the same player stays first in 97% of runs; the player ranking keeps a Spearman of 0.98 on average (worst 0.77); the order of single player-matches keeps 0.99 (worst 0.97).
- Taking one weight at a time out entirely (the ranking of players by their average, Spearman vs now):
  - without "interceptions": players 0.83, single matches 0.95
  - without "throughBalls": players 0.94, single matches 0.95
  - without "goals": players 0.71, single matches 0.95
  - without "lostMid": players 0.94, single matches 0.96
  - without "passFwdOk": players 0.94, single matches 0.97
  - without "assists": players 1.00, single matches 0.98
  - without "lostAtt": players 0.94, single matches 0.98
  - without "passFail": players 1.00, single matches 0.98
  (the lowest values are the weights the rating leans on most).

## 7. What this does not show
- No comparison with human coaches: nobody has rated these player-matches by hand. That is the one test that would say whether the model agrees with football judgement. A sample of 30-40 player-matches, rated 1-10 by a coach before seeing our number, would let us measure it (Spearman against our rating).
- The weights are chosen by hand and the role weights are an estimate; the sensitivity above says how much the answer depends on them, not whether they are right.
- The sample is small, so every figure here has wide error bars.
