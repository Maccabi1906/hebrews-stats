/*
 * "המקום שלי" (#me): each player's own page (owner, 2026-12-14). Classic script, after js/ix-home-data.js.
 *
 * On the first visit a window asks who you are (the squad, with avatars, or "not in the squad"). The choice is kept
 * in this browser only (localStorage, no passwords: the site is static), and from then on every entry opens here.
 * "החלפת שחקן" opens the window again. Everything shown comes from the saved data: our rating (league and playoff),
 * the player's matches, the coach's latest profile and game plan, the period goals and their check, standouts won,
 * personal bests and the player against the team average. Nothing is invented; with no data a section says so.
 */
(function () {
  'use strict';

  const KEY = 'hb-me';
  const VIEW = 'me';
  const ROOT_ID = 'ixme-root';
  const HB = () => window.HB;
  const esc = (s) => HB().esc(String(s ?? ''));
  const fmt1 = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1));
  const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
  const RESULT = { W: { short: 'נ', cls: 'w', label: 'ניצחון' }, D: { short: 'ת', cls: 'd', label: 'תיקו' }, L: { short: 'ה', cls: 'l', label: 'הפסד' } };
  const ICON = {
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.8-3.8 3.8-6 7.5-6s6.7 2.2 7.5 6"/>',
    pulse: '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>',
    chat: '<path d="M4 5.5h16v10H10l-4 3.5v-3.5H4z"/><path d="M8 9.5h8M8 12.3h5"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M8 3.5v3M16 3.5v3"/>',
    bars: '<path d="M5 20V10M10 20V4M15 20v-7M20 20v-11"/>',
    star: '<path d="M12 3.8l2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.7-5 2.7 1-5.6-4.1-3.9 5.6-.8z"/>',
    medal: '<circle cx="12" cy="14" r="5"/><path d="M8.5 3.5L12 9l3.5-5.5M12 11.8v4.4"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
    arrow: '<path d="M15 6l-6 6 6 6"/>',
    swap: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
  };
  const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON[k]}</svg>`;
  const avatarUrl = (tag) => { const m = /src="([^"]+)"/.exec(HB().avatarHtml(tag) || ''); return m ? m[1] : null; };

  let root = null;
  let M = null;          /* IXHomeData.compute() */
  let chart = null;
  let radar = null;
  let range = 'all';
  let showAll = false;
  let current = null;

  function chosen() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function choose(tag) { try { localStorage.setItem(KEY, tag); } catch (e) { /* private mode: asked again next time */ } }

  /* The squad to pick from: every member we know a call name or an avatar for, players with saved matches first. */
  function squad() {
    const H = HB();
    const tags = [];
    (M.players || []).forEach((p) => tags.push(p.tag));
    Object.keys(H.CALL_NAMES).forEach((t) => { if (!tags.includes(t)) tags.push(t); });
    const members = ((window.HEBREWS_DATA || {}).members || {}).members || [];
    members.forEach((m) => { if (!tags.includes(m.name)) tags.push(m.name); });
    return tags.map((tag) => ({ tag, name: H.displayName(tag), call: H.CALL_NAMES[tag] || null, avatar: avatarUrl(tag) }));
  }

  /* ---------- the "who are you" window ---------- */
  function picker(first) {
    const list = squad();
    const cur = chosen();
    const dlg = document.createElement('dialog');
    dlg.className = 'ixme-pick';
    dlg.setAttribute('aria-labelledby', 'ixme-pick-h');
    dlg.innerHTML = `<div class="ixme-pick__box">
      <p class="ixme-pick__k" lang="en">HEBREWS / MY ZONE</p>
      <h2 id="ixme-pick-h">מי אתה?</h2>
      <p class="ixme-pick__s">בוחרים פעם אחת, והאתר ייפתח אצלך בכל כניסה ב"המקום שלי". הבחירה נשמרת רק בדפדפן הזה, היא לא סיסמה ולא הופכת את הנתונים לפרטיים, ואפשר להחליף בכל רגע.</p>
      <label class="ixme-pick__search"><span class="sr-only">חיפוש שחקן</span>
        <input type="search" placeholder="חיפוש לפי שם" autocomplete="off" data-me-search></label>
      <div class="ixme-pick__grid">${list.map((p) => `<button type="button" class="ixme-pick__b" data-me-pick="${esc(p.tag)}" aria-pressed="${p.tag === cur}"
        data-me-find="${esc(`${p.name} ${p.call || ''} ${p.tag}`.toLowerCase())}">
        ${p.avatar ? `<img src="${p.avatar}" width="256" height="256" alt="" loading="lazy">` : '<span class="ixme-pick__ph" aria-hidden="true"></span>'}
        <b lang="en">${esc(p.name)}</b>${p.call ? `<small>${esc(p.call)}</small>` : ''}</button>`).join('')}</div>
      <p class="ixme-pick__none" hidden>אין שחקן בשם הזה.</p>
      <button type="button" class="ixme-btn ixme-btn--main ixme-pick__ok" data-me-ok disabled>זה אני</button>
      <button type="button" class="ixme-pick__guest" data-me="guest">אני לא בסגל, רק מסתכל</button>
      ${first ? '' : '<button type="button" class="ixme-pick__x" data-close aria-label="סגירה">×</button>'}
    </div>`;
    document.body.append(dlg);
    let pick = list.some((p) => p.tag === cur) ? cur : null;
    const ok = dlg.querySelector('[data-me-ok]');
    const paintOk = () => {
      ok.disabled = !pick;
      const p = list.find((x) => x.tag === pick);
      ok.textContent = p ? `זה אני: ${p.name}` : 'בוחרים שחקן';
    };
    paintOk();
    const done = (tag) => {
      choose(tag);
      dlg.close();
      render();
      const shell = window.IXShell;
      if (shell) shell.go(tag === 'guest' ? 'home' : VIEW, { push: false });
    };
    dlg.querySelector('[data-me-search]').addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      let n = 0;
      dlg.querySelectorAll('[data-me-find]').forEach((b) => { const hit = !q || b.dataset.meFind.includes(q); b.hidden = !hit; n += hit ? 1 : 0; });
      dlg.querySelector('.ixme-pick__none').hidden = n > 0;
    });
    dlg.addEventListener('cancel', (e) => { if (first) e.preventDefault(); });
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-me-pick]');
      if (b) {
        pick = b.dataset.mePick;
        dlg.querySelectorAll('[data-me-pick]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        paintOk();
        return;
      }
      if (e.target.closest('[data-me-ok]') && pick) { done(pick); return; }
      if (e.target.closest('[data-me="guest"]')) { done('guest'); return; }
      if (e.target.closest('[data-close]') || (!first && e.target === dlg)) dlg.close();
    });
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
  }

  /* The "what's new" notice may be up on the same visit: ask after it closes. */
  function askWhenFree() {
    const busy = () => document.querySelector('.ixw');
    if (!busy()) { picker(true); return; }
    const t = setInterval(() => { if (!busy()) { clearInterval(t); picker(true); } }, 300);
  }

  /* ---------- data for one player ---------- */
  function build(tag) {
    const H = HB();
    const S = window.HEBREWS_SUMMARIES || {};
    const me = (M.players || []).find((p) => p.tag === tag) || null;
    const rank = me ? M.players.indexOf(me) + 1 : null;
    const mine = M.matches.filter((m) => m.competitive)
      .map((m) => ({ m, p: m.players.find((x) => x.tag === tag) }))
      .filter((x) => x.p && x.p.minutes > 0);               /* newest first */
    const ratings = mine.map((x) => x.p.rating).filter((r) => r !== null);
    const last5 = ratings.slice(0, 5); const before = ratings.slice(5);
    const wins = mine.filter((x) => x.m.result === 'W').length;
    const lastOf = (obj) => { if (!obj) return null; const k = Object.keys(obj).sort().pop(); return k ? obj[k] : null; };
    const profile = lastOf(S.profiles);
    const plan = lastOf(S.plans);
    const prof = profile && (profile.players || []).find((p) => p.name === tag);
    const role = plan && (plan.players || []).find((p) => p.name === tag);
    const name = H.displayName(tag);
    const goalCheck = profile && profile.goalCheck && (profile.goalCheck['שחקנים'] || []).filter((g) => g['שם'] === name);
    /* standouts he won: days and finished weeks, from all saved league/playoff matches */
    const all = H.competitive(H.buildMatches(window.HEBREWS_DATA));
    const aw = H.buildAwards(all);
    const daysWon = aw.days.filter((d) => d.winner && d.winner.name === tag);
    const weeksWon = aw.weeks.filter((w) => w.done && w.winner && w.winner.name === tag);
    /* personal bests from his own lines */
    const raw = all.map((m) => ({ m, l: m.ourPlayers.find((x) => x.name === tag && (x.secondsPlayed || 0) > 0) })).filter((x) => x.l);
    const best = (label, get, unit = '') => {
      let top = null;
      raw.forEach((x) => { const v = get(x); if (v > 0 && (!top || v > top.v)) top = { v, m: x.m }; });
      return top ? { label, value: `${Number.isInteger(top.v) ? top.v : top.v.toFixed(1)}${unit}`, m: top.m } : null;
    };
    const bests = [
      best('הדירוג הכי גבוה שלי', (x) => H.toRating(H.performanceIndex(x.l, x.m).score)),
      best('הכי הרבה שערים', (x) => x.l.goals || 0),
      best('הכי הרבה בישולים', (x) => x.l.assists || 0),
      best('הכי הרבה כדורי עומק', (x) => x.l.throughBalls || 0),
      best('הכי הרבה זכיות בכדור', (x) => x.l.possessionWon || 0),
      best('הכי הרבה מסירות מוצלחות', (x) => x.l.passesmade || 0),
    ].filter(Boolean);
    const myRow = H.playerPeriod(all).find((r) => r.name === tag) || null;
    /* season of each match (data/seasons.json via HB.buildMatches) */
    const seasonOf = new Map(all.map((m) => [String(m.id), m.season || 3]));
    mine.forEach((x) => { x.season = seasonOf.get(String(x.m.id)) || 3; });
    const seasons = [...new Set(mine.map((x) => x.season))].sort((a, b) => b - a);
    const minutes = Math.round(raw.reduce((n, x) => n + (x.l.secondsPlayed || 0), 0) / 60);

    /* His main role, and the same-role comparison (owner rule: compare within the position, weighted by games). */
    const roleCount = {};
    raw.forEach((x) => { const r = H.roleOf(x.l); roleCount[r] = (roleCount[r] || 0) + 1; });
    const mainRole = Object.entries(roleCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const perf = mainRole ? rolePerf(all, tag, mainRole) : null;
    const changes = mainRole ? roleChanges(raw.filter((x) => H.roleOf(x.l) === mainRole)) : null;

    /* contribution: the team with him and without him, and his share of the goals in his matches */
    const withMe = new Set(mine.map((x) => String(x.m.id)));
    const without = M.matches.filter((m) => m.competitive && !withMe.has(String(m.id)));
    const winPct = (arr, res) => (arr.length ? Math.round((100 * arr.filter(res).length) / arr.length) : null);
    const teamGoals = mine.reduce((n, x) => n + x.m.gf, 0);
    const involved = raw.reduce((n, x) => n + (x.l.goals || 0) + (x.l.assists || 0), 0);
    const scoredIn = mine.filter((x) => (x.p.goals || 0) > 0);
    const contrib = {
      withPct: winPct(mine, (x) => x.m.result === 'W'), withN: mine.length,
      withoutPct: without.length >= 3 ? winPct(without, (m) => m.result === 'W') : null, withoutN: without.length,
      teamGoals, involved, share: teamGoals ? Math.round((100 * involved) / teamGoals) : null,
      scoredN: scoredIn.length, scoredPct: scoredIn.length >= 3 ? winPct(scoredIn, (x) => x.m.result === 'W') : null,
    };

    return { tag, name, call: H.CALL_NAMES[tag] || null, avatar: avatarUrl(tag), me, rank, mine, ratings, last5, before, wins,
      prof, role, profile, goalCheck, daysWon, weeksWon, bests, myRow, teamCount: (M.players || []).length,
      seasons, minutes, mainRole, perf, changes, contrib, games: raw.length };
  }

  /* ---------- same-role numbers ---------- */
  /* Each axis is per 90 minutes. "lower" = fewer is better. */
  const AXES = [
    { k: 'goals', label: 'שערים', group: 'att' },
    { k: 'shotsOn', label: 'בעיטות למסגרת', short: 'למסגרת', group: 'att' },
    { k: 'beats', label: 'דריבל מוצלח על שחקן', short: 'דריבל על שחקן', group: 'att' },
    { k: 'assists', label: 'בישולים', group: 'play' },
    { k: 'throughBalls', label: 'כדורי עומק', group: 'play' },
    { k: 'passFwdOk', label: 'מסירות קדימה', group: 'play' },
    { k: 'possessionWon', label: 'זכיות בכדור', group: 'def' },
    { k: 'tackin', label: 'תיקולים וחטיפות', short: 'תיקול וחטיפה', group: 'def', get: (l) => (l.tacklesmade || 0) + (l.interceptions || 0) },
    { k: 'possessionLost', label: 'איבודים', group: 'eff', lower: true },
  ];
  const GROUPS = [
    { key: 'att', label: 'התקפה' }, { key: 'play', label: 'יצירה וקידום המשחק' }, { key: 'def', label: 'הגנה' }, { key: 'eff', label: 'שמירה על הכדור' },
  ];
  const val = (a, l) => (a.get ? a.get(l) : (l[a.k] || 0));
  const PRIOR_GAMES = 5; /* the same prior as scripts/position-compare.mjs: a short sample is pulled toward the role */

  function rolePerf(all, tag, role) {
    const H = HB();
    const lines = [];
    all.forEach((m) => m.ourPlayers.forEach((l) => { if ((l.secondsPlayed || 0) > 0 && H.roleOf(l) === role) lines.push(l); }));
    const mins = (arr) => arr.reduce((n, l) => n + (l.secondsPlayed || 0), 0) / 60;
    const roleMin = mins(lines);
    if (!roleMin) return null;
    const mineL = lines.filter((l) => l.name === tag);
    const myMin = mins(mineL);
    const players = [...new Set(lines.map((l) => l.name))];
    const axes = AXES.map((a) => {
      const avg90 = (lines.reduce((n, l) => n + val(a, l), 0) / roleMin) * 90;
      const raw90 = myMin ? (mineL.reduce((n, l) => n + val(a, l), 0) / myMin) * 90 : 0;
      /* pulled toward the role average by 5 games of 90 minutes */
      const w90 = ((raw90 * myMin) / 90 + avg90 * PRIOR_GAMES) / (myMin / 90 + PRIOR_GAMES);
      const idx = avg90 > 0 ? (a.lower ? (w90 > 0 ? avg90 / w90 : 2) : w90 / avg90) * 100 : 100;
      return { ...a, avg90, raw90, w90, idx: Math.max(20, Math.min(200, idx)) };
    });
    /* rating rank in the role, players with at least 3 games there */
    const byP = players.map((n) => {
      const ls = []; all.forEach((m) => m.ourPlayers.forEach((l) => { if (l.name === n && (l.secondsPlayed || 0) > 0 && H.roleOf(l) === role) ls.push({ l, m }); }));
      return { n, g: ls.length, r: avg(ls.map((x) => H.toRating(H.performanceIndex(x.l, x.m).score))) };
    }).filter((x) => x.g >= 3).sort((a, b) => b.r - a.r);
    const at = byP.findIndex((x) => x.n === tag);
    return { role, games: mineL.length, minutes: Math.round(myMin), axes, peers: byP.length, rank: at >= 0 ? at + 1 : null };
  }

  /* What changed: his last 10 games in the role against the 10 before (at least 5 there), per game. */
  function roleChanges(rows) {
    if (rows.length < 10) return { n: rows.length, items: [] };
    const recent = rows.slice(0, 10); const prev = rows.slice(10, 20);
    if (prev.length < 5) return { n: rows.length, items: [] };
    const per = (arr, a) => arr.reduce((n, x) => n + val(a, x.l), 0) / arr.length;
    const items = AXES.map((a) => {
      const now = per(recent, a); const was = per(prev, a);
      const base = Math.max(was, 0.5);
      const rel = (now - was) / base;
      const better = a.lower ? now < was : now > was;
      return { a, now, was, rel, better };
    }).filter((x) => Math.abs(x.rel) >= 0.25 && Math.abs(x.now - x.was) >= 0.3)
      .sort((x, y) => Math.abs(y.rel) - Math.abs(x.rel));
    return { n: rows.length, prevN: prev.length, items };
  }

  /* ---------- sections ---------- */
  const card = (id, ic, title, body, more = '') => `<section class="ixl-card ixme-card ixme-${id}" aria-labelledby="ixme-${id}-h">
    <header class="ixl-card__h"><h3 id="ixme-${id}-h">${icon(ic)} ${title}</h3>${more}</header>${body}</section>`;
  const empty = (t) => `<p class="ixme-empty">${esc(t)}</p>`;

  function hero(D) {
    const pos = D.me ? D.me.pos : (D.myRow ? HB().posLabel(D.myRow.pos) : '');
    return `<section class="ixme-hero" aria-labelledby="ixme-hello">
      <div class="ixme-hero__bg" aria-hidden="true"></div>
      ${D.avatar ? `<img class="ixme-hero__av" src="${D.avatar}" width="256" height="256" alt="">` : '<span class="ixme-hero__av ixme-hero__av--none" aria-hidden="true"></span>'}
      <div class="ixme-hero__t">
        <p class="ixme-hero__k" lang="en">HEBREWS / MY ZONE</p>
        <h2 id="ixme-hello">שלום ${esc(D.call || D.name)}</h2>
        <p class="ixme-hero__s"><bdi lang="en">${esc(D.name)}</bdi> · The Hebrews</p>
        <ul class="ixme-hero__chips">
          ${D.seasons.length ? `<li>עונה ${D.seasons[0]}</li>` : ''}
          ${pos ? `<li>${esc(pos)}</li>` : ''}
          ${D.me ? `<li>הדירוג שלי <b>${fmt1(D.me.rating)}</b></li>` : ''}
          ${D.rank ? `<li>מקום ${D.rank} מתוך ${D.teamCount} בקבוצה</li>` : ''}
        </ul>
        <p class="ixme-hero__a">
          <button type="button" class="ixme-btn ixme-btn--main" data-player="${esc(D.tag)}">${icon('user')} לפרופיל המלא</button>
          <a class="ixme-btn" href="#home" data-ix-go="home">${icon('bars')} לסקירת הקבוצה</a>
          <button type="button" class="ixme-btn" data-me-switch>${icon('swap')} החלפת שחקן</button>
        </p>
      </div>
    </section>`;
  }

  function kpis(D) {
    if (!D.me) return card('kpi', 'pulse', 'המספרים שלי', empty('עוד אין לך משחקי ליגה או פלייאוף שמורים. אחרי המשחק הראשון יופיעו כאן הדירוג, הכושר והמקום שלך בקבוצה.'));
    const form = D.last5.length ? avg(D.last5) : null;
    const prev = D.before.length >= 3 ? avg(D.before) : null;
    const diff = form !== null && prev !== null ? form - prev : null;
    const tile = (v, unit, label, scope, d = '') => `<div class="ixme-kpi"><p class="ixme-kpi__v">${v}<small>${unit}</small></p><p class="ixme-kpi__l">${label}</p>${d}<p class="ixme-kpi__s">${esc(scope)}</p></div>`;
    const dHtml = diff === null ? '' : `<p class="ixme-kpi__d ${Math.abs(diff) < 0.5 ? 'is-flat' : diff > 0 ? 'is-up' : 'is-down'}"><bdi dir="ltr">${diff > 0 ? '+' : diff < 0 ? '−' : ''}${fmt1(Math.abs(diff))}</bdi> מול המשחקים שלפני</p>`;
    const g = D.myRow ? D.myRow.totals : {};
    return card('kpi', 'pulse', 'המספרים שלי', `<div class="ixme-kpis">
      ${tile(fmt1(D.me.rating), '/10', 'הדירוג שלי', `ממוצע בכל ${D.me.games} משחקי הליגה והפלייאוף שלי`)}
      ${tile(fmt1(form), '/10', 'כושר', `ממוצע ב-${D.last5.length} המשחקים האחרונים שלי`, dHtml)}
      ${tile(D.me.games, '', 'משחקים', `${D.minutes.toLocaleString('he-IL')} דקות משחק, ליגה ופלייאוף`)}
      ${tile(g.goals ?? 0, '', 'שערים', `ב-${D.me.games} משחקים`)}
      ${tile(g.assists ?? 0, '', 'בישולים', `ב-${D.me.games} משחקים`)}
      ${tile(D.rank, `/${D.teamCount}`, 'מקום בקבוצה', 'לפי הדירוג שלנו, משוקלל לפי מספר המשחקים')}
    </div>`);
  }

  function trend(D) {
    if (D.ratings.length < 2) return card('trend', 'pulse', 'הדירוג שלי לאורך זמן', empty('צריך לפחות שני משחקים כדי להראות מגמה.'));
    const chips = [['10', '10 אחרונים'], ['20', '20 אחרונים'], ['all', 'הכל']].map(([k, t]) => `<button type="button" class="aw-chip" data-me-range="${k}" aria-pressed="${range === k}">${t}</button>`).join('')
      + (D.seasons.length > 1 ? D.seasons.map((n) => `<button type="button" class="aw-chip" data-me-range="s${n}" aria-pressed="${range === `s${n}`}">עונה ${n}</button>`).join('') : '');
    return card('trend', 'pulse', 'הדירוג שלי לאורך זמן', `<div class="aw-chips ixme-range" role="group" aria-label="איזה משחקים להציג">${chips}</div>
      <div class="ixme-chart" id="ixme-chart" role="img" aria-label="הדירוג שלי לפי משחק"></div>
      <p class="ixme-note">כל נקודה היא משחק ליגה או פלייאוף שלי, מהישן לחדש, בדירוג שלנו. לחיצה על נקודה פותחת את המשחק.</p>`);
  }

  function coach(D) {
    const p = D.prof; const r = D.role;
    if (!p && !r) return card('coach', 'chat', 'מה אבי אומר עליי', empty('עוד אין לך פרופיל מהמאמן. הוא נכתב לכל שחקן עם לפחות 3 משחקים, כל 15 משחקים.'));
    const list = (t, a, cls) => (a && a.length ? `<h4 class="ixme-h4 ${cls}">${t}</h4><ul class="ixme-list">${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
    const src = D.profile ? `<p class="ixme-src">פרופיל המאמן אחרי ${D.profile.matches || ''} משחקים · ${esc(HB().COACH.name)}, נכתב על ידי Claude בדמות המאמן</p>` : '';
    return card('coach', 'chat', 'מה אבי אומר עליי', `
      ${p ? `<p class="ixme-pos"><b>העמדה שלי:</b> ${esc(p.position)}${p.positionWhy ? ` · <span>${esc(p.positionWhy)}</span>` : ''}</p><blockquote class="ixme-quote">${esc(p.profile)}</blockquote>` : ''}
      ${r ? `<div class="ixme-role"><p><b>התפקיד שלי בתוכנית המשחק:</b> ${esc(r.role || '')}${r.position ? ` · ${esc(r.position)}` : ''}</p><p>${esc(r.task || '')}</p></div>` : ''}
      ${p ? list('חוזקות', p.strengths, 'is-good') + list('מה לשפר', p.weaknesses, 'is-bad') : ''}
      ${src}`, '<a class="ixl-more" href="#coach">לדברי המאמן ' + icon('arrow') + '</a>');
  }

  function goals(D) {
    const p = D.prof;
    const now = p && p.goals && p.goals.length ? `<h4 class="ixme-h4">היעדים שלי עד ההערכה הבאה</h4><ul class="ixme-goals">${p.goals.map((g) => `<li><span>${esc(g.measure)}</span><b>מ-<bdi dir="ltr">${esc(g.from)}</bdi> ל-<bdi dir="ltr">${esc(g.target)}</bdi></b></li>`).join('')}</ul>${p.trend ? `<p class="ixme-trendtxt">${esc(p.trend)}</p>` : ''}` : '';
    const chk = D.goalCheck && D.goalCheck.length ? `<h4 class="ixme-h4">היעדים הקודמים</h4><ul class="ixme-goals">${D.goalCheck.map((g) => `<li class="${g['תוצאה'] === 'הושג' ? 'is-ok' : 'is-no'}"><span>${esc(g['מדד'])}</span><b>יעד <bdi dir="ltr">${esc(g['יעד'])}</bdi>, בפועל <bdi dir="ltr">${esc(g['בפועל'])}</bdi> · ${esc(g['תוצאה'])}</b></li>`).join('')}</ul><p class="ixme-note">נבדק על ${esc(D.goalCheck[0]['משחקים מאז'] ?? '')} המשחקים שלי מאז ההערכה הקודמת.</p>` : '';
    if (!now && !chk) return card('goals', 'target', 'היעדים שלי', empty('עוד אין לך יעדים מהמאמן. הם נקבעים בפרופיל, כל 15 משחקים.'));
    return card('goals', 'target', 'היעדים שלי', now + chk);
  }

  function matches(D) {
    const list = showAll ? D.mine : D.mine.slice(0, 10);
    if (!list.length) return card('matches', 'cal', 'המשחקים האחרונים שלי', empty('עוד אין לך משחקי ליגה או פלייאוף שמורים.'));
    return card('matches', 'cal', 'המשחקים האחרונים שלי', `<ul class="ixme-ml">${list.map(({ m, p }) => `<li><a href="#match-${m.id}" data-open-match="${m.id}">
      <span class="ixl-res is-${RESULT[m.result].cls}">${RESULT[m.result].short}</span>
      <span class="ixme-ml__s" dir="ltr">${m.gf} - ${m.ga}</span>
      <span class="ixme-ml__o"><bdi lang="en">${esc(m.opponent)}</bdi><small>${esc(m.short)} · ${esc(p.pos)}${p.goals ? ` · ${p.goals} ש׳` : ''}${p.assists ? ` · ${p.assists} ב׳` : ''}</small></span>
      <span class="ixme-ml__r">${fmt1(p.rating)}</span></a></li>`).join('')}</ul>
      ${D.mine.length > 10 ? `<button type="button" class="ixme-btn ixme-more" data-me-all>${showAll ? 'רק 10 האחרונים' : `כל ${D.mine.length} המשחקים שלי`}</button>` : ''}
      <p class="ixme-note">הדירוג שלנו בכל משחק, ליגה ופלייאוף. לחיצה פותחת את המשחק.</p>`);
  }

  function bests(D) {
    if (!D.bests.length) return card('bests', 'medal', 'השיאים שלי', empty('עוד אין שיאים.'));
    return card('bests', 'medal', 'השיאים שלי', `<ul class="ixme-best">${D.bests.map((b) => `<li><a href="#match-${b.m.id}" data-open-match="${b.m.id}">
      <b>${esc(b.value)}</b><span>${esc(b.label)}</span><small>מול <bdi lang="en">${esc(b.m.opponent.name)}</bdi>, ${esc(HB().formatDate(b.m.timestamp).split(',')[0])}</small></a></li>`).join('')}</ul>
      <p class="ixme-note">במשחק אחד, ליגה ופלייאוף. לחיצה פותחת את המשחק.</p>`, '<a class="ixl-more" href="#personal-records">לכל השיאים ' + icon('arrow') + '</a>');
  }

  function awards(D) {
    const n = D.daysWon.length + D.weeksWon.length;
    const d = (k) => HB().formatDate(Date.parse(`${k}T12:00:00Z`) / 1000).split(',')[0];
    const body = n ? `<p class="ixme-aw"><span><b>${D.daysWon.length}</b> מצטיין יום</span><span><b>${D.weeksWon.length}</b> מצטיין שבוע</span></p>
      <ul class="ixme-list">${[...D.weeksWon.map((w) => `מצטיין השבוע, שבוע ${d(w.key)}`), ...D.daysWon.map((x) => `מצטיין היום, ${d(x.key)}`)].slice(0, 6).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
      : empty('עוד לא נבחרת למצטיין יום או שבוע. מצטיין נבחר מבין מי ששיחק לפחות בחצי ממשחקי היום.');
    return card('awards', 'star', 'התארים שלי', body, '<a class="ixl-more" href="#awards">למצטיינים ' + icon('arrow') + '</a>');
  }

  /* Recent form: the last 10 games as chips, the last 5 and 10 against the 10 before, the best and weakest, steadiness. */
  function form(D) {
    const r = D.mine.filter((x) => x.p.rating !== null);
    if (r.length < 3) return card('form', 'pulse', 'הכושר שלי', empty('צריך לפחות 3 משחקים כדי להראות כושר.'));
    const ten = r.slice(0, 10); const prev = r.slice(10, 20);
    const a5 = avg(ten.slice(0, 5).map((x) => x.p.rating)); const a10 = avg(ten.map((x) => x.p.rating));
    const ap = prev.length >= 5 ? avg(prev.map((x) => x.p.rating)) : null;
    const sd = (arr) => { const m = avg(arr); return Math.sqrt(avg(arr.map((v) => (v - m) ** 2))); };
    const s10 = ten.length >= 5 ? sd(ten.map((x) => x.p.rating)) : null;
    const sp = prev.length >= 5 ? sd(prev.map((x) => x.p.rating)) : null;
    const d = ap !== null ? a10 - ap : null;
    const steady = s10 === null ? '' : s10 < 0.8 ? 'יציב: הדירוג שלי לא קופץ הרבה ממשחק למשחק' : s10 < 1.4 ? 'יציבות בינונית: יש משחקים טובים וחלשים' : 'לא יציב: הפער בין המשחקים הטובים והחלשים גדול';
    const steadyCmp = s10 !== null && sp !== null ? (s10 < sp - 0.2 ? ', ויציב יותר מ-10 המשחקים שלפני' : s10 > sp + 0.2 ? ', ופחות יציב מ-10 המשחקים שלפני' : '') : '';
    const by = ten.slice().sort((x, y) => y.p.rating - x.p.rating);
    const one = (x, t) => `<a class="ixme-bw" href="#match-${x.m.id}" data-open-match="${x.m.id}"><small>${t}</small><b>${fmt1(x.p.rating)}</b><span>${esc(x.m.resultLabel)} ${x.m.gf}–${x.m.ga} מול <bdi lang="en">${esc(x.m.opponent)}</bdi> · ${esc(x.m.short)}</span></a>`;
    return card('form', 'pulse', 'הכושר שלי', `
      <ol class="ixme-strip" aria-label="הדירוג ב-${ten.length} המשחקים האחרונים, מהחדש לישן">${ten.map((x) => `<li><a href="#match-${x.m.id}" data-open-match="${x.m.id}" class="is-${RESULT[x.m.result].cls}" title="${esc(x.m.resultLabel)} מול ${esc(x.m.opponent)}">${fmt1(x.p.rating)}</a></li>`).join('')}</ol>
      <p class="ixme-note">מהחדש (מימין) לישן. הצבע הוא תוצאת המשחק.</p>
      <div class="ixme-avgs">
        <p><b>${fmt1(a5)}</b><span>ממוצע ${Math.min(5, ten.length)} אחרונים</span></p>
        <p><b>${fmt1(a10)}</b><span>ממוצע ${ten.length} אחרונים</span></p>
        <p><b>${ap === null ? '—' : fmt1(ap)}</b><span>${ap === null ? 'אין עוד 10 משחקים קודמים להשוואה' : `ממוצע ${prev.length} המשחקים שלפני`}</span>
          ${d === null ? '' : `<em class="${Math.abs(d) < 0.3 ? 'is-flat' : d > 0 ? 'is-up' : 'is-down'}"><bdi dir="ltr">${d > 0 ? '+' : d < 0 ? '−' : ''}${fmt1(Math.abs(d))}</bdi></em>`}</p>
      </div>
      ${ten.length >= 5 ? `<div class="ixme-bws">${one(by[0], `המשחק הכי טוב מ-${ten.length} האחרונים`)}${one(by[by.length - 1], `המשחק הכי חלש מ-${ten.length} האחרונים`)}</div>` : ''}
      ${steady ? `<p class="ixme-steady">${esc(steady + steadyCmp)}.</p>` : ''}`);
  }

  /* My game by area, against everyone who played the same role (owner rule: fair comparison within the position). */
  function perfCard(D) {
    const P = D.perf;
    const roleName = (r) => HB().posLabel(r);
    if (!P || P.games < 3) return card('perf', 'target', 'המשחק שלי לפי תחומים', empty('צריך לפחות 3 משחקים באותה עמדה כדי להשוות לשחקנים באותה עמדה.'));
    const row = (a) => {
      const even = Math.abs(a.w90 - a.avg90) <= Math.max(0.1, a.avg90 * 0.1);
      const better = a.lower ? a.w90 <= a.avg90 : a.w90 >= a.avg90;
      const top = Math.max(a.w90, a.avg90, 0.01) * 1.2;
      return `<li class="${even ? 'is-even' : better ? 'is-good' : 'is-bad'}"><span class="ixme-vs__l">${a.label}${a.lower ? ' <small>(פחות זה טוב)</small>' : ''}</span>
        <span class="ixme-vs__t" aria-hidden="true"><i style="inline-size:${(a.w90 / top) * 100}%"></i><em style="inset-inline-start:${(a.avg90 / top) * 100}%"></em></span>
        <b>${fmt1(a.w90)}</b><small>ממוצע העמדה ${fmt1(a.avg90)}</small></li>`;
    };
    return card('perf', 'target', `המשחק שלי לפי תחומים, כ${esc(roleName(P.role))}`, `
      <p class="ixme-note ixme-note--top">${P.games} משחקים שלי כ${esc(roleName(P.role))} (${P.minutes.toLocaleString('he-IL')} דקות), מול כל מי ששיחק ${esc(roleName(P.role))} במשחקי הליגה והפלייאוף השמורים.${P.rank ? ` בדירוג שלנו אני במקום ${P.rank} מתוך ${P.peers} ${esc(roleName(P.role))}ים עם 3 משחקים ומעלה בעמדה.` : ''}</p>
      <div class="ixme-perf">
        <div class="ixme-radar" id="ixme-radar" role="img" aria-label="המשחק שלי מול ממוצע העמדה, לפי תחומים"></div>
        <div class="ixme-groups">${GROUPS.map((g) => `<h4 class="ixme-h4">${g.label}</h4><ul class="ixme-vs">${P.axes.filter((a) => a.group === g.key).map(row).join('')}</ul>`).join('')}</div>
      </div>
      <p class="ixme-note">כל מספר הוא ל-90 דקות. שחקן עם מעט משחקים נמשך לממוצע העמדה במשקל של 5 משחקים, כדי שמשחק אחד לא יקבע. בגרף, הקו המקווקו הוא ממוצע העמדה, ומה שמחוץ לו טוב יותר ממנו.</p>`);
  }

  /* What is changing: last 10 in the role against the 10 before, only clear changes, each with its numbers. */
  function changesCard(D) {
    const C = D.changes;
    const title = 'מה משתנה אצלי';
    if (!C || !C.prevN) return card('chg', 'bars', title, empty(`צריך לפחות 15 משחקים באותה עמדה כדי להשוות 10 אחרונים ל-10 שלפניהם${C ? ` (יש לך ${C.n})` : ''}.`));
    if (!C.items.length) return card('chg', 'bars', title, empty(`ב-10 המשחקים האחרונים שלי כ${HB().posLabel(D.mainRole)} אין שינוי ברור מול ${C.prevN} המשחקים שלפני: אותם מספרים בערך בכל התחומים.`));
    const up = C.items.filter((x) => x.better); const down = C.items.filter((x) => !x.better);
    const li = (x) => `<li><b>${x.a.label}</b>: ${fmt1(x.now)} למשחק ב-10 האחרונים, מול ${fmt1(x.was)} ב-${C.prevN} שלפני</li>`;
    return card('chg', 'bars', title, `
      ${up.length ? `<h4 class="ixme-h4 is-good">משתפר</h4><ul class="ixme-list">${up.map(li).join('')}</ul>` : ''}
      ${down.length ? `<h4 class="ixme-h4 is-bad">דורש תשומת לב</h4><ul class="ixme-list">${down.map(li).join('')}</ul>` : ''}
      <p class="ixme-note">רק משחקים כ${HB().posLabel(D.mainRole)}, למשחק. מוצג רק שינוי של רבע ומעלה. במה להתמקד: היעדים והחולשות מהמאמן, למעלה.</p>`);
  }

  /* How I help the team win. */
  function contribCard(D) {
    const C = D.contrib;
    if (!C.withN) return card('team', 'star', 'התרומה שלי לקבוצה', empty('עוד אין לך משחקי ליגה או פלייאוף שמורים.'));
    const row = (b, t, s2) => `<li><b>${b}</b><span>${t}</span>${s2 ? `<small>${s2}</small>` : ''}</li>`;
    return card('team', 'star', 'התרומה שלי לקבוצה', `<ul class="ixme-contrib">
      ${row(`${C.withPct}%`, 'ניצחונות כשאני משחק', `${C.withN} משחקים`)}
      ${C.withoutPct !== null ? row(`${C.withoutPct}%`, 'ניצחונות של הקבוצה בלעדיי', `${C.withoutN} משחקים`) : row('—', 'הקבוצה בלעדיי', `רק ${C.withoutN} משחקים בלעדיי, מעט מדי להשוואה`)}
      ${C.share !== null ? row(`${C.share}%`, 'מהשערים שלנו עם שער או בישול שלי', `${C.involved} מתוך ${C.teamGoals} שערים במשחקים שלי`) : ''}
      ${C.scoredPct !== null ? row(`${C.scoredPct}%`, 'ניצחונות כשאני כובש', `${C.scoredN} משחקים`) : ''}
    </ul><p class="ixme-note">ליגה ופלייאוף. ניצחונות עם ובלי שחקן מושפעים גם ממי עוד שיחק, ולכן זו תמונה, לא הוכחה.</p>`);
  }

  function render() {
    if (!root) return;
    const tag = chosen();
    if (!tag || tag === 'guest') {
      root.innerHTML = `<div class="ixme wrap"><section class="ixl-card ixme-guest"><h2>המקום שלי</h2>
        <p>כאן כל שחקן רואה את הדירוג, המשחקים, היעדים והתארים שלו. בחרו מי אתם כדי לפתוח את האזור האישי.</p>
        <button type="button" class="ixme-btn ixme-btn--main" data-me-switch>${icon('user')} בחירת שחקן</button></section></div>`;
      return;
    }
    const D = build(tag);
    /* The four questions (where I stand, how I develop, strengths and weaknesses, what I give the team), in that order. */
    root.innerHTML = `<div class="ixme wrap">${hero(D)}${kpis(D)}
      <div class="ixme-grid">${form(D)}${trend(D)}</div>
      ${perfCard(D)}
      <div class="ixme-grid">${coach(D)}${changesCard(D)}</div>
      <div class="ixme-grid">${goals(D)}${contribCard(D)}</div>
      <div class="ixme-grid">${matches(D)}${bests(D)}</div>
      ${awards(D)}</div>`;
    chart = null; radar = null;
    current = D;
    requestAnimationFrame(() => { drawChart(D); drawRadar(D); });
  }

  function drawChart(D) {
    const el = document.getElementById('ixme-chart');
    if (!el || !window.echarts || !el.offsetWidth) return;
    let pool = D.mine.filter((x) => x.p.rating !== null);
    if (range === '10' || range === '20') pool = pool.slice(0, Number(range));
    else if (range.startsWith('s')) pool = pool.filter((x) => x.season === Number(range.slice(1)));
    const rows = pool.slice().reverse();
    const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const col = { W: css('--ix-lime'), D: css('--ix-neutral'), L: css('--ix-red') };
    if (chart) chart.dispose();
    chart = window.echarts.init(el, null, { renderer: 'canvas' });
    chart.setOption({
      animationDuration: 500,
      grid: { top: 14, right: 10, bottom: 18, left: 30 },
      xAxis: { type: 'category', data: rows.map((x) => x.m.short), axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: css('--ix-line-2') } } },
      yAxis: { type: 'value', min: (v) => Math.max(1, Math.floor(v.min - 0.5)), max: (v) => Math.min(10, Math.ceil(v.max + 0.5)), splitLine: { lineStyle: { color: css('--ix-grid-line') } }, axisLabel: { color: css('--ix-text-3') } },
      tooltip: {
        trigger: 'item', confine: true, backgroundColor: css('--ix-surface-3'), borderColor: css('--ix-line-3'), textStyle: { color: css('--ix-text'), fontFamily: css('--ix-font') },
        formatter: (p) => { const x = rows[p.dataIndex]; return `<div dir="rtl">${esc(x.m.resultLabel)} ${x.m.gf}–${x.m.ga} מול <bdi>${esc(x.m.opponent)}</bdi><br>${esc(x.m.short)} · ${esc(x.p.pos)}<br>הדירוג שלי: <b>${fmt1(x.p.rating)}</b></div>`; },
      },
      series: [{
        type: 'line', smooth: 0.3, data: rows.map((x) => ({ value: x.p.rating, itemStyle: { color: col[x.m.result], borderColor: css('--ix-surface'), borderWidth: 2 } })),
        symbol: 'circle', symbolSize: rows.length > 30 ? 6 : 9, lineStyle: { color: css('--ix-cyan'), width: 2.2 },
        areaStyle: { color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(34,211,238,0.24)' }, { offset: 1, color: 'rgba(34,211,238,0)' }]) },
        markLine: { silent: true, symbol: 'none', label: { color: css('--ix-text-3'), formatter: (p) => `הממוצע שלי ${p.value.toFixed(1)}`, position: 'insideStartTop' }, lineStyle: { color: css('--ix-line-3'), type: 'dashed' }, data: [{ type: 'average' }] },
      }],
    });
    chart.on('click', (p) => {
      const x = rows[p.dataIndex]; if (!x) return;
      const a = document.createElement('a'); a.href = `#match-${x.m.id}`; a.dataset.openMatch = x.m.id; a.hidden = true;
      root.appendChild(a); a.click(); a.remove();
    });
  }

  function drawRadar(D) {
    const el = document.getElementById('ixme-radar');
    if (!el || !window.echarts || !el.offsetWidth || !D.perf) return;
    const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    if (radar) radar.dispose();
    radar = window.echarts.init(el, null, { renderer: 'canvas' });
    const ax = D.perf.axes;
    const phone = el.offsetWidth < 420;
    radar.setOption({
      animationDuration: 500,
      radar: {
        radius: phone ? '54%' : '66%', center: ['50%', '54%'], startAngle: 90, splitNumber: 4,
        indicator: ax.map((a) => ({ name: a.short || a.label, max: 200, min: 0 })),
        axisName: { color: css('--ix-text-2'), fontFamily: css('--ix-font'), fontSize: phone ? 10 : 12 },
        splitLine: { lineStyle: { color: css('--ix-grid-line') } }, splitArea: { show: false }, axisLine: { lineStyle: { color: css('--ix-line') } },
      },
      series: [{
        type: 'radar', silent: true,
        data: [
          { value: ax.map(() => 100), name: 'ממוצע העמדה', symbol: 'none', lineStyle: { color: css('--ix-text-3'), type: 'dashed', width: 1.4 }, areaStyle: { opacity: 0 } },
          { value: ax.map((a) => Math.round(a.idx)), name: 'אני', symbol: 'circle', symbolSize: 5, itemStyle: { color: css('--ix-lime') }, lineStyle: { color: css('--ix-cyan'), width: 2.2 }, areaStyle: { color: 'rgba(34,211,238,0.22)' } },
        ],
      }],
    });
  }

  function init() {
    root = document.getElementById(ROOT_ID);
    if (!root || !window.IXHomeData || !window.HB) return;
    M = window.IXHomeData.compute();
    if (!M || M.empty) return;
    render();
    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-me-switch]')) { picker(false); return; }
      const r = e.target.closest('[data-me-range]');
      if (r && current) {
        range = r.dataset.meRange;
        root.querySelectorAll('[data-me-range]').forEach((b) => b.setAttribute('aria-pressed', String(b === r)));
        drawChart(current);
        return;
      }
      if (e.target.closest('[data-me-all]') && current) {
        showAll = !showAll;
        const host = root.querySelector('.ixme-matches');
        if (host) host.outerHTML = matches(current);
      }
    });
    document.addEventListener('ix:view', (e) => {
      if (e.detail && e.detail.view === VIEW) requestAnimationFrame(() => {
        if (chart) chart.resize(); else if (current) drawChart(current);
        if (radar) radar.resize(); else if (current) drawRadar(current);
      });
    });
    window.addEventListener('resize', () => { if (chart) chart.resize(); if (radar) radar.resize(); });
    const t = chosen();
    /* a saved player who is no longer in the data (renamed or left): ask again */
    if (!t || (t !== 'guest' && !squad().some((p) => p.tag === t))) askWhenFree();
  }

  window.IXMe = { chosen, picker: () => picker(false) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
