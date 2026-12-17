/* Recent matches: summary strip, goals chart, type tabs, and expandable box scores. */
(function () {
  'use strict';
  const { esc, fmt, pct, per, $, recordHtml, STAT_GROUPS, statValue, RESULT_LABEL, RESULT_SHORT, formatDate, timeAgo, crestUrl, posLabel, ratingClass, MATCH_TYPES } = window.HB;

  function renderSummary(matches) {
    const count = (r) => matches.filter((m) => m.result === r).length;
    const gf = matches.reduce((s, m) => s + m.gf, 0);
    const ga = matches.reduce((s, m) => s + m.ga, 0);
    const shots = matches.reduce((s, m) => s + m.ourTotals.shots, 0);
    const pm = matches.reduce((s, m) => s + m.ourTotals.passesmade, 0);
    const pa = matches.reduce((s, m) => s + m.ourTotals.passattempts, 0);
    const items = [
      [recordHtml(count('W'), count('D'), count('L')), 'מאזן'],
      [per(gf, matches.length, 1), 'שערים למשחק'],
      [per(ga, matches.length, 1), 'ספיגות למשחק'],
      [pct(gf, shots), 'ניצול מצבים', `שערים מתוך בעיטות: ${fmt(gf)} מתוך ${fmt(shots)}`],
      [pct(pm, pa), 'דיוק מסירות'],
    ];
    $('#match-summary').innerHTML = items.map(([v, l, tip]) =>
      `<div class="ms-item"${tip ? ` data-tip="${esc(tip)}" tabindex="0"` : ''}><span class="ms-value">${v}</span><span class="ms-label">${l}</span></div>`).join('');
  }

  /* [label, key, lowerIsBetter?] — values come from team totals via statValue. */
  const COMPARE = [
    ['בעיטות', 'shots'], ['בעיטות למסגרת', 'shotsOn'], ['מסירות מוצלחות', 'passesmade'],
    ['דיוק מסירות %', 'passPct'], ['כדורי עומק', 'throughBalls'], ['דריבלים מוצלחים', 'dribbles'],
    ['תיקולים מוצלחים', 'tacklesmade'], ['הצלחת תיקולים %', 'tacklePct'], ['חטיפות', 'interceptions'],
    ['זכיות בכדור', 'possessionWon'], ['איבודים', 'possessionLost', true], ['עבירות', 'foulsConceded', true],
    ['הצלות', 'saves'],
  ];

  function compareBars(m) {
    return `<div class="compare">${COMPARE.map(([label, key, lowerIsBetter]) => {
      const us = statValue(m.ourTotals, key);
      const them = statValue(m.oppTotals, key);
      const total = us + them || 1;
      const digits = key === 'rating' ? 1 : 0;
      const better = lowerIsBetter ? us < them : us > them;
      return `<div class="cmp-row${better ? ' cmp-better' : ''}">
        <span class="cmp-us">${fmt(us, digits)}</span>
        <span class="cmp-label">${label}</span>
        <span class="cmp-them">${fmt(them, digits)}</span>
        <span class="cmp-track"><i class="cmp-bar-us" style="width:${(us / total) * 100}%"></i><i class="cmp-bar-them" style="width:${(them / total) * 100}%"></i></span>
      </div>`;
    }).join('')}</div>`;
  }

  /* Our rating (1-10) of one of our lines in a league or playoff match; null for friendlies and for the opponent. */
  const ourRatingOf = (p, m) => (m && m.type !== 'friendly' ? window.HB.toRating(window.HB.performanceIndex(p, m).score) : null);
  const ratingCell = (v) => (v == null ? '<span class="muted">–</span>' : `<span class="rating ${ratingClass(v)}">${v.toFixed(1)}</span>`);

  function cell(p, key, isPct) {
    const v = statValue(p, key);
    return isPct ? `${v}%` : fmt(v);
  }

  /* One team's lineup for one stat group; the totals row sums the team (rating = average). */
  function lineupTable(players, totals, caption, groupKey, m) {
    /* "הדירוג שלנו" is ours only: our players get their rating, the totals row their average, the opponent a dash. */
    const ratings = new Map(players.map((p) => [p, m ? ourRatingOf(p, m) : null]));
    const rated = [...ratings.values()].filter((v) => v != null);
    const teamRating = rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null;
    const eaOf = (p) => { const v = Number(p.rating); return Number.isFinite(v) && v > 0 && (p.secondsPlayed || 0) > 0 ? v : null; };
    const eaAll = players.map(eaOf).filter((v) => v != null);
    const eaCell = (v) => (v == null ? '<span class="muted">–</span>' : `<span class="ea-score">${v.toFixed(1)}</span>`);
    const cellOf = (p, key, isPct) => (key === 'ourRating' ? ratingCell(p === totals ? teamRating : ratings.get(p))
      : key === 'eaScore' ? eaCell(p === totals ? (eaAll.length ? eaAll.reduce((x, y) => x + y, 0) / eaAll.length : null) : eaOf(p)) : cell(p, key, isPct));
    if (!players.length) return '';
    const base = STAT_GROUPS.find((g) => g.key === groupKey) || STAT_GROUPS[0];
    /* EA's own match score next to our rating, in the full statistics only (owner, 2026-12-15: the gap between the two is one of
       the players' claims, so both are shown side by side). It is EA's number, it never enters our rating. */
    const group = base.key !== 'general' ? base : { ...base, stats: base.stats.flatMap((st) => (st[0] === 'ourRating' ? [st, ['eaScore', 'ציון EA']] : [st])) };
    const head = group.stats.map(([, label, isPct]) => `<th scope="col">${label}${isPct ? ' %' : ''}</th>`).join('');
    const rows = players.map((p) => `<tr data-name="${esc(p.name)}">
      <th scope="row"><bdi>${esc(window.HB.displayName(p.name))}</bdi>${p.mom ? ' <span class="motm" title="שחקן המשחק">★</span>' : ''}<small>${posLabel(p.pos)}</small></th>
      ${group.stats.map(([key, label, isPct]) => `<td data-label="${esc(label)}">${cellOf(p, key, isPct)}</td>`).join('')}
    </tr>`).join('');
    const foot = `<tr class="lineup-total"><th scope="row">סה״כ קבוצה</th>${group.stats.map(([key, label, isPct]) =>
      (key === 'minutes' ? '<td class="lineup-empty"></td>' : `<td data-label="${esc(label)}">${cellOf(totals, key, isPct)}</td>`)).join('')}</tr>`;
    return `<div class="lineup-team"><h4 class="lineup-title" aria-hidden="true">${caption}</h4><div class="lineup-wrap"><table class="lineup"><caption class="sr-only">${caption}</caption>
      <thead><tr><th scope="col">שחקן</th>${head}</tr></thead>
      <tbody>${rows}</tbody><tfoot>${foot}</tfoot></table></div></div>`;
  }

  function lineups(m, groupKey) {
    return lineupTable(m.ourPlayers, m.ourTotals, 'The Hebrews', groupKey, m) +
      lineupTable(m.oppPlayers, m.oppTotals, esc(m.opponent.name), groupKey, null);
  }

  const groupTabs = (matchId) => `<div class="tabs tabs-sm" role="tablist" aria-label="קטגוריית סטטיסטיקה">${STAT_GROUPS.map((g, i) =>
    `<button role="tab" class="tab" aria-selected="${i === 0}" data-group="${g.key}" data-match="${esc(matchId)}">${g.label}</button>`).join('')}</div>`;

  /* Claude's write-up of one match, when there is one: why the result, the deciding numbers, each player. */
  function matchSummary(m) {
    const id = m.id;
    const s = (window.HEBREWS_SUMMARIES?.matches || {})[id];
    if (!s) return '';
    const list = (cls, title, items) => (items?.length
      ? `<div class="ms-points ${cls}"><h6>${title}</h6><ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '');
    /* Our rating for each player, shown by his name, so the text need not carry it. */
    const ratingOf = (tag) => { const line = m.ourPlayers.find((x) => x.name === tag); return line ? window.HB.toRating(window.HB.performanceIndex(line, m).score) : null; };
    return `<section class="ms" aria-label="סיכום המאמן למשחק">
      ${window.HB.coachByline()}
      <h4 class="ms-head">${esc(s.headline)}</h4>
      <p class="ms-why">${esc(s.why)}</p>
      ${s.pattern ? `<p class="ms-pattern">${esc(s.pattern)}</p>` : ''}
      ${s.keep || s.fix ? `<div class="ms-keepfix">${s.keep ? `<p><b>לשמר:</b> ${esc(s.keep)}</p>` : ''}${s.fix ? `<p><b>לתקן:</b> ${esc(s.fix)}</p>` : ''}</div>` : ''}
      ${s.factors?.length ? `<table class="ms-factors"><thead><tr><th scope="col">מה הכריע</th><th scope="col">אנחנו</th><th scope="col">היריבה</th></tr></thead>
        <tbody>${s.factors.map((f) => `<tr><th scope="row">${esc(f.label)}</th><td><bdi>${esc(f.ours)}</bdi></td><td><bdi>${esc(f.theirs)}</bdi></td></tr>`).join('')}</tbody></table>` : ''}
      ${(s.players || []).length ? `<details class="m-fold"><summary>מה המאמן אמר לכל שחקן</summary><div class="ms-players m-fold__body">${(s.players || []).map((p) => `<article class="ms-player">
        <h5><bdi>${esc(window.HB.displayName(p.name))}</bdi>${ratingOf(p.name) !== null ? ` <span class="ms-rating" data-tip="דירוג הביצוע במשחק, מ-1 עד 10">${ratingOf(p.name).toLocaleString('he-IL', { minimumFractionDigits: 1 })}</span>` : ''}</h5>
        <p>${esc(p.verdict)}</p>
        ${list('ms-plus', 'טוב', p.positives)}
        ${list('ms-minus', 'ביקורת', p.critique)}
        ${p.recommendation ? `<p class="ms-rec"><b>המלצה:</b> ${esc(p.recommendation)}</p>` : ''}
        ${p.spark ? `<p class="ms-spark">${esc(p.spark)}</p>` : ''}
      </article>`).join('')}</div></details>` : ''}
      <p class="ms-note">${window.HB.coachNote(s.model, 'מתוך נתוני המשחק בלבד', s.generatedAt)}</p>
    </section>`;
  }

  function matchItem(m) {
    const typeLabel = MATCH_TYPES.find((t) => t.key === m.type)?.label || '';
    const oppCrest = m.opponent.crest
      ? `<img class="opp-crest" src="${crestUrl(m.opponent.crest)}" width="36" height="36" alt="" loading="lazy">`
      : '';
    return `<li class="match match-${m.result}" id="match-${esc(m.id)}">
      <details>
        <summary>
          <span class="m-res" aria-label="${RESULT_LABEL[m.result]}">${RESULT_SHORT[m.result]}</span>
          <span class="m-score" dir="ltr">${m.gf}<i>–</i>${m.ga}</span>
          <span class="m-opp">${oppCrest}<span><bdi>${esc(m.opponent.name)}</bdi><small>${typeLabel}${m.dnf ? ', הסתיים בעזיבה' : ''}</small></span></span>
          <span class="m-when"><time datetime="${new Date(m.timestamp * 1000).toISOString()}">${formatDate(m.timestamp)}</time><small>${timeAgo(m.timestamp)}</small></span>
          <span class="m-motm">${(window.HEBREWS_SUMMARIES?.matches || {})[m.id] ? '<span class="ms-badge">סיכום</span> ' : ''}${m.motm ? `<span class="motm">★</span> <bdi>${esc(window.HB.displayName(m.motm.name))}</bdi>` : ''}</span>
        </summary>
        <div class="box">${matchBoxHtml(m)}</div>
      </details>
    </li>`;
  }

  /* The archive by gaming day (owner, 2026-12-13): pick one day or see every day, each with its own header. */
  const filter = { type: 'all', day: 'all', season: null }; /* season null = the newest one */
  const DAY_FMT = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const cnt = (k, one, many) => (k === 1 ? `${one} אחד` : `${fmt(k)} ${many}`);
  const dayName = (key) => DAY_FMT.format(new Date(`${key}T12:00:00Z`));
  function dayHead(day, list) {
    const n = (r) => list.filter((m) => m.result === r).length;
    const gf = list.reduce((t, m) => t + m.gf, 0);
    const ga = list.reduce((t, m) => t + m.ga, 0);
    return `<li class="m-dayhead"><b>${esc(dayName(day))}</b>
      <span>${fmt(list.length)} ${list.length === 1 ? 'משחק' : 'משחקים'} · ${cnt(n('W'), 'ניצחון', 'ניצחונות')}, ${fmt(n('D'))} תיקו, ${cnt(n('L'), 'הפסד', 'הפסדים')} · שערים <bdi dir="ltr">${fmt(gf)}–${fmt(ga)}</bdi></span></li>`;
  }
  function renderMatchList(matches, type = filter.type, day = filter.day) {
    filter.type = type; filter.day = day;
    const season = filter.season ?? Math.max(...matches.map((m) => m.season || 3));
    const list = matches.filter((m) => (filter.season === 'all' || (m.season || 3) === season) && (type === 'all' || m.type === type) && (day === 'all' || m.day === day));
    if (!list.length) { $('#match-list').innerHTML = '<li class="empty">אין משחקים כאלה בארכיון.</li>'; return; }
    const days = [...new Set(list.map((m) => m.day))];
    /* Under the day's header, what every player did that day (owner, 2026-12-16: "הצגה פה של הנתונים של השחקנים"),
       only when one day is picked; on "כל הימים" the list stays without it (owner, same day). */
    $('#match-list').innerHTML = days.map((d) => {
      const dl = list.filter((m) => m.day === d);
      const cards = day === 'all' ? '' : dayPlayerCards(dl, d);
      const players = cards ? `<li class="m-dayplayers"><details open><summary>השחקנים ביום הזה: שערים, בישולים, חטיפות ועוד</summary><p class="tp-sub">הדירוג הוא הממוצע שלו במשחקי הליגה והפלייאוף של היום, והמספרים הם סך הכל של היום.</p>${cards}</details></li>` : '';
      return dayHead(d, dl) + players + dl.map(matchItem).join('');
    }).join('');
  }
  /* Seasons: chips only once there is more than one (Season 3 is the first we saved). */
  function renderSeasonChips(matches) {
    const root = $('#match-seasons');
    if (!root) return;
    const seasons = [...new Set(matches.map((m) => m.season || 3))].sort((a, b) => b - a);
    root.hidden = seasons.length < 2;
    if (root.hidden) return;
    const cur = filter.season ?? seasons[0];
    root.innerHTML = seasons.map((n) => `<button type="button" class="aw-chip" data-season="${n}" aria-pressed="${cur === n}">עונה ${n}</button>`).join('')
      + `<button type="button" class="aw-chip" data-season="all" aria-pressed="${cur === 'all'}">כל העונות</button>`;
  }
  function renderDayChips(matches) {
    const root = $('#match-days');
    if (!root) return;
    const newest = Math.max(...matches.map((m) => m.season || 3));
    const pool = filter.season === 'all' ? matches : matches.filter((m) => (m.season || 3) === (filter.season ?? newest));
    const days = [...new Set(pool.map((m) => m.day))];
    const count = (d) => matches.filter((m) => m.day === d && (filter.type === 'all' || m.type === filter.type)).length;
    root.innerHTML = `<button type="button" class="aw-chip" data-day="all" aria-pressed="${filter.day === 'all'}">כל הימים</button>${
      days.map((d) => `<button type="button" class="aw-chip" data-day="${esc(d)}" aria-pressed="${filter.day === d}"${count(d) ? '' : ' disabled'}>${esc(dayName(d))} <span class="count">${fmt(count(d))}</span></button>`).join('')}`;
  }

  function renderMatches(matches) {
    const oldest = matches[matches.length - 1];
    $('#matches-sub').textContent = matches.length
      ? `עונה ${Math.max(...matches.map((m) => m.season || 3))}. ${fmt(matches.length)} משחקים שמורים בארכיון, מאז ${formatDate(oldest.timestamp)}. לחצו על משחק כדי לראות את הסטטיסטיקה המלאה.`
      : 'עדיין אין משחקים שמורים.';
    renderSummary(matches);
    /* Few enough columns that names and crests stay readable with no sideways scroll: 6 on a phone, 8 on a wide screen. */
    const phone = window.matchMedia('(max-width: 700px)');
    const drawGoals = () => {
      const shown = matches.slice(0, phone.matches ? 6 : 8);
      const gf = shown.reduce((s, x) => s + x.gf, 0);
      const ga = shown.reduce((s, x) => s + x.ga, 0);
      $('#goals-total').innerHTML = `ב-${fmt(shown.length)} המשחקים האחרונים: כבשנו <b>${fmt(gf)}</b>, ספגנו <b>${fmt(ga)}</b>, הפרש <b><bdi>${gf - ga > 0 ? '+' : ''}${fmt(gf - ga)}</bdi></b>`;
      $('#goals-chart').innerHTML = window.HB.goalsChart(shown, phone.matches);
    };
    drawGoals();
    phone.addEventListener('change', drawGoals);

    const tabs = [{ key: 'all', label: 'הכול' }, ...MATCH_TYPES];
    const tabRoot = $('#match-tabs');
    tabRoot.innerHTML = tabs.map((t, i) => {
      const n = t.key === 'all' ? matches.length : matches.filter((m) => m.type === t.key).length;
      return `<button role="tab" class="tab" aria-selected="${i === 0}" data-type="${t.key}">${t.label} <span class="count">${n}</span></button>`;
    }).join('');
    tabRoot.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-type]');
      if (!btn) return;
      tabRoot.querySelectorAll('[role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      setView('all');
      renderMatchList(matches, btn.dataset.type);
      renderDayChips(matches);
    });
    $('#match-days').addEventListener('click', (e) => {
      const b = e.target.closest('[data-day]');
      if (!b || b.disabled) return;
      setView('all');
      renderMatchList(matches, filter.type, b.dataset.day);
      renderDayChips(matches);
    });
    $('#match-seasons').addEventListener('click', (e) => {
      const b = e.target.closest('[data-season]');
      if (!b) return;
      filter.season = b.dataset.season === 'all' ? 'all' : Number(b.dataset.season);
      setView('all');
      renderMatchList(matches, filter.type, 'all');
      renderSeasonChips(matches);
      renderDayChips(matches);
    });
    renderMatchList(matches, 'all', 'all');
    renderSeasonChips(matches);
    renderDayChips(matches);

    $('#match-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-group]');
      if (!btn) return;
      const m = matches.find((x) => String(x.id) === btn.dataset.match);
      const box = btn.closest('.box');
      if (!m || !box) return;
      box.querySelectorAll('[data-group]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      box.querySelector('[data-lineups]').innerHTML = lineups(m, btn.dataset.group);
    });
  }

  /* Opens one match's box score from anywhere on the page (hero cards, chart columns, #match-<id> links). */
  /* "Today's matches" (the default) or "the whole season", in the one matches section. */
  function setView(view) {
    const all = view === 'all';
    $('#matches-all').hidden = !all;
    $('#matches-today').hidden = all;
    $('#matches-view').querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === view)));
  }

  function openMatch(id, matches) {
    setView('all');
    if (!$(`#match-${CSS.escape(id)}`)) {
      $('#match-tabs').querySelectorAll('[role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.type === 'all')));
      filter.season = 'all';
      renderMatchList(matches, 'all', 'all');
      renderSeasonChips(matches);
      renderDayChips(matches);
    }
    const item = $(`#match-${CSS.escape(id)}`);
    if (!item) return;
    item.querySelector('details').open = true;
    /* Jump after layout settles: the opened box and lazy crests change heights above and below. */
    requestAnimationFrame(() => {
      item.scrollIntoView({ block: 'start' });
      item.querySelector('summary').focus({ preventScroll: true });
    });
    history.replaceState(history.state, '', `#match-${id}`); /* keep the shell's back data (js/ix-shell.js) */
  }

  /*
   * Today's matches, at the top of the page: the newest playing day (a session that runs past midnight is one day, see model.js),
   * newest first, each opening its full box score below. With the day's record, goals and standout.
   */
  function renderToday(matches) {
    const root = $('#today-body');
    if (!root) return;
    if (!matches.length) { root.innerHTML = '<p class="empty">עדיין אין משחקים שמורים.</p>'; return; }
    const day = matches[0].day;
    const list = matches.filter((m) => m.day === day);
    const todayIL = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
    const label = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
    const count = (r) => list.filter((m) => m.result === r).length;
    const gf = list.reduce((n, m) => n + m.gf, 0), ga = list.reduce((n, m) => n + m.ga, 0);
    $('#today-sub').textContent = `${day === todayIL ? 'היום' : 'יום המשחקים האחרון'}, ${label}: ${fmt(list.length)} משחקים, ${fmt(count('W'))} ניצחונות, ${fmt(count('D'))} תיקו ו-${fmt(count('L'))} הפסדים. כבשנו ${fmt(gf)} וספגנו ${fmt(ga)}.`;
    const award = window.HB.buildAwards(window.HB.competitive(list)).days[0];
    const star = award?.winner ? `<p class="today-star">מצטיין היום: <button class="link-btn" type="button" data-player="${esc(award.winner.name)}" data-scope="day:${esc(award.key)}"><bdi>${esc(window.HB.displayName(award.winner.name))}</bdi></button></p>` : '';
    const time = (ts) => new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }).format(new Date(ts * 1000));
    const rows = list.map((m) => {
      const s = (window.HEBREWS_SUMMARIES?.matches || {})[m.id];
      return `<li><a class="today-row" href="#match-${esc(m.id)}" data-open-match="${esc(m.id)}">
        <span class="pp-res pp-res-${m.result}" aria-label="${RESULT_LABEL[m.result]}">${RESULT_SHORT[m.result]}</span>
        <b class="today-score" dir="ltr">${m.gf}–${m.ga}</b>
        ${m.opponent.crest ? `<img src="${crestUrl(m.opponent.crest)}" width="28" height="28" alt="" loading="lazy">` : '<span class="today-crest"></span>'}
        <span class="today-opp"><bdi>${esc(m.opponent.name)}</bdi><small>${s?.headline ? esc(s.headline) : (MATCH_TYPES.find((t) => t.key === m.type)?.label || '')}</small></span>
        <span class="today-time">${time(m.timestamp)}</span>
      </a></li>`;
    }).join('');
    /* The coach's day summary, once the day is over. */
    const daySum = (window.HEBREWS_SUMMARIES?.days || {})[day];
    const coach = daySum
      ? `<div class="today-coach">${window.HB.coachByline()}<b class="today-coach-head">${esc(daySum.headline)}</b>
          ${daySum.keep || daySum.fix ? `<div class="ms-keepfix">${daySum.keep ? `<p><b>לשמר:</b> ${esc(daySum.keep)}</p>` : ''}${daySum.fix ? `<p><b>לתקן:</b> ${esc(daySum.fix)}</p>` : ''}</div>` : ''}
          <p><a class="link-btn" href="#daily" data-coach-day="${esc(day)}">לסיכום המלא של היום, עם כל שחקן ←</a></p></div>`
      : `<p class="today-note">סיכום היום של המאמן ייכתב כשיום המשחקים ייגמר: שלוש שעות בלי משחק, או אחרי חצות כשעברה חצי שעה בלי משחק.</p>`;
    root.innerHTML = `${star}${coach}<ol class="today-list">${rows}</ol>${todayPlayers(list, award)}`;
  }

  /* One light card per player who played that day (owner, 2026-12-16: "כרטיסייה לא עמוסה לכל שחקן ששיחק עם נתונים מרכזיים"):
     the day's average rating and seven key numbers from the league and playoff matches of the day. A click opens his profile of the day. */
  function todayPlayers(list, award) {
    const cards = dayPlayerCards(list, award?.key);
    return cards ? `<section class="tp" aria-label="השחקנים היום"><h4 class="tp-h">השחקנים היום</h4><p class="tp-sub">הדירוג הוא הממוצע שלו במשחקי הליגה והפלייאוף של היום, והמספרים הם סך הכל של היום.</p>${cards}</section>` : '';
  }
  function dayPlayerCards(list, dayKey) {
    const H = window.HB;
    const comp = H.competitive(list);
    if (!comp.length) return '';
    const f1 = (v) => v.toLocaleString('he-IL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const rows = H.playerPeriod(comp).filter((r) => (r.totals.secondsPlayed || 0) > 0).map((r) => ({ r, rating: H.toRating(r.index) })).sort((a, b) => b.rating - a.rating);
    const cards = rows.map(({ r, rating }) => {
      const t = r.totals;
      const st = [[t.goals || 0, 'שערים'], [t.assists || 0, 'בישולים'], [t.secondAssists || 0, 'בישולים שניים'], [`${t.shotsOn || 0}/${(t.shotsOn || 0) + (t.shotsOff || 0)}`, 'בעיטות למסגרת'], [t.throughBalls || 0, 'כדורי עומק'],
        [`${t.passOk || 0}/${(t.passOk || 0) + (t.passFail || 0)}`, 'מסירות'], [t.tacklesWon || 0, 'תיקולים'], [t.interceptions || 0, 'חטיפות'], [t.possessionLost || 0, 'איבודים']];
      return `<li><button class="tp-card" type="button" data-player="${esc(r.name)}" data-scope="day:${esc(dayKey || H.dayOf(comp[0]))}">
        <span class="tp-top"><span class="tp-name"><bdi lang="en">${esc(H.displayName(r.name))}</bdi><small>${esc(posLabel(r.pos))} · ${fmt(r.games)} משחקים</small></span><b class="tp-r ${ratingClass(rating)}">${f1(rating)}</b></span>
        <span class="tp-st">${st.map(([v, l]) => `<span><b>${v}</b><small>${l}</small></span>`).join('')}</span></button></li>`;
    }).join('');
    return `<ul class="tp-list">${cards}</ul>`;
  }

  function setupMatchLinks(matches) {
    $('#matches-view').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); });
    document.addEventListener('click', (e) => {
      const link = e.target.closest('[data-open-match]');
      if (!link) return;
      e.preventDefault();
      openMatch(link.dataset.openMatch, matches);
    });
    document.addEventListener('keydown', (e) => {
      const link = e.target.closest?.('[data-open-match]');
      if (!link || link.tagName === 'A' || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      openMatch(link.dataset.openMatch, matches);
    });
    const fromHash = location.hash.match(/^#match-(.+)$/);
    if (fromHash) openMatch(decodeURIComponent(fromHash[1]), matches);
  }

  /* One match's full box score, for the player profile: the coach's summary, the team comparison and the line-ups. */
  /* Light by default (owner, 2026-12-14: "the full statistics are optional, so scrolling from match to match is not
     heavy"): the coach's headline and verdict stay open; his word on each player and the full statistics open on a tap. */
  const fold = (label, body) => (body ? `<details class="m-fold"><summary>${label}</summary><div class="m-fold__body">${body}</div></details>` : '');
  /* Our rating of every player in the match, open by default (owner, 2026-12-14: "the detailed rating of each player in a
     match is important, not hidden, with as little load as possible"): one compact row per player, 1 + the parts = the rating. */
  function matchRatings(m) {
    const H = window.HB;
    if (!H.competitive || !m.ourPlayers?.length || m.type === 'friendly') return '';
    const f1 = (v) => v.toLocaleString('he-IL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const rows = m.ourPlayers.filter((l) => (l.secondsPlayed || 0) > 0).map((l) => ({ l, r: H.toRating(H.performanceIndex(l, m).score) }))
      .sort((a, b) => b.r - a.r);
    if (!rows.length) return '';
    /* Under each rating, the main numbers of his match for the position he played (owner, 2026-12-16: the rating parts were
       not clear; "תציג קטגוריות מרכזיות לפי העמדה של נתוני המשחק לאותו שחקן"). Plain counts from the match, nothing computed. */
    const n = (l, k) => l[k] || 0;
    const of = (a, b) => `${a}/${a + b}`;
    const BY_ROLE = {
      forward: (l) => [['שערים', n(l, 'goals')], ['בישולים', n(l, 'assists')], ['בעיטות למסגרת', of(n(l, 'shotsOn'), n(l, 'shotsOff'))], ['דריבלים מוצלחים', n(l, 'beats')], ['איבודים', n(l, 'possessionLost')]],
      midfielder: (l) => [['שערים', n(l, 'goals')], ['בישולים', n(l, 'assists')], ['כדורי עומק', n(l, 'throughBalls')], ['מסירות', of(n(l, 'passOk'), n(l, 'passFail'))], ['חטיפות', n(l, 'interceptions')], ['תיקולים', n(l, 'tacklesWon')], ['איבודים', n(l, 'possessionLost')]],
      defender: (l) => [['תיקולים', n(l, 'tacklesWon')], ['חטיפות', n(l, 'interceptions')], ['זכיות בכדור', n(l, 'possessionWon')], ['מסירות', of(n(l, 'passOk'), n(l, 'passFail'))], ['איבודים ליד השער שלנו', n(l, 'lostDef')]],
      goalkeeper: (l) => [['הצלות', n(l, 'saves')], ['ספיגות', n(l, 'goalsconceded')], ['מסירות', of(n(l, 'passOk'), n(l, 'passFail'))]],
    };
    const stats = (l) => (BY_ROLE[H.roleOf(l)] || BY_ROLE.midfielder)(l);
    return `<section class="m-rate" aria-label="הדירוג שלנו לכל שחקן במשחק"><h5 class="m-rate__h">הדירוג שלנו לכל שחקן</h5>
      <ul class="m-rate__list">${rows.map(({ l, r }) => `<li><div class="m-rate__top"><bdi lang="en">${esc(H.displayName(l.name))}</bdi><small>${esc(posLabel(H.roleOf(l)))}</small><b class="m-rate__r ${ratingClass(r)}">${f1(r)}</b></div>
        <p class="m-rate__stats">${stats(l).map(([label, v]) => `<span><b dir="ltr">${v}</b> ${label}</span>`).join('')}</p></li>`).join('')}</ul>
      <p class="m-rate__note">הנתונים המרכזיים של כל שחקן במשחק, לפי העמדה ששיחק בה.</p></section>`;
  }
  function matchBoxHtml(m) {
    return `${matchSummary(m)}${matchRatings(m)}${fold('הסטטיסטיקה המלאה: השוואת הקבוצות והרכבים', `${compareBars(m)}${groupTabs(m.id)}<div class="lineups" data-lineups="${esc(m.id)}">${lineups(m, 'general')}</div>
      <p class="table-hint">לחצו על שורה כדי לסמן שחקן. הסימון נשמר בכל הטבלאות, ושם השחקן נשאר במקום בזמן גלילה לצד.</p>`)}`;
  }

  window.HB = Object.assign(window.HB, { renderMatches, renderToday, setupMatchLinks, matchBoxHtml, lineupsHtml: lineups });
})();
