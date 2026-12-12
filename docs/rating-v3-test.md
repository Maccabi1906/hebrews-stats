# Rating version 3 vs version 2: test before release

Data: 21 matches, 82 player lines. Versions: v1 from the start (role-less points, scale 22 points = 10); v2 from 2026-12-11T21:43:42.000Z (role weights, scale stretched to 19 points = 10); v3 from 2026-12-11T21:43:42.000Z (version 2 with midfielder passing 1.3 and defending 1.15).

## 1. What changed in the engine, and what did not
- Role weights that differ between v2 and v3: midfielder.passing: 1.2 -> 1.3; midfielder.defense: 1 -> 1.15. Forward, defender and goalkeeper weights are identical.
- Lines that are not midfielders: 28; score or any part different between v2 and v3: 0 (must be 0).
- Midfielder lines: 54. Parts other than passing and defense that differ (attack, possession, position, discipline, team): 0 (must be 0).
- The point weights per action (goal 4, assist 3, pass 0.2 and so on), the win bonus, the scale (19 points = 10) and the out-of-position rule are untouched: this version only multiplies two groups for midfielders.
- Matches already saved keep the version of their date: lines rated with v1 50, v2 0, v3 32 (v3 covers the 10 newest matches at the time of the change and every match after them; older matches stay on v1).

## 2. Effect on the midfielder lines (v2 vs v3, as if v3 had always applied)
- midfielder average rating: v2 6.17, v3 6.60
- midfielders with no goal or assist (20): v2 4.45, v3 5.03
- midfielders with a goal or assist (34): v2 7.19, v3 7.52
- quiet midfielder lines rated 7.5 or more: v2 3/20, v3 5/20
- midfielder lines rated 10: v2 10/54, v3 13/54
- Pearson with EA match rating (midfielders): v2 0.70, v3 0.72
- Forward average (unchanged): 6.60. Midfielder average moves from 6.17 to 6.60.
- Change per midfielder line: average 0.42, smallest 0.00, largest 1.10; lines that rise 38, fall 0, unchanged 16.

## 3. Effect per player (all lines, rating v2 -> v3)
| Player | Lines (as midfielder) | Average v2 | Average v3 | Change | Rank v2 | Rank v3 |
|---|---|---|---|---|---|---|
| GARZEN1312 | 13 (13) | 6.95 | 7.64 | +0.69 | 3 | 1 |
| Nana_Classic | 3 (0) | 7.40 | 7.40 | +0.00 | 1 | 2 |
| MaccabiTLV1906_ | 20 (12) | 6.97 | 7.20 | +0.23 | 2 | 3 |
| Noam_k_ | 9 (1) | 6.69 | 6.71 | +0.02 | 4 | 4 |
| shlomiii1500 | 21 (15) | 6.12 | 6.27 | +0.15 | 5 | 5 |
| MaTzLeMa | 16 (13) | 4.83 | 5.21 | +0.38 | 6 | 6 |

## 4. GARZEN1312, line by line
| Date | Opponent | Role | v2 | v3 | Change | Tackles+interceptions | Goals+assists |
|---|---|---|---|---|---|---|---|
| 2026-12-11 | Guinean Boys | midfielder | 8.6 | 9.6 | +1.0 | 8 | 0 |
| 2026-12-11 | Artisan Peintre | midfielder | 6.7 | 7.8 | +1.1 | 6 | 0 |
| 2026-12-11 | 2070 buurt | midfielder | 9.2 | 10.0 | +0.8 | 5 | 2 |
| 2026-12-11 | STM 240 | midfielder | 7.2 | 7.9 | +0.7 | 5 | 0 |
| 2026-12-11 | FC NTOUMA | midfielder | 10.0 | 10.0 | +0.0 | 7 | 1 |
| 2026-12-11 | FC INDUSTRIE | midfielder | 6.5 | 7.0 | +0.5 | 3 | 0 |
| 2026-12-10 | MOROKAN LIONZ | midfielder | 8.1 | 9.2 | +1.1 | 8 | 0 |
| 2026-12-10 | Virtus Nicchio | midfielder | 9.3 | 10.0 | +0.7 | 8 | 1 |
| 2026-12-10 | MBOA FC | midfielder | 6.2 | 7.3 | +1.1 | 6 | 0 |
| 2026-12-10 | fc BSB | midfielder | 3.2 | 3.9 | +0.7 | 6 | 0 |
| 2026-12-10 | TOHOo fc | midfielder | 7.3 | 8.2 | +0.9 | 7 | 1 |
| 2026-12-10 | Fc pwedza V3 | midfielder | 6.8 | 7.2 | +0.4 | 3 | 2 |
| 2026-12-10 | Girondins FCGB | midfielder | 1.2 | 1.2 | +0.0 | 0 | 0 |

