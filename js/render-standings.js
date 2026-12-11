/* Standings: division, region and the global EA boards. EA publishes only each board's top 100. */
(function () {
  'use strict';
  const { esc, fmt, pct, $, crestUrl, recordHtml } = window.HB;

  /* What a season in this division asks for: under "hold" = relegation, "promotion" = up, "title" = champions. */
  function divisionScale(d, div) {
    if (!d.pointsToTitle) return '';
    const max = d.pointsToTitle;
    const hold = Math.max(0, d.pointsToHoldDivision);
    const at = (v) => `${(v / max) * 100}%`;
    const zones = [
      hold ? `<span class="ds-zone ds-down" style="inline-size:${at(hold)}"></span>` : '',
      `<span class="ds-zone ds-stay" style="inline-size:${at(d.pointsForPromotion - hold)}"></span>`,
      `<span class="ds-zone ds-up" style="inline-size:${at(max - d.pointsForPromotion)}"></span>`,
    ].join('');
    const rows = [
      hold ? `<li><i class="ds-key ds-down"></i>פחות מ-${hold} נק׳: יורדים לליגה ${div + 1}</li>` : '',
      `<li><i class="ds-key ds-stay"></i>${hold ? `${hold}–${d.pointsForPromotion - 1}` : `עד ${d.pointsForPromotion - 1}`} נק׳: נשארים בליגה ${div}</li>`,
      div > 1 ? `<li><i class="ds-key ds-up"></i>${d.pointsForPromotion} נק׳ ומעלה: עולים לליגה ${div - 1}</li>` : '',
      `<li><i class="ds-key ds-title"></i>${max} נק׳: זוכים באליפות הליגה</li>`,
    ].join('');
    return `<div class="ds">
      <p class="ds-h">כמה נקודות צריך בכל עונה בליגה ${div}</p>
      <div class="ds-bar" aria-hidden="true">${zones}</div>
      <ul class="ds-legend">${rows}</ul>
      <p class="st-note">ניצחון שווה 3 נק׳ ותיקו נקודה. EA לא מפרסמת כמה נקודות צברנו בעונה הנוכחית.</p>
    </div>`;
  }

  function boardStatus(b, unit) {
    if (b.entry) return { big: `#${fmt(b.entry.rank)}`, small: 'מתוך 100 המובילים' };
    return { big: 'מחוץ ל-100', small: `חסרים ${fmt(b.gap)} ${unit} כדי להיכנס` };
  }

  function headCards(st, club) {
    const div = st.us.division;
    const d = club.divisions[div] || {};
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
        <div class="st-main"><span class="st-big">${div ? `ליגה ${fmt(div)}` : '—'}</span></div>
        <p>${club.bestDivision === div ? 'זו הליגה הכי גבוהה שהגענו אליה' : `השיא שלנו: ליגה ${fmt(club.bestDivision)}`}</p>
        ${divisionScale(d, div)}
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
        <p class="st-note">הטבלה מדורגת לפי ניצחונות בעונה. לנו ${fmt(st.us.seasonWins)} ניצחונות.</p>
      </article>
      <article class="st-card">
        <h3>כל הזמנים, עולמי</h3>
        <div class="st-main"><span class="st-big">${all.big}</span></div>
        <p>${all.small}</p>
        <p class="st-note">הטבלה מדורגת לפי דירוג כישורים. לנו ${fmt(st.us.skillRating)}.</p>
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

  /* ---------- table with our club slotted in by value ---------- */
  const VIEWS = [
    { key: 'regionAll', label: (st) => `אזור ${st.region}, כל הזמנים`, rows: (st) => st.allTimeBoard.regionClubs, sortKey: 'skillRating', ours: (st) => st.us.skillRating, valueLabel: 'דירוג' },
    { key: 'regionCur', label: (st) => `אזור ${st.region}, העונה`, rows: (st) => st.currentBoard.regionClubs, sortKey: 'wins', ours: (st) => st.us.seasonWins, valueLabel: 'ניצחונות' },
    { key: 'division', label: (st) => `ליגה ${st.us.division}, העונה`, rows: (st) => st.sameDivision, sortKey: 'wins', ours: (st) => st.us.seasonWins, valueLabel: 'ניצחונות' },
  ];

  function tableRows(st, view) {
    const rows = view.rows(st).filter((c) => c.clubId !== st.us.clubId);
    const oursValue = view.ours(st);
    const ourEntry = view.rows(st).find((c) => c.clubId === st.us.clubId);
    const idx = rows.findIndex((c) => c[view.sortKey] < oursValue);
    const slot = idx === -1 ? rows.length : idx;
    const usRow = { ...(ourEntry || {}), isUs: true, name: st.us.name, value: oursValue, crest: st.us.crest, rank: ourEntry?.rank || 0 };
    const merged = [...rows.slice(0, slot), usRow, ...rows.slice(slot)];
    return { merged, slot, inBoard: Boolean(ourEntry) };
  }

  function renderTable(st, viewKey) {
    const view = VIEWS.find((v) => v.key === viewKey);
    const { merged, slot, inBoard } = tableRows(st, view);
    const shown = merged.slice(0, Math.max(15, slot + 3));
    const body = shown.map((c, i) => {
      const crest = c.crest ? `<img src="${crestUrl(c.crest)}" width="26" height="26" alt="" loading="lazy" onerror="this.remove()">` : '';
      const value = c.isUs ? c.value : c[view.sortKey];
      return `<tr class="${c.isUs ? 'is-us' : ''}">
        <td class="st-pos">${c.isUs && !inBoard ? '—' : fmt(i + 1)}</td>
        <th scope="row"><span class="st-club">${crest}<bdi>${esc(c.name)}</bdi></span></th>
        <td><b>${fmt(value)}</b></td>
        <td>${c.isUs && !inBoard ? '—' : `#${fmt(c.rank)}`}</td>
        <td>${c.division ? fmt(c.division) : fmt(st.us.division)}</td>
        <td>${c.isUs && !inBoard ? '' : recordHtml(c.wins, c.ties, c.losses)}</td>
        <td>${c.isUs && !inBoard ? '' : pct(c.wins, c.games)}</td>
      </tr>`;
    }).join('');
    const note = inBoard
      ? 'אנחנו מופיעים בטבלה הרשמית.'
      : `אנחנו לא ב-100 המובילים, אז השורה שלנו ממוקמת לפי ה${view.valueLabel} שלנו (${fmt(view.ours(st))}) ביחס למועדונים שכן מופיעים.`;
    $('#standings-table').innerHTML = `
      <thead><tr><th scope="col">מקום</th><th scope="col">מועדון</th><th scope="col">${view.valueLabel}</th><th scope="col">מקום עולמי</th><th scope="col">ליגה</th><th scope="col">מאזן</th><th scope="col">ניצחון %</th></tr></thead>
      <tbody>${body || '<tr><td colspan="7" class="empty">אין מועדונים מהקבוצה הזו בטבלאות.</td></tr>'}</tbody>`;
    $('#standings-note').textContent = note;
  }

  function renderStandings(st, club) {
    $('#standings-cards').innerHTML = headCards(st, club);
    $('#standings-gauges').innerHTML =
      gauge('עונה נוכחית: ניצחונות', st.currentBoard, st.us.seasonWins, 'wins', 'סף הכניסה ל-100 המובילים') +
      gauge('כל הזמנים: דירוג כישורים', st.allTimeBoard, st.us.skillRating, 'skillRating', 'סף הכניסה ל-100 המובילים');
    const tabs = $('#standings-tabs');
    tabs.innerHTML = VIEWS.map((v, i) =>
      `<button role="tab" class="tab" aria-selected="${i === 0}" data-view="${v.key}">${esc(v.label(st))}</button>`).join('');
    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-view]');
      if (!b) return;
      tabs.querySelectorAll('[data-view]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      renderTable(st, b.dataset.view);
    });
    renderTable(st, VIEWS[0].key);
  }

  window.HB = Object.assign(window.HB, { renderStandings });
})();
