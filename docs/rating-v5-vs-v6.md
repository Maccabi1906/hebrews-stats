# Rating version 6 vs version 5

Data: 29 matches, 103 player lines. v1 from the start: role-less points, scale 22 points = 10. v2 from 2026-12-11T21:43:42.000Z: role weights, scale stretched to 19 points = 10. v3 from 2026-12-11T21:43:42.000Z: version 2 with midfielder passing 1.3 and defending 1.15. v4 from 2026-12-11T21:43:42.000Z: version 3 with pass credit by direction (forward 0.3, backward or sideways 0.1) and a creative-risk allowance on midfield and attacking-third losses for midfielders. v5 from 2026-12-11T21:43:42.000Z: version 4 with an S-curve from points to the 1-10 rating instead of a straight line cut at 1 and 10. v6 from 2026-12-11T21:43:42.000Z: version 5 with minutes played, losses softened when outnumbered, forward losses 0.6, balls won in the out-of-position allowance, and opponent strength.

## What changed and what did not (per part of the rating, in points, per line)
- forward (35 lines): possession +1.47, opponent -0.95, scale -0.21.
- midfielder (68 lines): possession +0.28, position +0.09, opponent -0.82, scale +0.34.
- Lines where attack, defense, discipline, position or team differ between v5 and v6: 30 (must be 0).
- Forward lines where the possession part differs: 34 (must be 0: forwards get no creative-risk allowance, because in the saved matches their losses do not rise with creativity).
- Average pass credit per line: v5 4.63, v6 4.63 points: the pass change moves credit between players, it does not raise the level.
- Versions in use now: v1: 47 lines, v2: 0 lines, v3: 0 lines, v4: 0 lines.

## Effect
- forward average rating: v5 6.69, v6 6.81; Pearson with EA match rating v5 0.85, v6 0.85.
- midfielder average rating: v5 6.87, v6 6.83; Pearson with EA match rating v5 0.77, v6 0.77.
- Change per line: smallest -1.10, largest 1.30; rise 32, fall 53, unchanged 18.

| Player | Lines | Average v5 | Average v6 | Change |
|---|---|---|---|---|
| Nana_Classic | 3 | 7.20 | 7.50 | +0.30 |
| GARZEN1312 | 12 | 7.65 | 7.50 | -0.15 |
| MaccabiTLV1906_ | 27 | 7.33 | 7.38 | +0.05 |
| shlomiii1500 | 28 | 6.74 | 6.84 | +0.10 |
| Noam_k_ | 9 | 6.73 | 6.63 | -0.10 |
| MaTzLeMa | 24 | 5.87 | 5.85 | -0.02 |
