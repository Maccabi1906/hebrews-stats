/* Standings: division, region and the global EA boards. EA publishes only each board's top 100. */
(function () {
  'use strict';
  const MIN_WINS = 5; /* must match MIN_WINS_FOR_PACE in model.js */
  const { esc, fmt, $, crestUrl } = window.HB;

  function boardStatus(b, unit) {
    if (b.entry) return { big: `#${fmt(b.entry.rank)}`, small: 'מתוך 100 המובילים' };
    return { big: 'מחוץ ל-100', small: `חסרים ${fmt(b.gap)} ${unit} כדי להיכנס` };
  }

  /* Under "outside the top 100": how many wins the gap is, from our measured points per win, plus a push. */
  function climbBlock(st) {
    const b = st.allTimeBoard;
    if (b.entry || !b.gap) return '';
    const p = st.ratingPace;
    const target = `${fmt(b.cutoff)} נקודות, הדירוג של מקום 100 היום`;
    if (!p || p.measuring) {
      return `<div class="st-climb">
        <p class="st-climb-goal">היעד: <bdi>${target}</bdi>. אנחנו על ${fmt(st.us.skillRating)}.</p>
        <p class="st-note">EA לא מפרסמת כמה נקודות שווה ניצחון, אז אנחנו מודדים את זה מהמשחקים שלנו. מספיק לנו ${fmt(MIN_WINS)} ניצחונות מתועדים${p && p.wins ? ` (יש ${fmt(p.wins)})` : ''}, ואז יופיע כאן כמה ניצחונות חסרים.</p>
        <p class="st-push">${fmt(b.gap)} נקודות זה לא חלום, זה רצף. ניצחון על קבוצה חזקה, ניצחון בהפרש ומשחקי פלייאוף מזיזים את הדירוג הכי הרבה.</p>
      </div>`;
    }
    const straight = Math.ceil(b.gap / p.perWin);
    const pace = p.perMatch > 0 ? Math.ceil(b.gap / p.perMatch) : null;
    const tenWins = Math.min(b.gap, Math.round(p.perWin * 10));
    return `<div class="st-climb">
      <p class="st-climb-n"><b>${fmt(straight)}</b> ניצחונות רצופים</p>
      <p class="st-climb-goal">וזה בפנים. ניצחון שווה לנו בממוצע כ-${fmt(p.perWin, 1)} נקודות${p.perLoss < 0 ? `, הפסד מוריד כ-${fmt(-p.perLoss, 1)}` : ''}.</p>
      <p class="st-note">${pace ? `בקצב שלנו העונה (המאזן של העונה, כולל הפסדים ותיקו) זה כ-${fmt(pace)} משחקים.` : 'בקצב שלנו העונה הדירוג לא עולה: ההפסדים מוחקים את הניצחונות.'} המדידה מבוססת על ${fmt(p.winsLogged)} ניצחונות מתועדים, ויריבה חזקה או ניצחון בהפרש שווים יותר.</p>
      <p class="st-push">כל ערב של 10 ניצחונות מוריד כ-${fmt(tenWins)} נקודות מהפער. ${fmt(b.gap)} נקודות, ${fmt(straight)} ניצחונות. קדימה.</p>
    </div>`;
  }

  const NEIGHBOURS = 2;

  /* Once we're in the top 100: the clubs right above and below us on that board. */
  function neighbours(b, key, unit) {
    if (!b.entry) return '';
    const i = b.list.indexOf(b.entry);
    const near = b.list.slice(Math.max(0, i - NEIGHBOURS), i + NEIGHBOURS + 1);
    return `<ol class="st-near">${near.map((c) => `<li class="${c === b.entry ? 'is-us' : ''}">
      <span class="st-near-rank">#${fmt(c.rank)}</span>
      <span class="st-club">${c.crest ? `<img src="${crestUrl(c.crest)}" width="22" height="22" alt="" loading="lazy">` : ''}<bdi>${esc(c.name)}</bdi></span>
      <b>${fmt(c[key])} <small>${unit}</small></b></li>`).join('')}</ol>`;
  }

  function headCards(st, club) {
    const div = st.us.division;
    const cur = boardStatus(st.currentBoard, 'ניצחונות');
    const all = boardStatus(st.allTimeBoard, 'נקודות דירוג');
    const regionRank = (b) => {
      if (!b.entry) return null;
      return b.regionClubs.findIndex((c) => c.clubId === st.us.clubId) + 1;
    };
    const rr = regionRank(st.allTimeBoard) || regionRank(st.currentBoard);
    return `
      <article class="st-card st-card-div">
        <h3>הליגה שלנו העונה</h3>
        <div class="st-main"><span class="st-big">${window.HB.divisionLabel(div)}</span></div>
        <p>${club.bestDivision === div ? 'זו הליגה הכי גבוהה שהגענו אליה' : `השיא שלנו: ${window.HB.divisionLabel(club.bestDivision)}`}</p>
      </article>
      <article class="st-card">
        <h3>אזור</h3>
        <div class="st-main"><span class="st-big" lang="en">${esc(st.region)}</span></div>
        <p>${rr ? `מקום ${fmt(rr)} באזור מתוך המועדונים שבטבלאות` : 'עוד לא בטבלאות של 100 המובילים'}</p>
        <p class="st-note">${fmt(st.allTimeBoard.regionClubs.length)} מועדונים מהאזור ב-100 המובילים של כל הזמנים, ${fmt(st.currentBoard.regionClubs.length)} בעונה הנוכחית. קוד האזור הוא הקוד ש-EA מחזירה.</p>
      </article>
      <article class="st-card">
        <h3>עונה נוכחית, עולמי</h3>
        <div class="st-main"><span class="st-big">${cur.big}</span></div>
        <p>${cur.small}</p>
        ${neighbours(st.currentBoard, 'wins', 'ניצ׳')}
        <p class="st-note">הטבלה מדורגת לפי ניצחונות בעונה. לנו ${fmt(st.us.seasonWins)} ניצחונות.</p>
      </article>
      <article class="st-card">
        <h3>כל הזמנים, עולמי</h3>
        <div class="st-main"><span class="st-big">${all.big}</span></div>
        <p>${all.small}</p>
        ${neighbours(st.allTimeBoard, 'skillRating', 'נק׳')}
        ${climbBlock(st) || `<p class="st-note">הטבלה מדורגת לפי דירוג כישורים. לנו ${fmt(st.us.skillRating)}.</p>`}
      </article>`;
  }

  /* Track from 0 to the leader's value: where the cut-off sits and where we are. */
  function gauge(title, b, ours, key, unit) {
    if (!b.leader) return '';
    const max = Math.max(b.leader[key], ours) || 1;
    const at = (v) => `${Math.min(100, (v / max) * 100)}%`;
    return `<div class="gauge">
      <div class="gauge-head"><span>${title}</span><span>${unit}</span></div>
      <div class="gauge-track" role="img" aria-label="${esc(`${title}: אנחנו ${fmt(ours)}, סף הכניסה ${fmt(b.cutoff)}, המקום הראשון ${fmt(b.leader[key])}`)}">
        <span class="gauge-fill" style="inline-size:${at(ours)}"></span>
        <span class="gauge-cut" style="inset-inline-start:${at(b.cutoff)}" data-tip="${esc(`סף הכניסה ל-100: ${fmt(b.cutoff)}`)}" tabindex="0"></span>
        <span class="gauge-lead" style="inset-inline-start:100%" data-tip="${esc(`מקום 1: ${b.leader.name}, ${fmt(b.leader[key])}`)}" tabindex="0"></span>
      </div>
      <div class="gauge-legend">
        <span><i class="dot g-us"></i>אנחנו ${fmt(ours)}</span>
        <span><i class="dot g-cut"></i>סף הכניסה ${fmt(b.cutoff)}</span>
        <span><i class="dot g-lead"></i>מקום 1 ${fmt(b.leader[key])}</span>
      </div>
    </div>`;
  }

  /* What EA lets us see of the other clubs: the divisions of the 100 best clubs this season, and how many are from our region. */
  function spreadBlock(st) {
    const clubs = st.currentBoard.list;
    if (!clubs.length) return '';
    const divisions = [...new Set(clubs.map((c) => c.division))].sort((a, b) => a - b);
    const max = Math.max(...divisions.map((d) => clubs.filter((c) => c.division === d).length));
    const rows = divisions.map((d) => {
      const n = clubs.filter((c) => c.division === d).length;
      return `<li class="sp-row${d === st.us.division ? ' is-us' : ''}"><span class="sp-name">${window.HB.divisionLabel(d)}${d === st.us.division ? ' (אנחנו)' : ''}</span>
        <span class="sp-bar"><i style="inline-size:${(n / max) * 100}%"></i></span><b>${fmt(n)}</b></li>`;
    }).join('');
    const here = clubs.filter((c) => c.division === st.us.division).length;
    return `<div class="sp">
      <h4>איפה שאר המועדונים נמצאים</h4>
      <p class="st-note">מתוך 100 המועדונים עם הכי הרבה ניצחונות העונה, ${fmt(here)} נמצאים בליגה שלנו (${window.HB.divisionLabel(st.us.division)}).
      מהאזור שלנו (${esc(st.region)}) יש ${fmt(st.currentBoard.regionClubs.length)} ב-100 המובילים העונה ו-${fmt(st.allTimeBoard.regionClubs.length)} ב-100 המובילים של כל הזמנים.</p>
      <ol class="sp-list" aria-label="מועדונים מ-100 המובילים לפי ליגה">${rows}</ol>
      <p class="st-note">EA לא מפרסמת כמה מועדונים משחקים בסך הכל, כמה מהם באזור שלנו או בכל ליגה, ואת המקום שלנו בטבלת הליגה. האחוז שמופיע במשחק עצמו לא נחשף בנתונים שלהם, לכן כאן רק מה שאפשר לראות: 100 המובילים.</p>
    </div>`;
  }

  function renderStandings(st, club) {
    $('#standings-cards').innerHTML = headCards(st, club);
    $('#standings-gauges').innerHTML =
      gauge('עונה נוכחית: ניצחונות', st.currentBoard, st.us.seasonWins, 'wins', 'סף הכניסה ל-100 המובילים') +
      gauge('כל הזמנים: דירוג כישורים', st.allTimeBoard, st.us.skillRating, 'skillRating', 'סף הכניסה ל-100 המובילים') +
      spreadBlock(st);
  }

  window.HB = Object.assign(window.HB, { renderStandings });
})();
