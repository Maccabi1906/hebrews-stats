/* Entry point: validates the data file, renders every section, wires the shared tooltip. */
(function () {
  'use strict';

  /* A crest EA no longer serves just disappears (replaces inline onerror, which the CSP forbids). */
  document.addEventListener('error', (e) => {
    if (e.target instanceof HTMLImageElement && e.target.src.startsWith('https://eafc24.content.easports.com/')) e.target.remove();
  }, true);
  const HB = window.HB;
  const { $ } = HB;

  function showError(message) {
    $('#main').innerHTML = `<section class="section wrap"><div class="panel error-panel">
      <h2>אין נתונים להצגה</h2>
      <p>${HB.esc(message)}</p>
      <p>הריצו בטרמינל מתוך התיקייה <code dir="ltr">./fetch-data.sh</code> ואז רעננו את הדף.</p>
    </div></section>`;
  }

  function setupTooltip() {
    const tip = $('#tooltip');
    const show = (el, x, y) => {
      tip.textContent = el.dataset.tip;
      tip.hidden = false;
      const r = tip.getBoundingClientRect();
      const left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2));
      const top = y - r.height - 14 < 8 ? y + 18 : y - r.height - 14;
      tip.style.transform = `translate(${left}px, ${top}px)`;
    };
    const hide = () => { tip.hidden = true; };
    document.addEventListener('pointermove', (e) => {
      const el = e.target.closest('[data-tip]');
      if (el) show(el, e.clientX, e.clientY);
      else hide();
    });
    document.addEventListener('focusin', (e) => {
      const el = e.target.closest('[data-tip]');
      if (!el) return hide();
      const r = el.getBoundingClientRect();
      show(el, r.left + r.width / 2, r.top);
    });
    document.addEventListener('focusout', hide);
    window.addEventListener('scroll', hide, { passive: true });
  }

  function renderFetched(club) {
    if (!club.fetchedAt) return;
    const t = Date.parse(club.fetchedAt) / 1000;
    $('#nav-fetched').textContent = `עודכן ${HB.timeAgo(t)}`;
    $('#footer-fetched').textContent = `משיכה אחרונה: ${HB.formatDate(t)}`;
  }

  function init() {
    const data = window.HEBREWS_DATA;
    if (!data || !data.clubId) {
      showError('הקובץ data/hebrews.js חסר או ריק.');
      return;
    }
    try {
      const club = HB.buildClub(data);
      const matches = HB.buildMatches(data);
      /* Squad, players table, leaders and records: current season by default once there are two (js/model.js). */
      const seasonMatches = HB.seasonScoped(matches, data);
      const recent = HB.aggregateRecent(seasonMatches);
      const squad = HB.buildSquad(data, recent);
      HB.setDisplayNames(squad);
      const rated = HB.competitive(matches); /* league + playoff: what standouts and the coach use (all seasons) */
      const seasonRated = HB.competitive(seasonMatches);
      HB.renderSeasonBars(data);

      HB.renderHero(club, matches);
      HB.renderBento(club, matches);
      HB.renderStandings(HB.buildStandings(data, club), club);
      HB.renderLadder(club);
      HB.renderSeason(club);
      HB.renderMatches(matches);
      HB.renderToday(matches);
      HB.renderSquadGrid(squad, seasonRated);
      HB.setupTable(squad, recent);
      HB.renderLeaders(squad, club, seasonRated);
      HB.setupPlayerPanel(squad);
      HB.renderSingleRecords(seasonMatches);
      HB.renderAwards(rated, squad);
      HB.setupMatchLinks(matches);
      HB.setupRowPick();
      HB.setupNav?.();
      HB.setupHeroMotion?.();
      HB.setupScrollMotion?.();
      renderFetched(club);
      setupTooltip();
    } catch (err) {
      showError(`הנתונים נטענו אבל לא הצלחנו לקרוא אותם: ${err instanceof Error ? err.message : String(err)}`);
      throw err;
    }
  }

  init();
})();