## 5. All 54 midfielder lines
| Date | Opponent | Player | v2 | v3 | Change | Goals+assists | EA rating |
|---|---|---|---|---|---|---|---|
| 2026-12-12 | Fc gwadaa97 | MaTzLeMa | 9.0 | 10.0 | +1.0 | 0 | 8.8 |
| 2026-12-12 | Fc gwadaa97 | MaccabiTLV1906_ | 8.3 | 9.0 | +0.7 | 3 | 8.4 |
| 2026-12-12 | FRANCE TRAVAIL | MaccabiTLV1906_ | 6.2 | 6.8 | +0.6 | 2 | 8.0 |
| 2026-12-12 | FRANCE TRAVAIL | MaTzLeMa | 1.0 | 1.0 | +0.0 | 0 | 7.0 |
| 2026-12-12 | PirateFamily | MaccabiTLV1906_ | 10.0 | 10.0 | +0.0 | 3 | 8.5 |
| 2026-12-12 | PirateFamily | MaTzLeMa | 5.0 | 5.1 | +0.1 | 1 | 7.0 |
| 2026-12-12 | EGYPT STARS | MaccabiTLV1906_ | 7.7 | 8.4 | +0.7 | 2 | 8.4 |
| 2026-12-12 | EGYPT STARS | MaTzLeMa | 4.8 | 5.6 | +0.8 | 0 | 8.1 |
| 2026-12-12 | Les Parasites | MaTzLeMa | 4.3 | 5.2 | +0.9 | 1 | 7.8 |
| 2026-12-12 | Les Parasites | MaccabiTLV1906_ | 6.1 | 6.7 | +0.6 | 0 | 7.6 |
| 2026-12-12 | zok khaltek | MaccabiTLV1906_ | 2.3 | 2.9 | +0.6 | 0 | 6.9 |
| 2026-12-12 | zok khaltek | shlomiii1500 | 1.0 | 1.1 | +0.1 | 0 | 6.8 |
| 2026-12-12 | zok khaltek | MaTzLeMa | 1.0 | 1.0 | +0.0 | 0 | 6.6 |
| 2026-12-12 | Real de Riiien | shlomiii1500 | 5.3 | 5.7 | +0.4 | 2 | 8.0 |
| 2026-12-12 | Real de Riiien | MaTzLeMa | 5.4 | 5.9 | +0.5 | 1 | 8.0 |
| 2026-12-12 | zok khaltek | MaTzLeMa | 5.5 | 5.9 | +0.4 | 2 | 8.1 |
| 2026-12-12 | zok khaltek | shlomiii1500 | 1.0 | 1.4 | +0.4 | 0 | 7.7 |
| 2026-12-11 | Guinean Boys | shlomiii1500 | 10.0 | 10.0 | +0.0 | 4 | 9.6 |
| 2026-12-11 | Guinean Boys | MaccabiTLV1906_ | 10.0 | 10.0 | +0.0 | 3 | 9.5 |
| 2026-12-11 | Guinean Boys | GARZEN1312 | 8.6 | 9.6 | +1.0 | 0 | 8.8 |
| 2026-12-11 | Artisan Peintre | GARZEN1312 | 6.7 | 7.8 | +1.1 | 0 | 8.7 |
| 2026-12-11 | Artisan Peintre | shlomiii1500 | 5.5 | 6.1 | +0.6 | 1 | 7.7 |
| 2026-12-11 | Artisan Peintre | MaccabiTLV1906_ | 2.8 | 2.8 | +0.0 | 1 | 7.4 |
| 2026-12-11 | 2070 buurt | MaccabiTLV1906_ | 10.0 | 10.0 | +0.0 | 2 | 9.8 |
| 2026-12-11 | 2070 buurt | GARZEN1312 | 9.2 | 10.0 | +0.8 | 2 | 8.9 |
| 2026-12-11 | 2070 buurt | shlomiii1500 | 10.0 | 10.0 | +0.0 | 1 | 8.2 |
| 2026-12-11 | STM 240 | shlomiii1500 | 10.0 | 10.0 | +0.0 | 3 | 8.1 |
| 2026-12-11 | STM 240 | GARZEN1312 | 7.2 | 7.9 | +0.7 | 0 | 8.1 |
| 2026-12-11 | STM 240 | MaTzLeMa | 2.5 | 2.9 | +0.4 | 0 | 7.1 |
| 2026-12-11 | FC NTOUMA | GARZEN1312 | 10.0 | 10.0 | +0.0 | 1 | 8.8 |
| 2026-12-11 | FC NTOUMA | MaTzLeMa | 5.0 | 5.7 | +0.7 | 0 | 8.1 |
| 2026-12-11 | FC NTOUMA | shlomiii1500 | 10.0 | 10.0 | +0.0 | 2 | 7.9 |
| 2026-12-11 | FC INDUSTRIE | shlomiii1500 | 9.1 | 9.5 | +0.4 | 4 | 9.0 |
| 2026-12-11 | FC INDUSTRIE | MaTzLeMa | 6.7 | 7.1 | +0.4 | 1 | 7.4 |
| 2026-12-11 | FC INDUSTRIE | GARZEN1312 | 6.5 | 7.0 | +0.5 | 0 | 7.0 |
| 2026-12-10 | MOROKAN LIONZ | shlomiii1500 | 7.4 | 8.4 | +1.0 | 2 | 9.1 |
| 2026-12-10 | MOROKAN LIONZ | GARZEN1312 | 8.1 | 9.2 | +1.1 | 0 | 8.3 |
| 2026-12-10 | Virtus Nicchio | shlomiii1500 | 10.0 | 10.0 | +0.0 | 4 | 9.2 |
| 2026-12-10 | Virtus Nicchio | GARZEN1312 | 9.3 | 10.0 | +0.7 | 1 | 8.9 |
| 2026-12-10 | Virtus Nicchio | MaTzLeMa | 5.7 | 6.4 | +0.7 | 0 | 7.8 |
| 2026-12-10 | MBOA FC | shlomiii1500 | 10.0 | 10.0 | +0.0 | 4 | 9.0 |
| 2026-12-10 | MBOA FC | MaTzLeMa | 6.9 | 7.1 | +0.2 | 2 | 7.6 |
| 2026-12-10 | MBOA FC | GARZEN1312 | 6.2 | 7.3 | +1.1 | 0 | 7.4 |
| 2026-12-10 | fc BSB | GARZEN1312 | 3.2 | 3.9 | +0.7 | 0 | 8.2 |
| 2026-12-10 | fc BSB | Noam_k_ | 5.9 | 6.1 | +0.2 | 1 | 7.9 |
| 2026-12-10 | fc BSB | shlomiii1500 | 1.0 | 1.0 | +0.0 | 1 | 7.3 |
| 2026-12-10 | TOHOo fc | GARZEN1312 | 7.3 | 8.2 | +0.9 | 1 | 9.0 |
| 2026-12-10 | TOHOo fc | shlomiii1500 | 4.4 | 4.5 | +0.1 | 3 | 8.1 |
| 2026-12-10 | TOHOo fc | MaccabiTLV1906_ | 1.9 | 1.9 | +0.0 | 0 | 3.0 |
| 2026-12-10 | Fc pwedza V3 | MaccabiTLV1906_ | 5.0 | 5.6 | +0.6 | 1 | 8.3 |
| 2026-12-10 | Fc pwedza V3 | GARZEN1312 | 6.8 | 7.2 | +0.4 | 2 | 7.7 |
| 2026-12-10 | Fc pwedza V3 | shlomiii1500 | 3.7 | 3.8 | +0.1 | 1 | 6.9 |
| 2026-12-10 | Girondins FCGB | MaccabiTLV1906_ | 5.6 | 6.3 | +0.7 | 3 | 7.9 |
| 2026-12-10 | Girondins FCGB | GARZEN1312 | 1.2 | 1.2 | +0.0 | 0 | 3.0 |

## 6. How to read this
- Version 3 raises every midfielder a little, and raises most those who pass a lot and defend a lot. It does not touch forwards, so forwards and midfielders now average about the same.
- It does not close the gap between a midfielder who scored or assisted and one who did not: that gap comes from the points for goals and assists, not from the role weights.
- It is a hand-chosen weight on a small sample (6 players, no defenders). Whether it is "more true" has to be judged against football judgement, not against these numbers.
