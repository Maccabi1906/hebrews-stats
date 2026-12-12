/* Hero, overview bento, division ladder and the EA league-table panel. */
(function () {
  'use strict';
  const { recordHtml, esc, fmt, pct, per, signed, num, crestUrl, intToHex, $, RESULT_LABEL, RESULT_SHORT, formatDate } = window.HB;

  function renderHero(club, matches) {
    const crest = $('#crest');
    /* Our own copy of the club crest loads with the page; EA's copy only if ours is missing. */
    crest.src = 'assets/crest.webp';
    if (club.crest) crest.onerror = () => { crest.onerror = null; crest.src = crestUrl(club.crest); };
    crest.addEventListener('error', () => { crest.hidden = true; }, { once: true });

    const root = document.documentElement.style;
    if (club.kit.crestColor) root.setProperty('--kit-gold', intToHex(club.kit.crestColor));

    $('#hero-meta').innerHTML = [
      club.stadium ? `<span>${esc(club.stadium)}</span>` : '',
      `<span>מועדון <bdi>#${esc(club.clubId)}</bdi></span>`,
      `<span>PS5 / Xbox Series</span>`,
    ].join('');

    $('#hero-record').innerHTML = `
      <span class="hr-item"><b>${fmt(club.wins)}</b> ניצחונות</span>
      <span class="hr-item"><b>${fmt(club.ties)}</b> תיקו</span>
      <span class="hr-item"><b>${fmt(club.losses)}</b> הפסדים</span>
      <span class="hr-item"><b>${fmt(club.games)}</b> משחקים</span>`;

    $('#hero-sr').textContent = fmt(club.skillRating);
    const currentDiv = num(club.season?.currentDivision);
    $('#hero-div').textContent = currentDiv ? window.HB.divisionLabel(currentDiv).replace('ליגה ', '') : '—';

    const last = matches.slice(0, 10);
    $('#form-pills').innerHTML = last.length
      ? last.map((m) => `
        <li><a class="pill pill-${m.result}" href="#match-${esc(m.id)}" data-open-match="${esc(m.id)}" aria-label="${esc(`${RESULT_LABEL[m.result]} ${m.gf}–${m.ga} מול ${m.opponent.name}, ${formatDate(m.timestamp)}. פתיחת פירוט המשחק`)}">
          <span class="pill-res" aria-label="${RESULT_LABEL[m.result]}">${RESULT_SHORT[m.result]}</span>
          <span class="pill-score" dir="ltr">${m.gf}–${m.ga}</span>
          <span class="pill-opp">${m.opponent.crest ? `<img src="${crestUrl(m.opponent.crest)}" width="18" height="18" alt="" loading="lazy">` : ''}<bdi>${esc(m.opponent.name)}</bdi></span>
        </a></li>`).join('')
      : '<li class="empty">אין משחקים שמורים</li>';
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

  window.HB = Object.assign(window.HB, { renderHero, renderBento, renderLadder, renderSeason });
})();
