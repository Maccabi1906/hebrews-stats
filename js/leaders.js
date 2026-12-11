/*
 * Category leaders that are fair to players with different amounts of games, and smarter than the raw
 * numbers EA shows. Rate cards count only players who played a real share of the club's games, and every
 * rate is weighted by games played: a player starts with PRIOR_* "average" games (or passes, tackles)
 * added to his own, so a short good run can't beat a long consistent one.
 */
(function () {
  'use strict';
  const { esc, fmt } = window.HB;

  const MIN_SHARE_OF_CLUB_GAMES = 1 / 3; /* rate cards: play at least a third of the club's games */
  const PRIOR_GAMES = 50;
  const PRIOR_PASSES = 500;
  const PRIOR_TACKLES = 100;
  const PRIOR_RECENT_GAMES = 5;          /* our index over the stored matches, like the week's standout */

  const sum = (rows, fn) => rows.reduce((s, r) => s + fn(r), 0);
  /* (own total + prior weight x average) / (own count + prior weight) */
  const weighted = (total, count, avg, prior) => (total + prior * avg) / (count + prior);
  const pct1 = (n) => `${(Math.round(n * 10) / 10).toLocaleString('he-IL')}%`;
  const signedPct = (n) => `${n >= 0 ? '+' : '−'}${pct1(Math.abs(n))}`;

  function topOf(rows, score) {
    return rows.reduce((best, r) => (best === null || score(r) > score(best) ? r : best), null);
  }

  /** Every leader card as {label, value, name, note, tip}. Pure, so it can be tested apart from the page. */
  function buildLeaders(squad, club, matches) {
    if (!squad.length) return [];
    const clubGames = club.games || Math.max(...squad.map((p) => p.games));
    const minGames = Math.ceil(clubGames * MIN_SHARE_OF_CLUB_GAMES);
    const pool = squad.filter((p) => p.games >= minGames);
    const rated = pool.length ? pool : squad;
    const games = sum(squad, (p) => p.games) || 1;

    const gaAvg = sum(squad, (p) => p.goals + p.assists) / games;
    const motmAvg = sum(squad, (p) => p.motm) / games;
    const clubWinPct = club.games ? (club.wins / club.games) * 100 : sum(squad, (p) => p.winRate * p.games) / games;
    const passes = sum(squad, (p) => p.passesMade) || 1;
    const passAvg = sum(squad, (p) => p.passPct * p.passesMade) / passes;
    const tackles = sum(squad, (p) => p.tackles) || 1;
    const tackleAvg = sum(squad, (p) => p.tacklePct * p.tackles) / tackles;

    const ga = (p) => weighted(p.goals + p.assists, p.games, gaAvg, PRIOR_GAMES);
    const winLift = (p) => weighted(p.winRate * p.games, p.games, clubWinPct, PRIOR_GAMES) - clubWinPct;
    const motm = (p) => weighted(p.motm, p.games, motmAvg, PRIOR_GAMES) * 100;
    const pass = (p) => weighted(p.passPct * p.passesMade, p.passesMade, passAvg, PRIOR_PASSES);
    const tackle = (p) => weighted(p.tacklePct * p.tackles, p.tackles, tackleAvg, PRIOR_TACKLES);
    const inGames = (p) => `ב-${fmt(p.games)} משחקים`;
    const card = (label, p, value, note, tip) => (p ? { label, value, name: p.proName, note, tip } : null);

    const scorer = topOf(squad, (p) => p.goals);
    const creator = topOf(squad, (p) => p.assists);
    const cards = [
      card('מלך השערים', scorer, fmt(scorer.goals), inGames(scorer), 'סך השערים בקבוצה'),
      card('מלך הבישולים', creator, fmt(creator.assists), inGames(creator), 'סך הבישולים בקבוצה'),
      (() => {
        const p = topOf(rated, ga);
        return card('מעורבות בשערים למשחק', p, (Math.round(ga(p) * 100) / 100).toLocaleString('he-IL'), inGames(p),
          `שערים ובישולים למשחק, משוקלל לפי כמות המשחקים. ממוצע הקבוצה ${(Math.round(gaAvg * 100) / 100).toLocaleString('he-IL')}.`);
      })(),
      (() => {
        const p = topOf(rated, winLift);
        return card('משפיע על הניצחונות', p, signedPct(winLift(p)), `${p.winRate}% ניצחונות ${inGames(p)}`,
          `כמה אחוז הניצחונות כשהוא משחק גבוה מאחוז הניצחונות של הקבוצה (${pct1(clubWinPct)}), משוקלל לפי כמות המשחקים.`);
      })(),
      recentIndexCard(squad, matches),
      (() => {
        const p = topOf(rated, pass);
        return card('דיוק מסירות', p, pct1(pass(p)), `${fmt(p.passesMade)} מסירות`,
          `אחוז מסירות מוצלחות, משוקלל לפי כמות המסירות. ממוצע הקבוצה ${pct1(passAvg)}.`);
      })(),
      (() => {
        const p = topOf(rated, tackle);
        return card('הצלחת תיקולים', p, pct1(tackle(p)), `${fmt(p.tackles)} תיקולים`,
          `אחוז תיקולים מוצלחים, משוקלל לפי כמות התיקולים. ממוצע הקבוצה ${pct1(tackleAvg)}.`);
      })(),
      (() => {
        const p = topOf(rated, motm);
        return card('שחקן המשחק', p, pct1(motm(p)), `${fmt(p.motm)} פעמים ${inGames(p)}`,
          'באיזה אחוז מהמשחקים שלו נבחר לשחקן המשחק, משוקלל לפי כמות המשחקים.');
      })(),
    ];
    return { cards: cards.filter(Boolean), minGames };
  }

  /* Our own performance index over the stored matches, weighted the same way as the week's standout. */
  function recentIndexCard(squad, matches) {
    const rows = window.HB.playerPeriod(matches || []);
    if (!rows.length) return null;
    const games = sum(rows, (r) => r.games);
    const avg = sum(rows, (r) => r.index * r.games) / games;
    const score = (r) => weighted(r.index * r.games, r.games, avg, PRIOR_RECENT_GAMES);
    const top = topOf(rows, score);
    const name = squad.find((p) => p.tag === top.name)?.proName || top.name;
    return {
      label: 'דירוג הביצוע שלנו', value: window.HB.toRating(Math.round(score(top) * 10) / 10).toLocaleString('he-IL', { minimumFractionDigits: 1 }), name,
      note: `ב-${fmt(top.games)} מתוך ${fmt(matches.length)} המשחקים האחרונים`,
      tip: `דירוג מ-1 עד 10 שמחושב ממה שנעשה בכל משחק (פעולות, לא הציון של EA), משוקלל לפי כמות המשחקים. ממוצע הקבוצה ${window.HB.toRating(Math.round(avg * 10) / 10).toLocaleString('he-IL', { minimumFractionDigits: 1 })}.`,
    };
  }

  /* A 3D icon for each card, by its title. */
  const ICON = {
    'מלך השערים': 'goals', 'מלך הבישולים': 'assists', 'מעורבות בשערים למשחק': 'involvement', 'משפיע על הניצחונות': 'winimpact',
    'דירוג הביצוע שלנו': 'rating', 'דיוק מסירות': 'pass', 'הצלחת תיקולים': 'tackle', 'שחקן המשחק': 'motm',
  };

  function renderLeaders(squad, club, matches) {
    const { cards, minGames } = buildLeaders(squad, club, matches);
    document.getElementById('leaders').innerHTML = cards.map((c) => `<div class="leader" data-tip="${esc(c.tip)}" tabindex="0">
      ${ICON[c.label] ? `<img class="leader-ic" src="assets/icons/lead-${ICON[c.label]}.webp" width="160" height="160" alt="" loading="lazy">` : ''}
      <span class="leader-cat">${esc(c.label)}</span>
      <span class="leader-val"><bdi>${esc(c.value)}</bdi></span>
      <span class="leader-name"><bdi>${esc(c.name)}</bdi></span>
      <span class="leader-note">${esc(c.note)}</span>
    </div>`).join('');
    const sub = document.getElementById('records-sub');
    if (sub) {
      sub.textContent = `סך שערים ובישולים לכל אורך הדרך. שאר הכרטיסים לא סופרים נתון יבש: הם משוקללים לפי כמות המשחקים, ונכנס אליהם רק מי ששיחק לפחות שליש ממשחקי הקבוצה (${fmt(minGames)} משחקים). לחיצה על כרטיס מסבירה איך הוא מחושב.`;
    }
    document.getElementById('ga-chart').innerHTML = window.HB.goalsAssistsChart(squad);
  }

  window.HB = Object.assign(window.HB, { buildLeaders, renderLeaders });
})();
