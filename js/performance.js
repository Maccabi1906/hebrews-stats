/*
 * Our own performance index ("מדד ביצוע") and the daily / weekly standouts built from it.
 * Every point of our part comes from a counted action, so the breakdown can be shown and argued with. From version 9 EA's
 * own match score is blended in at 60% (see RATING_V9_FROM). Runs in the page and in Node (scripts/load-model.mjs, used by scripts/summary.mjs).
 */
(function () {
  'use strict';

  /* [stat key, points per unit, group]. Groups are what the page shows as the breakdown. */
  const WEIGHTS = [
    ['goals', 4, 'attack'], ['assists', 3, 'attack'], ['secondAssists', 2, 'attack'],
    ['shotsOn', 0.5, 'attack'], ['shotsOff', -0.5, 'attack'], ['missedChances', -0.5, 'attack'], ['beats', 0.5, 'attack'], ['dribbles', 0.05, 'attack'],
    ['passOk', 0.2, 'passing'], /* versions 1-3: every successful pass */
    ['passFwdOk', 0.3, 'passing'], ['passBackOk', 0.1, 'passing'], ['passSideOk', 0.1, 'passing'], /* version 4 replaces passOk with these three */
    ['passFail', -0.4, 'passing'], ['throughBalls', 1, 'passing'],
    ['crossOk', 0.5, 'passing'], ['wrongPass', -0.3, 'passing'],
    ['tacklesWon', 1.5, 'defense'], ['tacklesLost', -0.3, 'defense'], ['interceptions', 1.5, 'defense'],
    ['possessionWon', 0.5, 'defense'], ['crossesBlocked', 0.5, 'defense'], ['saves', 1.5, 'defense'],
    ['lostDef', -3, 'possession'], ['lostMid', -2, 'possession'], ['lostAtt', -1, 'possession'],
    ['foulsConceded', -0.5, 'discipline'], ['yellows', -2, 'discipline'], ['redcards', -5, 'discipline'],
    ['pensConceded', -3, 'discipline'],
    ['outOfPosition', -0.12, 'position'], /* counted only when we are not badly outnumbered, see positionMatters */
  ];

  const GROUPS = [
    { key: 'attack', label: 'התקפה' },
    { key: 'passing', label: 'מסירות' },
    { key: 'defense', label: 'הגנה' },
    { key: 'possession', label: 'איבודים' },
    { key: 'discipline', label: 'משמעת' },
    { key: 'position', label: 'עמדה' },
    { key: 'opponent', label: 'חוזק היריבה' },
    { key: 'scale', label: 'התאמת סקאלה' },
    { key: 'calib', label: 'כיול לסקאלת EA' },
    { key: 'ea', label: 'ציון EA' },
    { key: 'ours', label: 'מה רק אנחנו רואים' },
    { key: 'team', label: 'תוצאה ושער נקי' },
  ];

  const WIN_BONUS = 2;
  const DRAW_BONUS = 0.5;
  const CLEAN_SHEET_BONUS = 3; /* defenders and goalkeepers only */
  const GK_CONCEDED = -1;
  /* Sessions run past midnight, so a "day" ends at 02:00 Israel time (owner, 2026-12-13). */
  const DAY_CUTOFF_HOURS = 2;
  const MIN_SHARE_OF_BLOCK = 0.5; /* block of 10: play at least half its matches to be its standout */
  const DAY_MIN_MATCHES = 6;       /* a day has a standout only with more than 5 matches */
  const DAY_MIN_SHARE = 0.5;       /* and only for a player who played at least half of them (owner, 2026-12-13) */
  const WEEK_PRIOR_GAMES = 5;      /* week: every player starts with 5 "team-average" matches, so few games can't win on luck */
  /* From this week on (owner, 2026-12-30: T. GARZEN won a 52-match week with 15 matches) the pull grows with how much the others played:
     a player starts with as many "team-average" matches as the other players' average, never fewer than WEEK_PRIOR_GAMES.
     Weeks before it keep the fixed 5, so standouts already declared stay. */
  const WEEK_RELATIVE_FROM = '2026-12-27';

  /* The 1-10 rating readers see: 0 points or less is a 1, 22 points or more is a 10, and it is a straight line in between.
   22 is a very good match, so an average player lands around 6.5 and a very good week around 7.5. */
  const RATING_AT_MIN = 1;
  const RATING_AT_MAX = 10;
  const POINTS_FOR_MIN = 0;
  const POINTS_FOR_MAX = 22;

  const round1 = (n) => Math.round(n * 10) / 10;

  /* One index point is worth this much rating, so the parts of the index can be shown in rating units. */
  const POINTS_TO_RATING = (RATING_AT_MAX - RATING_AT_MIN) / (POINTS_FOR_MAX - POINTS_FOR_MIN);

  /** Index points (per match, or weighted) as a rating from 1 to 10, one decimal. */
  function toRating(points) {
    const share = (points - POINTS_FOR_MIN) / (POINTS_FOR_MAX - POINTS_FOR_MIN);
    return round1(RATING_AT_MIN + Math.min(1, Math.max(0, share)) * (RATING_AT_MAX - RATING_AT_MIN));
  }
  /*
   * EA sometimes lists an outfield player as "goalkeeper" for a match he barely played (0 saves, rating 3.0).
   * Count a line as a real keeper only when he made a save.
   */
  const isRealKeeper = (line) => String(line.pos).toLowerCase() === 'goalkeeper' && (line.saves || 0) > 0;
  const isBack = (line) => String(line.pos).toLowerCase() === 'defender' || isRealKeeper(line);

  /* The position a player played most in a set of lines; placeholder keeper lines don't count. */
  function mainPosition(lines) {
    const counts = lines.reduce((acc, l) => {
      const pos = String(l.pos).toLowerCase() === 'goalkeeper' && !isRealKeeper(l) ? null : l.pos;
      return pos ? { ...acc, [pos]: (acc[pos] || 0) + 1 } : acc;
    }, {});
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return top ? top[0] : lines[0]?.pos;
  }

  /* Every shot that didn't end in a goal costs a little: off target -1 in all, saved 0, a goal +4.5. */
  const missedChances = (line) => Math.max(0, (line.shots || (line.shotsOn || 0) + (line.shotsOff || 0)) - (line.goals || 0));

  /* Friendlies don't count toward ratings, standouts or the coach's summaries: only league and playoff matches do. */
  const competitive = (matches) => matches.filter((m) => m.type !== 'friendly');

  /*
   * Leaving the position is only held against a player when the teams are about even. When we have 2 or more players fewer
   * than the opponent, the missing positions have to be covered, so leaving them is natural and costs nothing.
   */
  const MAX_OUTNUMBERED_BY = 1;
  const positionMatters = (match) => !match.ourPlayers || !match.oppPlayers || match.ourPlayers.length >= match.oppPlayers.length - MAX_OUTNUMBERED_BY;

  /*
   * Only the part of a player's out-of-position count that his own role doesn't explain is held against him: what
   * his teammates did in the same match, plus a share of his own defending (every tackle or interception pulls a player
   * off his spot), so a player who defends and clears a lot is not marked down for it.
   */
  const DEFENDING_ALLOWANCE = 0.5; /* allowed out-of-position events per tackle won or interception */
  function excessOutOfPosition(line, match, version = 1) {
    const mates = (match.ourPlayers || []).filter((p) => p.name !== line.name);
    const mateAvg = mates.length ? mates.reduce((n, p) => n + (p.outOfPosition || 0), 0) / mates.length : 0;
    const defending = (line.tacklesWon || 0) + (line.interceptions || 0) + (version >= 6 ? line.possessionWon || 0 : 0);
    /* Version 8: a playmaker leaves his spot to create, like a defender to defend (half an event per creative action). */
    const creating = version >= 8 ? (line.throughBalls || 0) + (line.beats || 0) + (line.assists || 0) + (line.secondAssists || 0) : 0;
    /* Version 8 (owner, 2026-12-14): a player who tackles and intercepts at least as much as the team's average in the match is never
       marked down for leaving his spot. */
    if (version >= 8) {
      const def = (p) => (p.tacklesWon || 0) + (p.interceptions || 0);
      const all = match.ourPlayers || [line];
      if (def(line) > 0 && def(line) >= all.reduce((n, p) => n + def(p), 0) / all.length) return 0;
    }
    return Math.max(0, (line.outOfPosition || 0) - mateAvg - DEFENDING_ALLOWANCE * (defending + creating));
  }

  /*
   * Rating, second version: it applies to the 10 newest matches at the time of the change and to every match after them
   * (older matches keep the first version, so nothing already shown changes behind anyone's back).
   *  - Role: each player is measured by his role, so a striker is not measured by what a midfielder does. A role counts a group
   *    of actions more or less, and a striker's defending, for example, counts for half. (EA gives only four groups per match.)
   *  - Scale: the whole score is stretched a little (22 points to a 10 became 19), because the ratings came out much lower than
   *    EA's even in good matches. A 0-point match is still a 1.
   */
  const RATING_V2_FROM = 1797025422; /* timestamp (s) of the oldest of the 10 newest matches when version 2 was introduced */
  const RATING_V3_FROM = 1797025422; /* version 3: the 10 newest matches when it was introduced and every match after them (the same cut as version 2, so version 2 now covers no match) */
  const RATING_V4_FROM = 1797025422; /* version 4: the same cut as version 2 and 3 (the 10 newest matches at the time, and every match after them) */
  const RATING_V5_FROM = 1797025422; /* version 5: the same cut again (the 10 newest matches at the time, and every match after them) */
  /*
   * Version 5, the curve: the points of a match go to the 1-10 rating through an S-curve instead of a straight line cut at 1 and 10.
   * The order of players never changes (the curve only rises), but the rating no longer jumps 3 points between two ordinary matches
   * and no longer piles up at 10 or at 1. Centre and width were chosen on all 82 saved lines so that the average stays where it was
   * (6.8) while the spread falls from 3.0 to about 1.7 (EA's own spread is 1.3).
   */
  const CURVE_WIDTH = 10;
  const CURVE_MEDIAN_POINTS = 15.2;
  const CURVE_CENTRE = CURVE_MEDIAN_POINTS - CURVE_WIDTH * Math.log(2); /* 15.2 points, the median saved match, lands on 7 */
  /*
   * Version 6 (the same cut again), from a review of every player's matches and of how Football Manager, Sofascore and EA rate:
   *  - minutes: a short appearance is pulled toward an ordinary match (by the share of the match he played), so 27 minutes cannot
   *    score a 10 or a 2 on a handful of actions;
   *  - losses count 30% less when we were 2 or more players short (as out-of-position already does);
   *  - a forward's losses weigh 0.6 instead of 0.8: a forward who keeps trying in the last third loses balls by nature;
   *  - out-of-position allowance also counts balls won, not only tackles and interceptions;
   *  - opponent strength (EA skill rating, ours against theirs when the club was first seen): 0.8 points per 100 rating points of
   *    difference, at most 2 either way, for everyone in the match. As in EA's own skill rating, doing well against a stronger club is
   *    worth more.
   */
  const RATING_V6_FROM = 1797025422;
  /*
   * Version 7 (owner, 2026-12-13), from the first match after 2026-12-13 23:10 UTC: a forward's and a midfielder's losses count
   * 10% less per 100 skill-rating points the opponent is above us, at most 30% less. Against a club that controls the game, a
   * player who keeps trying loses more balls. It does not stack with the outnumbered softening: the larger of the two applies.
   * Defenders and keepers are not softened. Older matches keep their version.
   */
  const RATING_V7_FROM = 1797203400;
  /*
   * Version 8 (owner, 2026-12-14), from the first match after 2026-12-14 00:00 UTC: role and workload.
   *  - Losses within a fair allowance for the player's workload count half; losses beyond it count fully. Allowance (losses in the
   *    middle and attacking thirds only, never near our goal), at most LOAD_MAX: forward and midfielder 1.5 per successful beat of a
   *    player, 0.5 per through ball, 1 per assist or second assist; defender 0.5 per tackle won or interception. Replaces the
   *    version 4 creative-risk allowance.
   *  - Decisive match: a midfielder or defender with 2 goals and assists together is rated at least 7.5, with 3 or more at least 8.5;
   *    a forward, whose job is scoring, needs 3 and 4.
   *  - A forward's losses weigh 0.8 again (version 6 cut them to 0.6 for the same reason the allowance now covers).
   *  - The curve centre moves up V8_SHIFT points, so the average rating stays where it was.
   *  - Out of position: half an event allowed per creative action, as for defending; none at all is held against a player whose tackles
   *    and interceptions are at least the team's average in the match.
   */
  /* Owner, 2026-12-14: version 8 rates every saved match (it was the first match after 2026-12-14 00:00 UTC, 1797206400),
     to put right the older ratings. Coach summaries already written are not rewritten; older versions stay for comparison. */
  const RATING_V8_FROM = 0;
  /*
   * Version 9 (owner, 2026-12-16): EA's own score counts for 60% of the rating. We do not get all the data EA sees (bots, mistakes
   * the dry stats punish too hard), so EA's score is taken into account, weighted. Our version 8 rating is calibrated to EA's scale
   * first: raised by the average gap to EA per role (EA_GAP, measured on the 217 saved lines: forward 1.45, midfielder 1.03; defender
   * and keeper take the midfielder's), then blended 40% ours and 60% EA's score, capped at 10. On those lines the average gap to EA
   * goes from -1.17 to about 0 and the average absolute gap from 1.25 to 0.30. The whole scale moves up about one point (average
   * 7.0 to 8.2), so the rating lines used by the coach and the site moved with it (RATING_LINES). First only for Tuesday
   * 2026-12-15 and after; the same night the owner asked to rate every saved match this way. Shown as its own part "ציון EA",
   * so 1 + the parts is still the rating. Edge cases: a line without an EA score, or a player EA lists as keeper without a single
   * save (EA gives him a token score), gets the calibrated rating only (ours + EA_GAP), so he stays on the same scale; a line with
   * no minutes is not counted anywhere. dataRating in the result is our version 8 rating raised by EA_GAP (capped at 10): from our stats alone, on the scale of the rating shown.
   */
  const RATING_V9_FROM = 0; /* was 1797292800 (Tue 2026-12-15 02:00 Israel) until the owner asked for every match */
  const EA_WEIGHT = 0.6;
  const EA_GAP = { forward: 1.45, midfielder: 1.03, defender: 1.03, goalkeeper: 1.03 };
  /* Version 10 (owner, 2026-12-16: "מאשר את הדירוג החדש", after the double-counting check): EA's score is the base, and our
   * rating adds or takes away only what EA does not already count. 83% of EA's score is explained by stats we have (goals,
   * assists, passes made, the result, EA's man of the match), and 63% of our rating by the same stats, so in version 9 they
   * were counted twice. "מה רק אנחנו רואים" = our calibrated rating (dataRating) minus what those shared stats predict of it
   * (OURS_SHARED, a ridge fit on the 217 saved lines), times OURS_WEIGHT. Rating = EA's score + that, 1 to 10. Lines without
   * an EA score, or a fake keeper, keep the calibrated rating, as in version 9. OURS_REASONS and OURS_MEANS name what moved
   * it (a linear fit of the layer on what EA hardly counts, about a third of it; the rest is version 8's own rules, such as the
   * workload allowance). Hand-fitted numbers on few lines, not a proof; refit when the data grows. */
  const RATING_V10_FROM = 0;
  const OURS_WEIGHT = 0.6;
  const OURS_SHARED = { b0: 6.211, goals: 0.626, assists: 0.596, passOk: 0.074, tacklesWon: 0.248, shotsOn: -0.051, win: 0.451, loss: -0.514, mom: 0.18, minutes: -0.009 };
  const OURS_REASONS = { lossAtt: -0.07, lossDef: -0.248, interceptions: 0.22, throughBalls: 0.11, secondAssists: 0.305, passFail: -0.071, wrongPass: -0.072, shotsOff: -0.168, beats: 0.039, possessionWon: 0.051, outOfPosition: -0.01, opponent: 0.197 };
  const OURS_MEANS = {
    forward: { lossAtt: 4.5, lossDef: 0.2, interceptions: 1, throughBalls: 1.4, secondAssists: 0.3, passFail: 3.3, wrongPass: 2.4, shotsOff: 0.7, beats: 2.6, possessionWon: 1.4, outOfPosition: 3.6, opponent: -0.7 },
    midfielder: { lossAtt: 3.1, lossDef: 0.5, interceptions: 2.1, throughBalls: 4.2, secondAssists: 0.4, passFail: 6, wrongPass: 6.6, shotsOff: 0.4, beats: 2.9, possessionWon: 2.4, outOfPosition: 17.1, opponent: -0.6 },
  };
  const OURS_LABELS = { lossAtt: 'איבודים באמצע ובהתקפה', lossDef: 'איבודים ליד השער שלנו', interceptions: 'חטיפות', throughBalls: 'כדורי עומק', secondAssists: 'בישולים שניים', passFail: 'מסירות שנכשלו', wrongPass: 'מסירות לא נכונות', shotsOff: 'בעיטות מחוץ למסגרת', beats: 'עקיפות', possessionWon: 'זכיות בכדור', outOfPosition: 'יציאות מהעמדה' };
  const oursStat = (line, opponentPart) => ({
    lossAtt: (line.lostMid || 0) + (line.lostAtt || 0), lossDef: line.lostDef || 0, interceptions: line.interceptions || 0, throughBalls: line.throughBalls || 0,
    secondAssists: line.secondAssists || 0, passFail: line.passFail || 0, wrongPass: line.wrongPass || 0, shotsOff: line.shotsOff || 0, beats: line.beats || 0,
    possessionWon: line.possessionWon || 0, outOfPosition: line.outOfPosition || 0, opponent: opponentPart || 0,
  });
  /** What our rating sees that EA's score does not: the value (in rating) and up to two reasons that pushed it the same way. */
  function onlyOurs(line, match, dataRating, opponentPart) {
    const x = { goals: line.goals || 0, assists: line.assists || 0, passOk: line.passOk || 0, tacklesWon: line.tacklesWon || 0, shotsOn: line.shotsOn || 0,
      win: match.result === 'W' ? 1 : 0, loss: match.result === 'L' ? 1 : 0, mom: line.mom ? 1 : 0, minutes: (line.secondsPlayed || 0) / 60 };
    const shared = Object.keys(x).reduce((t, k) => t + OURS_SHARED[k] * x[k], OURS_SHARED.b0);
    const value = OURS_WEIGHT * (dataRating - shared);
    const st = oursStat(line, opponentPart); const avg = OURS_MEANS[roleOf(line) === 'forward' ? 'forward' : 'midfielder'];
    const reasons = Object.keys(OURS_REASONS).map((k) => ({ key: k, push: OURS_REASONS[k] * (st[k] - avg[k]), value: st[k], avg: avg[k] }))
      .filter((r) => Math.sign(r.push) === Math.sign(value) && Math.abs(r.push) >= 0.1).sort((a, b) => Math.abs(b.push) - Math.abs(a.push)).slice(0, 2)
      .map((r) => (r.key === 'opponent' ? { key: r.key, text: r.push > 0 ? 'יריבה חזקה מאיתנו' : 'יריבה חלשה מאיתנו' }
        : { key: r.key, text: `${OURS_LABELS[r.key]}: ${r.value} (ממוצע בעמדה ${r.avg.toLocaleString('he-IL')})` }));
    return { value, reasons };
  }
  /* The rating lines on the version 9 scale, for the site; the coach's copy is scripts/rating-lines.mjs (site-check compares them). */
  const RATING_LINES = { high: 8.2, top: 9.8, good: 8, low: 7.5, veryLow: 6.6, leaderAvg: 8.1, upDownLeaderAvg: 8, steadyAvg: 7.9, trendStep: 0.4, chipHigh: 8.8 };
  const LOAD_MAX = 6;
  /* Goals + assists in a match -> the lowest rating. Scoring is a forward's job, so he needs one more for the same floor. */
  const DECISIVE_FLOORS = { forward: [[4, 8.5], [3, 7.5]], midfielder: [[3, 8.5], [2, 7.5]], defender: [[3, 8.5], [2, 7.5]] };
  const V8_SHIFT = { forward: 0.3, midfielder: 1.8, defender: 1.8, goalkeeper: 0 }; /* points the curve centre moves up per role in version 8, so the matches without a decisive floor keep their version 7 average in each role (set on the 108 saved lines of versions 6-7; no defender lines yet, so the defender takes the midfielder's value). The allowance stays a relief for those who create, not a raise for everyone. */
  /* Version 8, forward in a good game (owner, 2026-12-14): a forward who scored or assisted, with at least 2 successful beats
     or at least 75% of his passes, pays a quarter for middle and attacking-third losses up to his teammates' average losses in
     the match plus 2 (or up to the workload allowance, if that is larger). Losses above that, and near our goal, cost in full. */
  const GOOD_FW_PASS_PCT = 0.75;
  const GOOD_FW_MIN_BEATS = 2;
  const GOOD_FW_MARGIN = 2;
  const GOOD_FW_RELIEF = 0.75;
  const lossesOf = (p) => (p.lostDef || 0) + (p.lostMid || 0) + (p.lostAtt || 0);
  function goodForwardGame(line) {
    if (roleOf(line) !== 'forward' || (line.goals || 0) + (line.assists || 0) < 1) return false;
    const ok = line.passOk || 0;
    const tried = ok + (line.passFail || 0);
    return (line.beats || 0) >= GOOD_FW_MIN_BEATS || tried < 5 || ok / tried >= GOOD_FW_PASS_PCT;
  }
  function workloadRelief(line, match) {
    const role = roleOf(line);
    const raw = role === 'defender' ? 0.5 * ((line.tacklesWon || 0) + (line.interceptions || 0))
      : role === 'goalkeeper' ? 0
      : 1.5 * (line.beats || 0) + 0.5 * (line.throughBalls || 0) + (line.assists || 0) + (line.secondAssists || 0) + (role === 'forward' ? 0.5 * (line.shotsOn || 0) : 0);
    let left = Math.min(LOAD_MAX, raw);
    let share = 0.5; /* half of the lostAtt (1) and lostMid (2) points back */
    if (match && goodForwardGame(line)) {
      const mates = (match.ourPlayers || []).filter((p) => p.name !== line.name && (p.secondsPlayed || 0) > 0);
      const mateAvg = mates.length ? mates.reduce((n, p) => n + lossesOf(p), 0) / mates.length : 0;
      left = Math.max(left, Math.round(mateAvg + GOOD_FW_MARGIN));
      share = GOOD_FW_RELIEF;
    }
    const att = Math.min(left, line.lostAtt || 0); left -= att;
    const mid = Math.min(left, line.lostMid || 0);
    return share * (att * 1 + mid * 2);
  }
  const STRONGER_LOSS_PER_100 = 0.1;
  const STRONGER_LOSS_MAX = 0.3;
  const OUTNUMBERED_LOSS_FACTOR = 0.7;
  const OPPONENT_POINTS_PER_100 = 0.8;
  const OPPONENT_MAX_POINTS = 2;
  const RATING_V2_FACTOR = 22 / 19;
  /* Role weights per version, kept side by side so any version can be recomputed and compared. A version changes only what is listed here. */
  const ROLE_WEIGHTS_V2 = {
    forward: { attack: 1, passing: 1, defense: 0.5, possession: 0.8 },
    midfielder: { attack: 0.9, passing: 1.2, defense: 1, possession: 1 },
    defender: { attack: 0.8, passing: 1, defense: 1.3, possession: 1 },
    goalkeeper: { attack: 1, passing: 1, defense: 1, possession: 1 },
  };
  /* Version 3 changes the midfielder only: passing 1.2 -> 1.3 and defending 1.0 -> 1.15 (see CLAUDE.md for the reasoning). */
  const ROLE_WEIGHTS_V3 = { ...ROLE_WEIGHTS_V2, midfielder: { ...ROLE_WEIGHTS_V2.midfielder, passing: 1.3, defense: 1.15 } };
  const ROLE_WEIGHTS_V6 = { ...ROLE_WEIGHTS_V3, forward: { ...ROLE_WEIGHTS_V3.forward, possession: 0.6 } };
  /* Version 8: the forward's blanket loss cut (0.6) goes back to 0.8, because the workload allowance now forgives the losses of a forward
     who keeps trying; keeping both would forgive the same losses twice. */
  const ROLE_WEIGHTS_V8 = { ...ROLE_WEIGHTS_V6, forward: { ...ROLE_WEIGHTS_V6.forward, possession: 0.8 } };
  const ROLE_WEIGHTS_BY_VERSION = { 2: ROLE_WEIGHTS_V2, 3: ROLE_WEIGHTS_V3, 4: ROLE_WEIGHTS_V3, 5: ROLE_WEIGHTS_V3, 6: ROLE_WEIGHTS_V6, 7: ROLE_WEIGHTS_V6, 8: ROLE_WEIGHTS_V8, 9: ROLE_WEIGHTS_V8, 10: ROLE_WEIGHTS_V8 };
  const RATING_VERSIONS = [
    { version: 1, from: 0, note: 'role-less points, scale 22 points = 10' },
    { version: 2, from: RATING_V2_FROM, note: 'role weights, scale stretched to 19 points = 10' },
    { version: 3, from: RATING_V3_FROM, note: 'version 2 with midfielder passing 1.3 and defending 1.15' },
    { version: 4, from: RATING_V4_FROM, note: 'version 3 with pass credit by direction (forward 0.3, backward or sideways 0.1) and a creative-risk allowance on midfield and attacking-third losses for midfielders' },
    { version: 5, from: RATING_V5_FROM, note: 'version 4 with an S-curve from points to the 1-10 rating instead of a straight line cut at 1 and 10' },
    { version: 6, from: RATING_V6_FROM, note: 'version 5 with minutes played, losses softened when outnumbered, forward losses 0.6, balls won in the out-of-position allowance, and opponent strength' },
    { version: 7, from: RATING_V7_FROM, note: 'version 6 with forward and midfielder losses softened against a stronger opponent: 10% per 100 skill-rating points, at most 30%, not stacked with the outnumbered softening' },
    { version: 8, from: RATING_V8_FROM, note: 'version 7 with a workload allowance on losses (half price within it, replaces the creative-risk allowance; forward losses back to 0.8), a 7.5/8.5 floor for a midfielder or defender with 2/3+ goals and assists (forward 3/4+), out-of-position forgiven for creating and for defending at or above the team average, and the curve centre moved up per role (forward 0.3, midfielder and defender 1.8 points)' },
    { version: 10, from: RATING_V10_FROM, note: 'EA\'s own score as the base, plus 60% of what our calibrated version 8 rating sees beyond the stats EA already counts (goals, assists, passes made, result, man of the match), so nothing is counted twice' },
    { version: 9, from: RATING_V9_FROM, note: 'version 8 raised by the average gap to EA per role and blended with EA\'s own score, 40% ours and 60% EA, for every saved match (first Tuesday 2026-12-15 and after only, the same night every match)' },
  ];
  /** The version a match is rated with by its date. */
  const ratingVersionOf = (match) => (match.timestamp >= RATING_V10_FROM ? 10 : match.timestamp >= RATING_V9_FROM ? 9 : match.timestamp >= RATING_V8_FROM ? 8 : match.timestamp >= RATING_V7_FROM ? 7 : match.timestamp >= RATING_V6_FROM ? 6 : match.timestamp >= RATING_V5_FROM ? 5 : match.timestamp >= RATING_V4_FROM ? 4 : match.timestamp >= RATING_V3_FROM ? 3 : match.timestamp >= RATING_V2_FROM ? 2 : 1);
  /* An outfield player EA lists as goalkeeper (no saves) is a midfielder here, as in isRealKeeper. */
  function roleOf(line) {
    const pos = String(line.pos).toLowerCase();
    if (pos === 'goalkeeper') return isRealKeeper(line) ? 'goalkeeper' : 'midfielder';
    return ROLE_WEIGHTS_V2[pos] ? pos : 'midfielder';
  }

  /*
   * Version 4, creative risk: a midfielder who creates (through balls, assists, second assists) loses a few more balls in the
   * middle and attacking thirds as part of it. On the saved matches a midfielder loses about 0.15 more balls per creative action
   * (forwards do not: their losses do not rise with creativity, so they get no allowance). That many mid/attacking-third losses
   * are not held against him. Losses in our own third never get an allowance, and nothing is added for the creative actions
   * themselves (they are already rewarded), so nothing is counted twice.
   */
  const CREATIVE_RISK_LOSSES_PER_ACTION = 0.15;
  function creativeRiskAllowance(line) {
    if (roleOf(line) !== 'midfielder') return 0;
    const creative = (line.throughBalls || 0) + (line.assists || 0) + (line.secondAssists || 0);
    const forgiven = creative * CREATIVE_RISK_LOSSES_PER_ACTION;
    const att = Math.min(forgiven, line.lostAtt || 0);
    const mid = Math.min(forgiven - att, line.lostMid || 0);
    return att * -WEIGHTS.find(([k]) => k === 'lostAtt')[1] + mid * -WEIGHTS.find(([k]) => k === 'lostMid')[1];
  }

  /** Index for one player line in one match, with points per group. opts.version forces a version 1-9 (default: by the match's date). */
  function performanceIndex(raw, match, opts = {}) {
    const line = { ...raw, missedChances: missedChances(raw) };
    const parts = Object.fromEntries(GROUPS.map((g) => [g.key, 0]));
    const countPosition = positionMatters(match);
    const version = opts.version || ratingVersionOf(match);
    const PASS_V4 = ['passFwdOk', 'passBackOk', 'passSideOk'];
    WEIGHTS.forEach(([key, pts, group]) => {
      if (group === 'position') { if (countPosition) parts[group] += excessOutOfPosition(line, match, version) * pts; return; }
      if (PASS_V4.includes(key) ? version < 4 : (key === 'passOk' && version >= 4)) return;
      parts[group] += (line[key] || 0) * pts;
    });
    if (version >= 8) parts.possession += workloadRelief(line, match);
    else if (version >= 4) parts.possession += creativeRiskAllowance(line);
    const resultBonus = match.result === 'W' ? WIN_BONUS : match.result === 'D' ? DRAW_BONUS : 0;
    const cleanSheet = isBack(line) && match.ga === 0 ? CLEAN_SHEET_BONUS : 0;
    const gk = isRealKeeper(line) ? (line.goalsconceded || 0) * GK_CONCEDED : 0;
    parts.team = resultBonus + cleanSheet + gk;
    if (version >= 2) {
      const role = ROLE_WEIGHTS_BY_VERSION[version][roleOf(line)];
      Object.keys(role).forEach((g) => { parts[g] *= role[g]; });
      Object.keys(parts).forEach((g) => { parts[g] *= RATING_V2_FACTOR; });
    }
    if (version >= 6) {
      const outnumbered = match.ourPlayers && match.oppPlayers && match.oppPlayers.length - match.ourPlayers.length >= 2;
      const gap = match.opponent?.strength?.gap;
      const role = roleOf(line);
      const stronger = version >= 7 && typeof gap === 'number' && gap > 0 && (role === 'forward' || role === 'midfielder')
        ? 1 - Math.min(STRONGER_LOSS_MAX, (gap / 100) * STRONGER_LOSS_PER_100) : 1;
      const lossFactor = Math.min(outnumbered ? OUTNUMBERED_LOSS_FACTOR : 1, stronger);
      if (lossFactor < 1) parts.possession *= lossFactor;
      if (typeof gap === 'number') parts.opponent = Math.max(-OPPONENT_MAX_POINTS, Math.min(OPPONENT_MAX_POINTS, (gap / 100) * OPPONENT_POINTS_PER_100)) * RATING_V2_FACTOR;
      /* Minutes: blend toward an ordinary match by the share of the match played (the longest line in the match is the full match). */
      const full = Math.max(...(match.ourPlayers || [line]).map((p) => p.secondsPlayed || 0), line.secondsPlayed || 0) || 1;
      const share = Math.min(1, (line.secondsPlayed || 0) / full);
      if (share < 1) {
        const raw0 = Object.values(parts).reduce((t, v) => t + v, 0);
        parts.scale = (CURVE_MEDIAN_POINTS + (version >= 8 ? V8_SHIFT[roleOf(line)] : 0) - raw0) * (1 - share); /* folded into the scale part below */
      }
    }
    let dataRating = null; let dataParts = null; let reasons = []; let oursValue = null;
    if (version >= 5) {
      /* The curve, as one more part, so 1 + the parts is still the rating shown. */
      const raw = Object.values(parts).reduce((t, v) => t + v, 0);
      let rating = RATING_AT_MIN + (RATING_AT_MAX - RATING_AT_MIN) / (1 + Math.exp(-(raw - CURVE_CENTRE - (version >= 8 ? V8_SHIFT[roleOf(line)] : 0)) / CURVE_WIDTH));
      if (version >= 8 && roleOf(line) !== 'goalkeeper') {
        const decisive = (line.goals || 0) + (line.assists || 0);
        const floor = (DECISIVE_FLOORS[roleOf(line)] || []).find(([n]) => decisive >= n);
        if (floor) rating = Math.max(rating, floor[1]);
      }
      const ratingBeforeEa = rating;
      dataRating = ratingBeforeEa;
      if (version >= 9 && match.timestamp >= RATING_V9_FROM && (line.secondsPlayed || 0) > 0) {
        /* Two parts, so each says what it is: "כיול לסקאלת EA" is our rating raised by the role gap (its 40% share when EA's score
           is blended), and "ציון EA" is 60% of the difference between EA's score and our calibrated rating (negative when EA
           rated him lower). The cap at 10 is folded into the EA part. dataRating is our calibrated rating: same scale as the
           rating shown, from our stats alone. */
        const gap = EA_GAP[roleOf(line)] ?? EA_GAP.midfielder;
        const calibrated = rating + gap;
        const fakeKeeper = String(line.pos).toLowerCase() === 'goalkeeper' && !isRealKeeper(line);
        const ea = Number(line.rating);
        const blend = ea > 0 && !fakeKeeper;
        rating = Math.min(RATING_AT_MAX, Math.max(RATING_AT_MIN, blend ? (1 - EA_WEIGHT) * calibrated + EA_WEIGHT * ea : calibrated));
        const toPoints = (r) => (r / (RATING_AT_MAX - RATING_AT_MIN)) * (POINTS_FOR_MAX - POINTS_FOR_MIN);
        const calibShare = Math.min(rating - ratingBeforeEa, blend ? (1 - EA_WEIGHT) * gap : gap);
        parts.calib = toPoints(calibShare);
        if (blend) parts.ea = toPoints(rating - ratingBeforeEa - calibShare);
        dataRating = Math.min(RATING_AT_MAX, calibrated);
        if (version >= 10 && blend && match.timestamp >= RATING_V10_FROM) {
          /* EA's score as the base and "מה רק אנחנו רואים" on top: two parts, and our version 8 parts stay in dataParts. */
          const o = onlyOurs(line, match, dataRating, parts.opponent);
          rating = Math.min(RATING_AT_MAX, Math.max(RATING_AT_MIN, ea + o.value));
          dataParts = { ...parts, scale: (parts.scale || 0) + ((ratingBeforeEa - RATING_AT_MIN) / (RATING_AT_MAX - RATING_AT_MIN)) * (POINTS_FOR_MAX - POINTS_FOR_MIN) + POINTS_FOR_MIN - raw };
          delete dataParts.calib; delete dataParts.ea;
          Object.keys(parts).forEach((k) => { parts[k] = 0; });
          parts.ea = toPoints(ea - RATING_AT_MIN);
          parts.ours = toPoints(rating - ea);
          parts.scale = POINTS_FOR_MIN;
          reasons = o.reasons;
          oursValue = rating - ea;
        }
      }
      if (dataParts) { const rounded0 = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, round1(v)])); return { score: round1(Object.values(parts).reduce((t, v) => t + v, 0)), parts: rounded0, version, dataRating: round1(dataRating), dataParts: Object.fromEntries(Object.entries(dataParts).map(([k, v]) => [k, round1(v)])), ours: round1(oursValue), reasons }; }
      parts.scale = (parts.scale || 0) + ((ratingBeforeEa - RATING_AT_MIN) / (RATING_AT_MAX - RATING_AT_MIN)) * (POINTS_FOR_MAX - POINTS_FOR_MIN) + POINTS_FOR_MIN - raw;
    }
    const rounded = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, round1(v)]));
    return { score: round1(Object.values(parts).reduce((s, v) => s + v, 0)), parts: rounded, version, dataRating: dataRating == null ? null : round1(dataRating) };
  }

  /** "YYYY-MM-DD" of the gaming day a timestamp (seconds) belongs to, in Israel time. */
  function gamingDay(ts) {
    const shifted = new Date((ts - DAY_CUTOFF_HOURS * 3600) * 1000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(shifted);
  }

  /** Sunday that starts the Israeli week containing a "YYYY-MM-DD" day. */
  function weekStart(day) {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - d.getUTCDay());
    return d.toISOString().slice(0, 10);
  }

  /** Ratios that make the summary fair to players with different volumes. */
  function efficiency(t) {
    const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
    return {
      shotConversion: pct(t.goals, t.shots),
      shotAccuracy: pct(t.shotsOn, t.shots),
      passAccuracy: pct(t.passesmade, t.passattempts),
      tackleSuccess: pct(t.tacklesmade, t.tackleattempts),
      lossesPerMatch: t.games ? round1(t.possessionLost / t.games) : null,
    };
  }

  /** One row per player for a set of matches: totals, average index, average breakdown. */
  function playerPeriod(matches) {
    const { SUM_KEYS = [] } = window.HB;
    const byName = new Map();
    matches.forEach((m) => m.ourPlayers.forEach((line) => {
      const pi = performanceIndex(line, m);
      byName.set(line.name, [...(byName.get(line.name) || []), { line, pi, match: m }]);
    }));
    return [...byName.entries()].map(([name, log]) => {
      const keys = [...new Set([...SUM_KEYS, ...WEIGHTS.map(([k]) => k), 'possessionLost'])];
      const totals = Object.fromEntries(keys.map((k) => [k, log.reduce((s, e) => s + (e.line[k] || 0), 0)]));
      const games = log.length;
      const avgParts = Object.fromEntries(GROUPS.map((g) => [g.key, round1(log.reduce((s, e) => s + (e.pi.parts[g.key] || 0), 0) / games)]));
      /* Our version 8 parts per area (from dataParts in version 10), for the coaches: what our own numbers added or took away. */
      const avgDataParts = Object.fromEntries(GROUPS.map((g) => [g.key, round1(log.reduce((s, e) => s + ((e.pi.dataParts || e.pi.parts)[g.key] || 0), 0) / games)]));
      const oursLog = log.filter((e) => e.pi.ours != null);
      /* Out-of-position counts from the matches where it is held against a player, so a small team's forced moves don't show as his fault. */
      const fair = log.filter((e) => positionMatters(e.match));
      const t = { ...totals, games, outOfPositionFair: fair.reduce((n, e) => n + (e.line.outOfPosition || 0), 0), positionGames: fair.length };
      return {
        name,
        pos: mainPosition(log.map((e) => e.line)),
        games,
        wins: log.filter((e) => e.match.result === 'W').length,
        index: round1(log.reduce((s, e) => s + e.pi.score, 0) / games),
        best: Math.max(...log.map((e) => e.pi.score)),
        /* Our own rating from the stats alone (version 8, before EA's score), averaged: the coach's diagnosis rests on it. */
        dataRating: log.some((e) => e.pi.dataRating != null) ? round1(log.reduce((s, e) => s + (e.pi.dataRating ?? toRating(e.pi.score)), 0) / games) : null,
        parts: avgParts,
        dataParts: avgDataParts,
        ours: oursLog.length ? round1(oursLog.reduce((t, e) => t + e.pi.ours, 0) / oursLog.length) : null,
        totals: t,
        efficiency: efficiency(t),
      };
    }).sort((a, b) => b.index - a.index || b.games - a.games);
  }

  /**
   * The standout of a set of matches, by rule:
   *   day   - only when the day had more than 5 matches, among players who played at least half of them, ranked by the same
   *           weighted index as the week (toward the day's team average);
   *   week  - every match of the week, ranked by a weighted index: (sum of match indexes + prior x team average)
   *           / (matches played + prior), so a player with few matches is pulled toward the team average. The prior is the average
   *           number of matches the other players played, at least 5 (weeks before WEEK_RELATIVE_FROM: always 5);
   *   block - at least half the matches.
   * winner is null when nobody qualifies; reason says why.
   */
  function standout(matches, rule = 'block') {
    if (!matches.length) return null;
    const base = playerPeriod(matches);
    const n = matches.length;
    if (rule === 'week') {
      const games = base.reduce((s, r) => s + r.games, 0);
      const teamAvg = games ? base.reduce((s, r) => s + r.index * r.games, 0) / games : 0;
      const relative = weekStart(matches[0].day || gamingDay(matches[0].timestamp)) >= WEEK_RELATIVE_FROM;
      const priorOf = (r) => (relative && base.length > 1 ? Math.max(WEEK_PRIOR_GAMES, (games - r.games) / (base.length - 1)) : WEEK_PRIOR_GAMES);
      const rows = base.map((r) => {
        const prior = priorOf(r);
        return { ...r, priorGames: round1(prior), weighted: round1((r.index * r.games + prior * teamAvg) / (r.games + prior)) };
      }).sort((a, b) => b.weighted - a.weighted || b.games - a.games);
      return { winner: rows[0] || null, rows, matches: n, rule, teamAvg: round1(teamAvg), relative };
    }
    if (rule === 'day') {
      if (n < DAY_MIN_MATCHES) return { winner: null, reason: 'few-matches', rows: base, matches: n, rule, minMatches: DAY_MIN_MATCHES };
      /* The best rating among the players who played at least half of the day's matches (owner, 2026-12-13; it used to be every match,
         and on a long day someone always missed one). A match where only one of our players actually played (the rest 0 seconds) is
         an abandoned start or an EA glitch: it is not counted. */
      const real = matches.filter((m) => m.ourPlayers.length >= 2);
      const minGames = Math.ceil(real.length * DAY_MIN_SHARE);
      const played = (name) => real.filter((m) => m.ourPlayers.some((p) => p.name === name)).length;
      /* Weighted by games like the week (owner, 2026-12-13): each rating is pulled toward the day's team average by WEEK_PRIOR_GAMES
         matches, so a player who played more matches of the day weighs more than one who just passed the half. */
      const games = base.reduce((s, r) => s + r.games, 0);
      const teamAvg = games ? base.reduce((s, r) => s + r.index * r.games, 0) / games : 0;
      const eligible = base.filter((r) => played(r.name) >= minGames).map((r) => ({
        ...r, weighted: round1((r.index * r.games + WEEK_PRIOR_GAMES * teamAvg) / (r.games + WEEK_PRIOR_GAMES)),
      })).sort((a, b) => b.weighted - a.weighted || b.games - a.games);
      const winner = eligible[0] || null;
      return { winner, reason: winner ? null : 'few-games', rows: base, eligible, matches: n, rule, minMatches: DAY_MIN_MATCHES, minGames, teamAvg: round1(teamAvg), priorGames: WEEK_PRIOR_GAMES };
    }
    const minGames = Math.max(1, Math.ceil(n * MIN_SHARE_OF_BLOCK));
    return { winner: base.find((r) => r.games >= minGames) || null, rows: base, matches: n, rule, minGames };
  }

  /* Standouts the owner kept after a rating change moved the lead (2026-12-14: the forward-leniency addition to version 8 put
     The Punisher back on top of the week of 6 December by a hair; the owner chose to keep T. GARZEN, announced earlier that night). */
  const PINNED_STANDOUTS = { 'week:2026-12-06': 'GARZEN1312', 'day:2026-12-13': 'MaccabiTLV1906_', 'day:2026-12-15': 'MaccabiTLV1906_' }; /* days 13 and 15 Dec: declared The Punisher; rating version 9 on every match would make them BigCohen and Radical Boy by about 0.1 (owner's precedent: a declared standout stays) */

  /** Standouts for every gaming day and every week in the stored history, newest first. */
  function buildAwards(matches) {
    const group = (keyOf) => matches.reduce((acc, m) => {
      const k = keyOf(m);
      return { ...acc, [k]: [...(acc[k] || []), m] };
    }, {});
    const days = group((m) => m.day || gamingDay(m.timestamp));
    const weeks = group((m) => weekStart(m.day || gamingDay(m.timestamp)));
    const pin = (rule, key, st) => {
      const tag = PINNED_STANDOUTS[`${rule}:${key}`];
      const row = tag && st && (st.eligible || st.rows || []).find((r) => r.name === tag);
      return row ? { ...st, winner: row, pinned: true } : st;
    };
    const toList = (obj, rule) => Object.keys(obj).sort().reverse().map((key) => ({ key, ...pin(rule, key, standout(obj[key], rule)) }));
    /* A week's standout is chosen only once the week is over (owner, 2026-12-14): Sunday 02:00 Israel time, the day cutoff.
       Until then its winner is only the leader so far (done: false). */
    const thisWeek = weekStart(gamingDay(Math.floor(Date.now() / 1000)));
    return { days: toList(days, 'day'), weeks: toList(weeks, 'week').map((w) => ({ ...w, done: w.key < thisWeek })) };
  }

  const BLOCK_SIZE = 10;

  /**
   * The archive cut into blocks of 10 matches, counted from the oldest match. Block n holds matches
   * 10(n-1)+1 .. 10n. Only full blocks are "complete"; the last one may still be filling. Newest first.
   */
  function buildBlocks(matches) {
    const oldestFirst = [...matches].sort((a, b) => a.timestamp - b.timestamp);
    const count = Math.ceil(oldestFirst.length / BLOCK_SIZE);
    return Array.from({ length: count }, (_, i) => {
      const chunk = oldestFirst.slice(i * BLOCK_SIZE, (i + 1) * BLOCK_SIZE);
      return {
        key: String(i + 1),
        first: i * BLOCK_SIZE + 1,
        last: i * BLOCK_SIZE + chunk.length,
        complete: chunk.length === BLOCK_SIZE,
        from: chunk[0].timestamp,
        to: chunk[chunk.length - 1].timestamp,
        games: chunk,
        ...standout(chunk),
      };
    }).reverse();
  }

  window.HB = Object.assign(window.HB || {}, {
    BLOCK_SIZE, buildBlocks,
    PERF_WEIGHTS: WEIGHTS, PERF_GROUPS: GROUPS, PERF_BONUS: { WIN_BONUS, DRAW_BONUS, CLEAN_SHEET_BONUS, GK_CONCEDED },
    /* RATING_V2 keeps its name for the callers; ROLES are the version 3 weights (the current ones are ROLE_WEIGHTS_BY_VERSION[CURRENT_RATING_VERSION]). */
    RATING_V2: { FROM: RATING_V2_FROM, FACTOR: RATING_V2_FACTOR, ROLES: ROLE_WEIGHTS_V3, CREATIVE_RISK: CREATIVE_RISK_LOSSES_PER_ACTION },
    RATING_VERSIONS, ROLE_WEIGHTS_BY_VERSION, ratingVersionOf, CURRENT_RATING_VERSION: 10, RATING_LINES, roleOf,
    dayOf: (m) => m.day || gamingDay(m.timestamp),
    performanceIndex, positionMatters, playerPeriod, buildAwards, gamingDay, weekStart, toRating, POINTS_TO_RATING, competitive,
    RATING_SCALE: { POINTS_FOR_MIN, POINTS_FOR_MAX },
  });
})();
