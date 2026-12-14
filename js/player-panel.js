/* Full player profile in a <dialog>: every career field EA returns, decoded stats from stored matches, match log. */
(function () {
  'use strict';
  const { esc, fmt, per, pct, $, posLabel, nationLabel, ratingClass, formatDate, RESULT_SHORT, RESULT_LABEL, STAT_GROUPS, statValue } = window.HB;

  const tile = (value, label) => `<div class="pp-tile"><b>${value}</b><span>${label}</span></div>`;

  function careerTiles(p) {
    return [
      tile(fmt(p.games), 'משחקים במועדון'),
      tile(fmt(p.goals), 'שערים'),
      tile(fmt(p.assists), 'בישולים'),
      tile(fmt(p.goals + p.assists), 'שערים + בישולים'),
      tile(per(p.goals, p.games), 'שערים למשחק'),
      tile(per(p.assists, p.games), 'בישולים למשחק'),
      tile(`<span class="rating ${ratingClass(p.ratingAve)}">${p.ratingAve.toFixed(1)}</span>`, 'ציון EA ממוצע'),
      tile(fmt(p.motm), `שחקן המשחק (${pct(p.motm, p.games)})`),
      tile(`${p.winRate}%`, 'אחוז ניצחונות'),
      tile(fmt(p.passesMade), 'מסירות מוצלחות'),
      tile(per(p.passesMade, p.games, 1), 'מסירות למשחק'),
      tile(`${p.passPct}%`, 'דיוק מסירות'),
      tile(fmt(p.tackles), 'תיקולים מוצלחים'),
      tile(`${p.tacklePct}%`, 'הצלחת תיקולים'),
      tile(`${p.shotPct}%`, 'הצלחת בעיטות'),
      tile(fmt(p.cleanSheets), 'שערים נקיים'),
    ].join('');
  }

  function groupCards(recent) {
    const minutes = (recent.secondsPlayed || 0) / 60;
    return STAT_GROUPS.filter((g) => g.key !== 'general').map((g) => {
      const rows = g.stats.map(([key, label, isPct]) => {
        const total = statValue(recent, key);
        if (isPct) return `<tr><th scope="row">${label}</th><td colspan="3">${total}%</td></tr>`;
        return `<tr><th scope="row">${label}</th><td>${fmt(total)}</td><td>${per(total, recent.games, 1)}</td><td>${minutes ? fmt((total / minutes) * 90, 1) : '—'}</td></tr>`;
      }).join('');
      return `<section class="pp-group" aria-label="${g.label}">
        <h4>${g.label}</h4>
        <table class="pp-table"><thead><tr><th scope="col">נתון</th><th scope="col">סה״כ</th><th scope="col">למשחק</th><th scope="col">ל-90 דק׳</th></tr></thead>
        <tbody>${rows}</tbody></table>
      </section>`;
    }).join('');
  }

  function ratingChart(log) {
    const pts = [...log].reverse();
    if (pts.length < 2) return '';
    const W = 640, H = 170, pad = 28, lo = 5, hi = 10;
    const x = (i) => W - pad - (i / (pts.length - 1)) * (W - pad * 2);
    const y = (r) => H - pad - ((Math.min(hi, Math.max(lo, r)) - lo) / (hi - lo)) * (H - pad * 2);
    const grid = [6, 7, 8, 9, 10].map((g) => `<line class="grid" x1="${pad}" x2="${W - pad}" y1="${y(g)}" y2="${y(g)}"/><text class="tick" x="${W - pad + 6}" y="${y(g) + 4}">${g}</text>`).join('');
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.line.rating).toFixed(1)}`).join('');
    const dots = pts.map((p, i) => `<g class="mark" tabindex="0" data-tip="${esc(`${formatDate(p.match.timestamp)} · מול ${p.match.opponent.name} · ציון ${p.line.rating.toFixed(1)}`)}">
      <circle class="hit" cx="${x(i)}" cy="${y(p.line.rating)}" r="14"/>
      <circle class="pp-dot pp-dot-${p.match.result}" cx="${x(i)}" cy="${y(p.line.rating)}" r="5"/></g>`).join('');
    return `<figure class="pp-chart chart"><figcaption>ציון EA בכל משחק, מהישן (ימין) לחדש</figcaption>
      <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="ציונים לאורך המשחקים">${grid}<path class="pp-line" d="${line}"/>${dots}</svg></figure>`;
  }

  function matchLog(log) {
    /* Tapping a match opens its full box score in a pane right under the table, in the same profile. */
    const rows = log.map(({ match: m, line: l }) => `<tr class="pp-log-row" data-pp-match="${esc(m.id)}" tabindex="0" role="button" aria-label="${esc(`פרטי המשחק מול ${m.opponent.name}`)}">
      <td>${formatDate(m.timestamp)}</td>
      <th scope="row"><bdi>${esc(m.opponent.name)}</bdi></th>
      <td><span class="pp-res pp-res-${m.result}" aria-label="${RESULT_LABEL[m.result]}">${RESULT_SHORT[m.result]}</span> <bdi dir="ltr">${m.gf}–${m.ga}</bdi></td>
      <td><span class="rating ${ratingClass(l.rating)}">${l.rating.toFixed(1)}</span>${l.mom ? ' <span class="motm">★</span>' : ''}</td>
      <td>${l.goals}</td><td>${l.assists}</td>
      <td>${l.shots} <small>(${l.shotsOn})</small></td>
      <td>${l.passesmade}/${l.passattempts}</td>
      <td>${l.dribbles}</td>
      <td>${l.tacklesmade}/${l.tackleattempts}</td>
      <td>${l.interceptions}</td>
      <td>${l.possessionLost}</td>
      <td>${Math.round(l.secondsPlayed / 60)}′</td>
    </tr>`).join('');
    return `<div class="table-wrap"><table class="stats-table pp-log">
      <thead><tr><th scope="col">תאריך</th><th scope="col">יריב</th><th scope="col">תוצאה</th><th scope="col">ציון EA</th><th scope="col">ש׳</th><th scope="col">ב׳</th><th scope="col">בעיטות (למסגרת)</th><th scope="col">מסירות</th><th scope="col">דריבלים</th><th scope="col">תיקולים</th><th scope="col">חטיפות</th><th scope="col">איבודים</th><th scope="col">דקות</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      <p class="pp-sub">לחצו על משחק כדי לראות את כל הפרטים שלו כאן.</p>
      <div class="pp-match" hidden></div>`;
  }

  /* What the coach said about this player: the latest weekly report, the latest 10-match summary and his latest match. */
  function coachWords(p) {
    const store = window.HEBREWS_SUMMARIES || {};
    const latest = (obj, order) => Object.entries(obj || {}).sort(order).map(([, v]) => v);
    const find = (list) => list.map((s) => ({ s, me: (s.players || []).find((x) => x.name === p.tag) })).find((x) => x.me);
    const profile = find(latest(store.profiles, ([a], [b]) => Number(b) - Number(a)));
    const week = find(latest(store.weeks, ([a], [b]) => b.localeCompare(a)));
    const block = find(latest(store.blocks, ([a], [b]) => Number(b) - Number(a)));
    const match = find(latest(store.matches, ([, a], [, b]) => (b.timestamp || 0) - (a.timestamp || 0)));
    if (!profile && !week && !block && !match) return '';
    /* Points that repeat the main sentence's number are left out, so nothing is said twice. */
    const lead = (t) => (String(t).match(/\d+(?:\.\d+)?/) || [''])[0];
    const nums = (t) => new Set(String(t).match(/\d+(?:\.\d+)?/g) || []);
    const fresh = (items, main) => (items || []).filter((t) => !lead(t) || !nums(main).has(lead(t)));
    const list = (cls, title, items) => (items?.length ? `<div class="pp-cw-pts ${cls}"><h5>${title}</h5><ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '');
    const DAY = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    /* One main card: the weekly report when he is in it, otherwise the latest 10-match summary (they cover the same games). */
    /* The coach's profile of him comes first when there is one: it is built from every match. */
    const main = profile
      ? { label: `איך המאמן רואה אותו (אחרי ${fmt(profile.s.matches)} משחקים)`, me: { conclusion: `${profile.me.profile} ${profile.me.position ? `העמדה שלו: ${profile.me.position}.` : ''}`, strengths: profile.me.strengths, critique: profile.me.weaknesses, focusLabel: 'עד ההערכה הבאה', focus: profile.me.trend ? [profile.me.trend, ...(profile.me.goals || []).map((g) => `יעד: ${g.measure}, מ-${g.from ?? '?'} ל-${g.target}`)] : profile.me.focus } }
      : week
      ? { label: `הדוח השבועי (${DAY.format(new Date(`${week.s.from}T12:00:00Z`))} עד ${DAY.format(new Date(`${week.s.to}T12:00:00Z`))})`, me: week.me }
      : block ? { label: `סיכום משחקים ${fmt(block.s.first)}–${fmt(block.s.last)}`, me: block.me } : null;
    const mainCard = main ? `<article class="pp-cw"><h4>${main.label}</h4><p class="pp-cw-main">${esc(main.me.conclusion)}</p>
      ${list('pp-cw-plus', 'חוזקות', fresh(main.me.strengths, main.me.conclusion))}
      ${list('pp-cw-minus', 'מה לתקן', fresh(main.me.critique, main.me.conclusion))}
      ${list('pp-cw-focus', main.me.focusLabel || 'משימות לשבוע הבא', main.me.focus)}
      ${main.me.role ? `<p class="aw-role"><b>התפקיד שלך בשבוע הבא:</b> ${esc(main.me.role)}</p>` : ''}</article>` : '';
    /* The latest match adds one line of its own: the verdict on that game. */
    const matchLine = match ? `<p class="pp-cw-match"><b>במשחק האחרון עם סיכום (${esc(match.s.headline || '')}):</b> ${esc(match.me.verdict)}</p>` : '';
    return `<section class="pp-section pp-coach"><h3>דברי המאמן</h3>${window.HB.coachByline()}${mainCard}${matchLine}</section>`;
  }

  /* Profile of a standout, from their card: only the matches of that day or week, with a warm write-up from the coach about them. */
  function scopedHtml(p, scope) {
    const [kind, key] = scope.split(':');
    const inScope = (m) => (kind === 'day' ? window.HB.dayOf(m) === key : window.HB.weekStart(window.HB.dayOf(m)) === key);
    const matches = (p.recent?.log || []).map((x) => x.match).filter(inScope);
    const rec = matches.length ? window.HB.aggregateRecent(matches).find((r) => r.name === p.tag) : null;
    if (!rec) return panelHtml(p);
    const row = window.HB.playerPeriod(matches).find((r) => r.name === p.tag);
    const text = (window.HEBREWS_SUMMARIES?.standouts || {})[scope];
    const DAY = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    const when = kind === 'day' ? DAY.format(new Date(`${key}T12:00:00Z`)) : `השבוע שמתחיל ב-${DAY.format(new Date(`${key}T12:00:00Z`))}`;
    const title = kind === 'day' ? 'מצטיין היום' : 'מצטיין השבוע';
    const praise = text
      ? `<article class="pp-cw"><h4>${title}, ${esc(when)}</h4><p class="pp-cw-main">${esc(text.praise)}</p>
          ${kind === 'week' && text.matches ? `<p class="muted">הסיכום נכתב אחרי ${fmt(text.matches)} משחקי השבוע.</p>` : ''}
          ${text.highlights?.length ? `<div class="pp-tiles">${text.highlights.map((h) => tile(esc(h.value), esc(h.label))).join('')}</div>` : ''}</article>`
      : `<p class="muted">סיכום המאמן על ${esc(when)} ייכתב בדקות הקרובות.</p>`;
    const tiles = [
      tile(fmt(rec.games), 'משחקים בתקופה'), tile(fmt(rec.wins), 'ניצחונות'),
      tile(window.HB.toRating(row.index).toLocaleString('he-IL', { minimumFractionDigits: 1 }), 'הדירוג שלנו: ממוצע (מתוך 10)'),
      tile(fmt(rec.goals), 'שערים'), tile(fmt(rec.assists), 'בישולים'),
      tile(fmt(statValue(rec, 'throughBalls')), 'כדורי עומק'),
      tile(fmt(rec.passesMade ?? rec.passesmade), 'מסירות מוצלחות'),
      tile(fmt(rec.tacklesmade), 'תיקולים מוצלחים'),
      tile(fmt(statValue(rec, 'possessionLost')), 'איבודים'),
    ].join('');
    return `
      <header class="pp-head">
        <span class="pc-ovr" aria-label="דירוג EA כללי ${p.overall}"><small>OVR EA</small>${p.overall || '—'}</span>
        ${window.HB.avatarHtml(p.tag, 'pp-avatar')}
        <div>
          <h2 id="pp-title"><bdi>${esc(p.proName)}</bdi></h2>
          <p>${title}, ${esc(when)}</p>
        </div>
        <button class="pp-close" type="button" data-close aria-label="סגירה">✕</button>
      </header>
      <section class="pp-section pp-coach"><h3>דברי המאמן</h3>${window.HB.coachByline()}${praise}</section>
      <section class="pp-section"><h3>הנתונים של ${kind === 'day' ? 'היום' : 'השבוע'}</h3><div class="pp-tiles">${tiles}</div></section>
      <section class="pp-section"><h3>מפורט</h3><div class="pp-groups">${groupCards(rec)}</div></section>
      <section class="pp-section"><h3>משחק אחרי משחק</h3>${matchLog(rec.log)}</section>
      <p class="pp-full"><button class="link-btn" type="button" data-full="${esc(p.tag)}">לפרופיל המלא של השחקן</button></p>`;
  }

  function panelHtml(p) {
    const r = p.recent;
    return `
      <header class="pp-head">
        <span class="pc-ovr" aria-label="דירוג EA כללי ${p.overall}"><small>OVR EA</small>${p.overall || '—'}</span>
        ${window.HB.avatarHtml(p.tag, 'pp-avatar')}
        <div>
          <h2 id="pp-title"><bdi>${esc(p.proName)}</bdi></h2>
          <p>${posLabel(p.pos)}, ${nationLabel(p.nation)}${p.height ? `, ${p.height} ס״מ` : ''}</p>
        </div>
        <button class="pp-close" type="button" data-close aria-label="סגירה">✕</button>
      </header>
      ${coachWords(p)}
      <section class="pp-section"><h3>קריירה במועדון</h3><div class="pp-tiles">${careerTiles(p)}</div></section>
      ${r ? `
        <section class="pp-section">
          <h3>מהמשחקים השמורים</h3>
          <p class="pp-sub">${fmt(r.games)} משחקים, ${fmt(Math.round(r.secondsPlayed / 60))} דקות, ${fmt(r.wins)} ניצחונות. נתונים מפורטים מתוך אירועי המשחק של EA.</p>
          ${ratingChart(r.log)}
          <div class="pp-groups">${groupCards(r)}</div>
        </section>
        <section class="pp-section"><h3>משחק אחרי משחק</h3>${matchLog(r.log)}</section>`
      : '<section class="pp-section"><p class="muted">השחקן לא שיחק באף אחד מהמשחקים השמורים, אז אין נתונים מפורטים.</p></section>'}`;
  }

  /* Player finder: type to narrow the list, pick a player (or press Enter) to open the full stats. */
  function setupFinder(squad) {
    const input = $('#finder-input');
    const list = $('#finder-list');
    if (!input || !list) return;
    const players = [...squad].sort((a, b) => b.games - a.games);
    const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9\u0590-\u05ff]/g, '');
    const paint = () => {
      const q = norm(input.value);
      const shown = players.filter((p) => !q || norm(p.proName).includes(q) || norm(p.tag).includes(q));
      list.innerHTML = shown.length
        ? shown.map((p) => `<li><button class="finder-chip" type="button" data-player="${esc(p.tag)}">
            ${window.HB.avatarHtml(p.tag, 'finder-avatar')}<b><bdi>${esc(p.proName)}</bdi></b><span>${posLabel(p.pos)}, ${fmt(p.games)} משחקים</span></button></li>`).join('')
        : '<li class="finder-none">לא נמצא שחקן בשם הזה.</li>';
    };
    input.addEventListener('input', paint);
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      list.querySelector('[data-player]')?.click();
    });
    paint();
  }

  function setupPlayerPanel(squad) {
    const dialog = $('#player-panel');
    const body = $('#player-panel-body');
    let opener = null;
    let currentTag = null;
    let pushed = false;
    const open = (tag, trigger, scope = '') => {
      const p = squad.find((s) => s.tag === tag);
      if (!p) return;
      currentTag = tag;
      opener = trigger;
      body.innerHTML = scope ? scopedHtml(p, scope) : panelHtml(p);
      if (!dialog.open) dialog.showModal();
      body.scrollTop = 0;
      /* A link to this player can be shared: #player=<gamertag>. Opened by a tap: a history entry of its own, so the
         phone's back closes the profile and the page stays where it was (js/ix-shell.js). */
      const hash = `#player=${encodeURIComponent(tag)}`;
      if (trigger && !pushed && window.IXShell && window.IXShell.pushEntry) { window.IXShell.pushEntry({ ixView: window.IXShell.current(), ixPanel: true }, hash); pushed = true; }
      else history.replaceState(history.state, '', hash);
    };
    const fromHash = () => {
      const m = location.hash.match(/^#player=(.+)$/);
      if (m) open(decodeURIComponent(m[1]), null);
    };
    window.addEventListener('hashchange', fromHash);
    fromHash();
    setupFinder(squad);
    document.addEventListener('click', (e) => {
      const full = e.target.closest('[data-full]');
      if (full) { open(full.dataset.full, opener); return; }
      const trigger = e.target.closest('[data-player]');
      if (trigger) { open(trigger.dataset.player, trigger, trigger.dataset.scope || ''); return; }
      /* plain #player= links (landing avatars, season leader): open here, with a back entry, instead of a bare hash jump */
      const link = e.target.closest('a[href^="#player="]');
      if (link && !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        open(decodeURIComponent(link.getAttribute('href').slice(8)), link);
      }
    });
    /* Match pane inside the profile: open a match from the match log, switch its line-up tabs, close it. */
    const openPaneMatch = (row) => {
      const id = row.dataset.ppMatch;
      const p = squad.find((x) => x.tag === currentTag);
      const entry = p?.recent?.log.find((x) => String(x.match.id) === id);
      const pane = row.closest('.pp-section').querySelector('.pp-match');
      if (!entry || !pane) return;
      row.closest('tbody').querySelectorAll('.pp-log-row').forEach((r) => r.classList.toggle('is-open', r === row));
      const m = entry.match;
      pane.innerHTML = `<div class="pp-match-head"><b><bdi>${esc(m.opponent.name)}</bdi> <bdi dir="ltr">${m.gf}–${m.ga}</bdi></b> <span>${formatDate(m.timestamp)}</span>
        <button class="link-btn" type="button" data-pp-close>סגירה</button></div><div class="box">${window.HB.matchBoxHtml(m)}</div>`;
      pane.hidden = false;
      pane.dataset.match = id;
      pane.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    body.addEventListener('click', (e) => {
      const row = e.target.closest('[data-pp-match]');
      if (row) { openPaneMatch(row); return; }
      const close = e.target.closest('[data-pp-close]');
      if (close) { const pane = close.closest('.pp-match'); pane.hidden = true; pane.closest('.pp-section').querySelectorAll('.pp-log-row').forEach((r) => r.classList.remove('is-open')); return; }
      const tab = e.target.closest('.pp-match [data-group]');
      if (tab) {
        const pane = tab.closest('.pp-match');
        const entry = squad.find((x) => x.tag === currentTag)?.recent?.log.find((x) => String(x.match.id) === pane.dataset.match);
        if (!entry) return;
        pane.querySelectorAll('[data-group]').forEach((b) => b.setAttribute('aria-selected', String(b === tab)));
        pane.querySelector('[data-lineups]').innerHTML = window.HB.lineupsHtml(entry.match, tab.dataset.group);
      }
    });
    body.addEventListener('keydown', (e) => { const row = e.target.closest?.('[data-pp-match]'); if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPaneMatch(row); } });
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (pushed) { pushed = false; if (location.hash.startsWith('#player=')) history.back(); }
      else if (location.hash.startsWith('#player=')) history.replaceState(history.state, '', location.pathname);
      opener?.focus();
    });
  }

  window.HB = Object.assign(window.HB, { setupPlayerPanel });
})();
