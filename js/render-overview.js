/* Kit colour, overview bento, division ladder and the EA league-table panel. */
(function () {
  'use strict';
  const { recordHtml, esc, fmt, pct, per, signed, num, intToHex, $ } = window.HB;

  /* The club's kit colour drives the gold accent of the theme. */
  function applyKitColor(club) {
    if (club.kit.crestColor) document.documentElement.style.setProperty('--kit-gold', intToHex(club.kit.crestColor));
  }

  function tile(cls, value, label, extra = '') {
    return `<div class="tile ${cls}"><span class="tile-value">${value}</span><span class="tile-label">${label}</span>${extra}</div>`;
  }

  function renderBento(club, matches) {
    const diff = club.goals - club.goalsAgainst;
    const cleanRecent = matches.filter((m) => m.ga === 0).length;
    const biggest = [...matches].sort((a, b) => (b.gf - b.ga) - (a.gf - a.ga))[0];
    $('#bento').innerHTML = [
      tile('tile-hero', pct(club.wins, club.games, 1), 'אחוז ניצחונות',
        `${window.HB.recordBar(club.wins, club.ties, club.losses)}
         <div class="rb-legend"><span><i class="dot rb-w"></i>ניצחון ${fmt(club.wins)}</span><span><i class="dot rb-d"></i>תיקו ${fmt(club.ties)}</span><span><i class="dot rb-l"></i>הפסד ${fmt(club.losses)}</span></div>`),
      tile('tile-wide', `${per(club.goals, club.games)} <small>/</small> ${per(club.goalsAgainst, club.games)}`, 'שערים בעד / נגד למשחק',
        `<span class="tile-foot">${fmt(club.goals)} כבשנו, ${fmt(club.goalsAgainst)} ספגנו</span>`),
      tile('', `<bdi>${signed(diff)}</bdi>`, 'הפרש שערים'),
      tile('', per(club.wins * 3 + club.ties, club.games), 'נקודות למשחק'),
      tile('tile-wide', `${fmt(club.promotions)} <small>עליות</small> ${fmt(club.relegations)} <small>ירידות</small>`, 'מעברי ליגה לאורך הקריירה'),
      tile('', window.HB.divisionLabel(club.bestDivision), 'הליגה הכי גבוהה'),
      tile('', fmt(club.unbeatenStreak), 'רצף ללא הפסד כרגע'),
      tile('', fmt(club.playoffGames), 'משחקי פלייאוף'),
      tile('', pct(cleanRecent, matches.length), `שער נקי ב-${fmt(matches.length)} האחרונים`),
      biggest ? tile('tile-wide', `<span dir="ltr">${biggest.gf}–${biggest.ga}</span>`, `הניצחון הגדול האחרון, מול ${esc(biggest.opponent.name)}`) : '',
    ].join('');
  }

  /* The current Clubs league: Elite on top, then leagues 1 (highest) to 5. EA's settings endpoint still returns the
     old 10-division table with its points, which no longer applies, so it isn't used here. */
  const LADDER = [{ id: 'elite', label: 'אליטה' }, 1, 2, 3, 4, 5].map((r) => (typeof r === 'number' ? { id: r, label: `ליגה ${r}` } : r));

  function renderLadder(club) {
    const current = window.HB.gameDivision(club.season?.currentDivision);
    const best = window.HB.gameDivision(club.bestDivision);
    $('#ladder').innerHTML = LADDER.map(({ id, label }) => {
      const isNow = id === current;
      const isBest = id === best;
      const tags = [
        isNow ? '<span class="tag tag-now">אנחנו כאן</span>' : '',
        isBest ? '<span class="tag tag-best">השיא שלנו</span>' : '',
      ].join('');
      return `<li class="rung${isNow ? ' is-now' : ''}${isBest ? ' is-best' : ''}">
        <span class="rung-num">${id === 'elite' ? '★' : id}</span>
        <span class="rung-label">${label}</span>
        <span class="rung-tags">${tags}</span>
      </li>`;
    }).join('');
  }

  /* The all-time record carries a division field too, but it is not a league the club plays in (it reads as league 4 while the club is in league 2), so only the season column shows a league. */
  function seasonColumn(title, s, showLeague = true) {
    if (!s) return `<div class="season-col"><h4>${title}</h4><p class="empty">אין נתונים.</p></div>`;
    const w = num(s.wins), d = num(s.ties), l = num(s.losses), g = num(s.gamesPlayed);
    const rows = [
      ...(showLeague ? [['ליגה', window.HB.divisionLabel(s.currentDivision)]] : []),
      ['נקודות', fmt(num(s.points))],
      ['משחקים', fmt(g)],
      ['מאזן', recordHtml(w, d, l)],
      ['אחוז ניצחונות', pct(w, g, 1)],
      ['שערים', `<bdi dir="ltr">${fmt(num(s.goals))}–${fmt(num(s.goalsAgainst))}</bdi>`],
      ['שערים נקיים', `${fmt(num(s.cleanSheets))} (${pct(num(s.cleanSheets), g)})`],
      ['עליות / ירידות', `${fmt(num(s.promotions))} / ${fmt(num(s.relegations))}`],
      ['משחקי פלייאוף', fmt(num(s.gamesPlayedPlayoff))],
    ];
    return `<div class="season-col"><h4>${title}</h4>
      <dl class="facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`;
  }

  function renderSeason(club) {
    const achievements = club.playoffAchievements.map((a) =>
      `<li>עונה ${esc(a.seasonId)}: הסיום הכי טוב: ${esc(window.HB.divisionLabel(a.bestDivision))}</li>`).join('');
    $('#season').innerHTML = `
      <div class="season-cols">${seasonColumn('העונה הנוכחית', club.season)}${seasonColumn('כל הזמנים', club.allTimeBoard, false)}</div>
      ${achievements ? `<h4 class="facts-h">הישגי עונות קודמות</h4><ul class="achievements">${achievements}</ul>` : ''}`;
  }

  window.HB = Object.assign(window.HB, { applyKitColor, renderBento, renderLadder, renderSeason });
})();
