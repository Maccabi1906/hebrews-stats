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
  const PRIOR_GAMES_EA = 50;
  const PRIOR_PASSES_EA = 500;
  const PRIOR_TACKLES_EA = 100;
  const PRIOR_RECENT_GAMES = 5;          /* our index over the stored matches, like the week's standout */

  const sum = (rows, fn) => rows.reduce((s, r) => s + fn(r), 0);
  /* (own total + prior weight x average) / (own count + prior weight) */
  const weighted = (total, count, avg, prior) => (total + prior * avg) / (count + prior);
  const pct1 = (n) => `${(Math.round(n * 10) / 10).toLocaleString('he-IL')}%`;
  const signedPct = (n) => `${n >= 0 ? '+' : '−'}${pct1(Math.abs(n))}`;

  function topOf(rows, score) {
    return rows.reduce((best, r) => (best === null || score(r) > score(best) ? r : best), null);
  }

  /* Priors for the stored matches (tens of games, not hundreds): the same idea at the scale of the sample. */
  const STORED_PRIOR = { games: 5, passes: 100, tackles: 20 };

  /** The squad in the shape buildLeaders reads, from our stored league and playoff matches (not EA's career totals). */
  function storedSquad(squad, matches) {
    const by = new Map();
    matches.forEach((m) => m.ourPlayers.filter((l) => (l.secondsPlayed || 0) > 0).forEach((l) => {
      const r = by.get(l.name) || { tag: l.name, games: 0, wins: 0, goals: 0, assists: 0, motm: 0, pm: 0, pa: 0, tm: 0, ta: 0 };
      r.games += 1; r.wins += m.result === 'W' ? 1 : 0; r.goals += l.goals || 0; r.assists += l.assists || 0; r.motm += l.mom ? 1 : 0;
      r.pm += l.passesmade || 0; r.pa += l.passattempts || 0; r.tm += l.tacklesmade || 0; r.ta += l.tackleattempts || 0;
      by.set(l.name, r);
    }));
    return [...by.values()].map((r) => ({
      tag: r.tag, proName: squad.find((p) => p.tag === r.tag)?.proName || window.HB.displayName?.(r.tag) || r.tag,
      games: r.games, goals: r.goals, assists: r.assists, motm: r.motm,
      winRate: Math.round((r.wins / r.games) * 100),
      passesMade: r.pm, passPct: r.pa ? (r.pm / r.pa) * 100 : 0,
      tackles: r.tm, tacklePct: r.ta ? (r.tm / r.ta) * 100 : 0,
    }));
  }

  /** Every leader card as {label, value, name, note, tip}. Pure, so it can be tested apart from the page. */
  function buildLeaders(squad, club, matches, prior) {
    if (!squad.length) return { cards: [], minGames: 0 };
    const PRIOR_GAMES = prior?.games ?? PRIOR_GAMES_EA;
    const PRIOR_PASSES = prior?.passes ?? PRIOR_PASSES_EA;
    const PRIOR_TACKLES = prior?.tackles ?? PRIOR_TACKLES_EA;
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

  /* Our own performance index over the stored matches, pulled toward the average by a fixed number of matches. */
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
      tip: `דירוג מ-1 עד 10 שמחושב ממה שנעשה בכל משחק (ציון EA ועליו מה שרק הנתונים שלנו רואים), משוקלל לפי כמות המשחקים. ממוצע הקבוצה ${window.HB.toRating(Math.round(avg * 10) / 10).toLocaleString('he-IL', { minimumFractionDigits: 1 })}.`,
    };
  }

  /* A 3D icon for each card, by its title. */
  const ICON = {
    'מלך השערים': 'goals', 'מלך הבישולים': 'assists', 'מעורבות בשערים למשחק': 'involvement', 'משפיע על הניצחונות': 'winimpact',
    'דירוג הביצוע שלנו': 'rating', 'דיוק מסירות': 'pass', 'הצלחת תיקולים': 'tackle', 'שחקן המשחק': 'motm',
  };

  /* Default: what we collected from our stored league and playoff matches (owner, 2026-12-13).
     EA's all-time club numbers are one tap away. */
  const SCOPES = [['stored', 'מהמשחקים שלנו'], ['ea', 'EA, כל הזמנים']];
  let scope = 'stored';
  function renderLeaders(squad, club, matches) {
    const tabs = document.getElementById('records-scope');
    if (tabs && !tabs.dataset.bound) {
      tabs.dataset.bound = '1';
      tabs.addEventListener('click', (e) => {
        const b = e.target.closest('[data-lscope]');
        if (!b || b.dataset.lscope === scope) return;
        scope = b.dataset.lscope;
        renderLeaders(squad, club, matches);
      });
    }
    if (tabs) tabs.innerHTML = SCOPES.map(([k, l]) => `<button role="tab" class="tab" aria-selected="${k === scope}" data-lscope="${k}">${l}</button>`).join('');
    const stored = scope === 'stored';
    const rows = stored ? storedSquad(squad, matches || []) : squad;
    const base = stored ? { games: (matches || []).length, wins: (matches || []).filter((m) => m.result === 'W').length } : club;
    const { cards, minGames } = buildLeaders(rows, base, matches, stored ? STORED_PRIOR : null);
    document.getElementById('leaders').innerHTML = cards.map((c) => `<div class="leader" data-tip="${esc(c.tip)}" tabindex="0">
      ${ICON[c.label] ? `<img class="leader-ic" src="assets/icons/lead-${ICON[c.label]}.webp" width="160" height="160" alt="" loading="lazy">` : ''}
      <span class="leader-cat">${esc(c.label)}</span>
      <span class="leader-val"><bdi>${esc(c.value)}</bdi></span>
      <span class="leader-name"><bdi>${esc(c.name)}</bdi></span>
      <span class="leader-note">${esc(c.note)}</span>
    </div>`).join('');
    const sub = document.getElementById('records-sub');
    if (sub) {
      sub.textContent = stored
        ? `מתוך ${fmt((matches || []).length)} משחקי הליגה והפלייאוף השמורים אצלנו. הכרטיסים משוקללים לפי כמות המשחקים, ונכנס אליהם רק מי ששיחק לפחות שליש מהמשחקים (${fmt(minGames)}). לחיצה על כרטיס מסבירה איך הוא מחושב.`
        : `נתוני EA של המועדון מכל הזמנים. סך שערים ובישולים לכל אורך הדרך. שאר הכרטיסים לא סופרים נתון יבש: הם משוקללים לפי כמות המשחקים, ונכנס אליהם רק מי ששיחק לפחות שליש ממשחקי הקבוצה (${fmt(minGames)} משחקים). לחיצה על כרטיס מסבירה איך הוא מחושב.`;
    }
    document.getElementById('ga-chart').innerHTML = window.HB.goalsAssistsChart(rows);
    const cap = document.getElementById('ga-cap');
    if (cap) cap.textContent = stored ? 'שערים ובישולים לכל שחקן, במשחקים השמורים' : 'שערים ובישולים לכל שחקן, כל הזמנים (EA)';
  }

  window.HB = Object.assign(window.HB, { buildLeaders, renderLeaders });
})();
