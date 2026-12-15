/*
 * Decodes EA's match_event_aggregate_0..3 fields ("event_id:count,...") into named stats.
 * Event ids follow the community mapping in github.com/Interactive-63/eafc-pro-clubs-api-research
 * (confirmed table only; the "unconfirmed" ids are not used).
 */
(function () {
  'use strict';
  const { num } = window.HB;

  /** @returns {Record<number, number>} event id -> count for one player line */
  function parseEvents(raw) {
    return [0, 1, 2, 3]
      .map((i) => raw[`match_event_aggregate_${i}`] || '')
      .join(',')
      .split(',')
      .filter(Boolean)
      .reduce((acc, pair) => {
        const [id, count] = pair.split(':');
        return { ...acc, [num(id)]: (acc[num(id)] || 0) + num(count) };
      }, {});
  }

  /** Named stats from decoded events. */
  function eventStats(raw) {
    const ev = parseEvents(raw);
    const e = (...ids) => ids.reduce((s, id) => s + (ev[id] || 0), 0);
    return {
      shotsOn: e(217), shotsOff: e(218), shotsInBox: e(13, 14), shotsOutBox: e(18, 19), shotsSaved: e(202),
      secondAssists: e(115),
      passOk: e(215), passFail: e(216),
      passShortOk: e(24), passShortFail: e(25), passMedOk: e(26), passMedFail: e(27),
      passLongOk: e(28), passLongFail: e(29), crossOk: e(36), crossFail: e(37),
      passFwdOk: e(30), passBackOk: e(32), passSideOk: e(34),
      throughBalls: e(152), firstTime: e(143), switches: e(144), flair: e(147), offsidePasses: e(153),
      dribbles: e(174), carries: e(97), beats: e(112), skillBeats: e(38),
      tacklesWon: e(0), tacklesLost: e(1), standingTackles: e(229), slidingTackles: e(230),
      interceptions: e(6), dispossessed: e(158), aerials: e(265, 266), crossesBlocked: e(156),
      lostDef: e(105), lostMid: e(106), lostAtt: e(107), possessionLost: e(105, 106, 107),
      wonDef: e(108), wonMid: e(109), wonAtt: e(110), possessionWon: e(108, 109, 110),
      foulsConceded: e(2, 3), foulsWon: e(4), yellows: e(95, 213), pensConceded: e(94), cornersTaken: e(145),
      outOfPosition: e(219), inPosition: e(111), goodOption: e(176), bestOption: e(177), wrongPass: e(182),
    };
  }

  const EVENT_KEYS = Object.keys(eventStats({}));

  /* pct helpers that work on summed lines too */
  const DERIVED = {
    passPct: (l) => (l.passattempts ? Math.round((l.passesmade / l.passattempts) * 100) : 0),
    tacklePct: (l) => (l.tackleattempts ? Math.round((l.tacklesmade / l.tackleattempts) * 100) : 0),
    shotOnPct: (l) => (l.shots ? Math.round((l.shotsOn / l.shots) * 100) : 0),
    minutes: (l) => Math.round((l.secondsPlayed || 0) / 60),
  };

  /* Display groups shared by the match box score and the player panel. [key, label, isPercent] */
  const STAT_GROUPS = [
    { key: 'general', label: 'כללי', stats: [
      ['ourRating', 'הדירוג שלנו'], ['goals', 'שערים'], /* EA's score is added next to it in the match's full statistics only (lineupTable in js/render-matches.js) */ ['assists', 'בישולים'], ['shots', 'בעיטות'],
      ['passesmade', 'מסירות מוצלחות'], ['passPct', 'דיוק מסירות', true], ['tacklesmade', 'תיקולים מוצלחים'],
      ['possessionLost', 'איבודים'], ['minutes', 'דקות'],
    ] },
    { key: 'attack', label: 'התקפה', stats: [
      ['goals', 'שערים'], ['assists', 'בישולים'], ['secondAssists', 'בישול שני'], ['shots', 'בעיטות'],
      ['shotsOn', 'למסגרת'], ['shotsOff', 'מחוץ למסגרת'], ['shotOnPct', 'דיוק בעיטות', true], ['shotsInBox', 'מתוך הרחבה'],
      ['shotsOutBox', 'מחוץ לרחבה'], ['dribbles', 'דריבלים מוצלחים'], ['beats', 'דריבל מוצלח על שחקן'], ['carries', 'הובלות כדור'],
    ] },
    { key: 'passing', label: 'מסירות', stats: [
      ['passesmade', 'מוצלחות'], ['passattempts', 'ניסיונות'], ['passPct', 'דיוק', true], ['passShortOk', 'קצרות'],
      ['passMedOk', 'בינוניות'], ['passLongOk', 'ארוכות'], ['crossOk', 'הגבהות מוצלחות'], ['crossFail', 'הגבהות כושלות'],
      ['throughBalls', 'כדורי עומק'], ['passFwdOk', 'קדימה'], ['firstTime', 'נגיעה אחת'], ['switches', 'החלפות אגף'],
    ] },
    { key: 'defense', label: 'הגנה', stats: [
      ['tacklesmade', 'תיקולים מוצלחים'], ['tackleattempts', 'ניסיונות תיקול'], ['tacklePct', 'הצלחת תיקולים', true],
      ['standingTackles', 'תיקול בעמידה'], ['slidingTackles', 'תיקול גלישה'], ['interceptions', 'חטיפות'],
      ['dispossessed', 'נישול יריב'], ['possessionWon', 'זכיות בכדור'], ['aerials', 'דו-קרב אוויר'],
      ['crossesBlocked', 'הגבהות שנחסמו'], ['saves', 'הצלות'],
    ] },
    { key: 'possession', label: 'איבודים ומיקום', stats: [
      ['possessionLost', 'איבודים'], ['lostDef', 'איבוד בהגנה'], ['lostMid', 'איבוד באמצע'], ['lostAtt', 'איבוד בהתקפה'],
      ['possessionWon', 'זכיות בכדור'], ['wonAtt', 'זכייה בהתקפה'], ['outOfPosition', 'מחוץ לעמדה'], ['inPosition', 'בעמדה נכונה'],
      ['goodOption', 'בחירה טובה'], ['bestOption', 'בחירה מצוינת'], ['wrongPass', 'מסירה לא נכונה'],
    ] },
    { key: 'discipline', label: 'משמעת', stats: [
      ['foulsConceded', 'עבירות'], ['foulsWon', 'עבירות שנסחטו'], ['yellows', 'צהובים'], ['redcards', 'אדומים'],
      ['pensConceded', 'פנדלים שנגרמו'], ['offsidePasses', 'מסירות לנבדל'],
    ] },
  ];

  /** Value of a stat on a line (or a summed line). */
  const statValue = (line, key) => (DERIVED[key] ? DERIVED[key](line) : line[key] || 0);

  /* Hebrew name of a stat key, for places outside the grouped tables. */
  const EXTRA_LABELS = { passOk: 'מסירה מוצלחת', passFail: 'מסירה כושלת', tacklesWon: 'תיקול מוצלח', tacklesLost: 'תיקול כושל', shotsOn: 'בעיטה למסגרת', shotsOff: 'בעיטה מחוץ למסגרת', missedChances: 'בעיטה שלא הפכה לשער', goals: 'שער', assists: 'בישול', saves: 'הצלה', redcards: 'כרטיס אדום', yellows: 'כרטיס צהוב', foulsConceded: 'עבירה' };
  const LABELS = STAT_GROUPS.flatMap((g) => g.stats).reduce((acc, [k, label]) => ({ [k]: label, ...acc }), {});
  const statLabel = (key) => EXTRA_LABELS[key] || LABELS[key] || key;

  window.HB = Object.assign(window.HB, { eventStats, EVENT_KEYS, STAT_GROUPS, statValue, statLabel });
})();
