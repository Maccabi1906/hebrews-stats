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
    flag: '<path d="M6 21V4h11l-2 4 2 4H6"/>',
    fire: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.2 2-4 .2 1.6 1 2.4 1.8 2.6C10.400 9 11 6 12 3z"/>',
    lock: '<rect x="6" y="11" width="12" height="9" rx="1.5"/><path d="M8.500 11V8a3.5 3.5 0 0 1 7 0v3"/>',
    users: '<circle cx="9" cy="8.500" r="3"/><path d="M3 19c.6-3.200 3-5 6-5s5.400 1.800 6 5"/><circle cx="17" cy="9.500" r="2.300"/><path d="M16.500 14.200c2.400.200 4 1.700 4.500 4.300"/>',
    cup: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8.5 20h7"/>',
  };
  const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON[k]}</svg>`;
  const avatarUrl = (tag) => { const m = /src="([^"]+)"/.exec(HB().avatarHtml(tag) || ''); return m ? m[1] : null; };

  let root = null;
  let M = null;          /* IXHomeData.compute() */
  let chart = null;
  let radar = null;
  let range = 'all';
  let showAll = false;
  const TAB_KEY = 'hb-me-tab';
  const TABS = [['now', 'עכשיו'], ['goals', 'היעדים שלי'], ['progress', 'ההתקדמות שלי'], ['game', 'המשחק שלי'], ['vs', 'השוואה'], ['wins', 'שיאים ותארים']];
  let tab = (() => { try { const t = localStorage.getItem(TAB_KEY); return TABS.some(([k]) => k === t) ? t : 'now'; } catch (e) { return 'now'; } })();
  let current = null;
  let booted = null;
  /* The player picked for the head-to-head comparison and the scope (a position or all games), kept in the browser. */
  const VS_KEY = 'hb-me-vs';
  let vsTag = (() => { try { return localStorage.getItem(VS_KEY); } catch (e) { return null; } })();
  let vsScope = null;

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
  /* The coach's goal measures, read from a player's lines (the same measures as scripts/period-goals.mjs). */
  function readers(H) {
    const p90 = (rows, f) => { const sec = rows.reduce((n, x) => n + (x.l.secondsPlayed || 0), 0); return sec ? (rows.reduce((n, x) => n + f(x.l), 0) / sec) * 5400 : null; };
    const READ = {
      'דירוג ביצוע ממוצע': (rows) => (rows.length ? H.toRating(rows.reduce((n, x) => n + H.performanceIndex(x.l, x.m).score, 0) / rows.length) : null),
      'ניצול מצבים (אחוז השערים מתוך הבעיטות)': (rows) => { const sh = rows.reduce((n, x) => n + (x.l.shots || 0), 0); return sh >= 8 ? (rows.reduce((n, x) => n + (x.l.goals || 0), 0) / sh) * 100 : null; },
      'שערים ל-90 דקות': (rows) => p90(rows, (l) => l.goals || 0),
      'בישולים ובישולים שניים ל-90 דקות': (rows) => p90(rows, (l) => (l.assists || 0) + (l.secondAssists || 0)),
      'כדורי עומק ל-90 דקות': (rows) => p90(rows, (l) => l.throughBalls || 0),
      'תיקולים, חטיפות וזכיות בכדור ל-90 דקות': (rows) => p90(rows, (l) => (l.tacklesWon || 0) + (l.interceptions || 0) + (l.possessionWon || 0)),
      'איבודים ל-90 דקות': (rows) => p90(rows, (l) => l.possessionLost || 0),
      'איבודים בחלק ההגנתי שלנו ל-90 דקות': (rows) => p90(rows, (l) => l.lostDef || 0),
      'מעורבות בשערים ל-90 דקות (שערים, בישולים ובישולים שניים)': (rows) => p90(rows, (l) => (l.goals || 0) + (l.assists || 0) + (l.secondAssists || 0)),
      'דיוק מסירות (אחוז המסירות המוצלחות)': (rows) => { const a = rows.reduce((n, x) => n + (x.l.passattempts || 0), 0); return a >= 30 ? (rows.reduce((n, x) => n + (x.l.passesmade || 0), 0) / a) * 100 : null; },
    };
    return { READ, p90 };
  }
  const ROLE_OF = { 'חלוץ': 'forward', 'קשר': 'midfielder', 'מגן': 'defender', 'שוער': 'goalkeeper' };
  const DOWN = ['איבודים ל-90 דקות', 'איבודים בחלק ההגנתי שלנו ל-90 דקות'];
  const shown = (measure, v) => (v === null ? null : (measure.includes('אחוז') ? Math.round(v) : Math.round(v * 10) / 10));

  /* The team's goal measures (the same as TEAM_MEASURES in scripts/period-goals.mjs). */
  function teamReaders() {
    const lost = (m) => m.ourPlayers.reduce((n, p) => n + (p.lostDef || 0), 0);
    return {
      'אחוז ניצחונות': { up: true, read: (ms) => (ms.length ? (ms.filter((m) => m.result === 'W').length / ms.length) * 100 : null) },
      'שערים שלנו למשחק': { up: true, read: (ms) => (ms.length ? ms.reduce((n, m) => n + m.gf, 0) / ms.length : null) },
      'שערים שספגנו למשחק': { up: false, read: (ms) => (ms.length ? ms.reduce((n, m) => n + m.ga, 0) / ms.length : null) },
      'ניצול מצבים של הקבוצה (אחוז)': { up: true, read: (ms) => { const sh = ms.reduce((n, m) => n + m.ourPlayers.reduce((k, p) => k + (p.shots || 0), 0), 0); return sh ? (ms.reduce((n, m) => n + m.gf, 0) / sh) * 100 : null; } },
      'איבודים בחלק ההגנתי שלנו למשחק': { up: false, read: (ms) => (ms.length ? ms.reduce((n, m) => n + lost(m), 0) / ms.length : null) },
    };
  }

  /* The weekly goals race (owner, 2026-12-15): for every gaming week since the coach set his goals, how many of his own
     goals each player met in that week's matches. A goal for one position is read only on his matches in that position,
     a per-90 goal needs 2 matches in the week, a percentage keeps its own minimum. Everyone is measured against his own
     goals, so the race is fair between a leader and a player who is still building. The champion is named when the week is over. */
  const WEEK_MIN = 2;
  /* A realistic weekly step (owner, 2026-12-15): the coach's goal is for the whole period, so the week's mission is a quarter
     of the way from where the player stood to that goal, and the next week's step is already known: one more quarter. */
  const WEEK_STEP = 0.25;
  function weekStep(g, steps = 1) {
    if (typeof g.from !== 'number' || typeof g.target !== 'number') return g.target;
    const pct = g.measure.includes('אחוז'); const k = pct ? 1 : 10; const r = (v) => Math.round(v * k) / k;
    const dir = g.target >= g.from ? 1 : -1;
    let v = r(g.from + (g.target - g.from) * Math.min(1, WEEK_STEP * steps));
    if (v === r(g.from)) v = r(g.from + (dir * steps) / k);
    return dir > 0 ? Math.min(v, g.target) : Math.max(v, g.target);
  }
  function goalWeeks(H, all, S) {
    const key = Object.keys((S && S.profiles) || {}).sort((a, b) => Number(a) - Number(b)).pop();
    const profile = key ? S.profiles[key] : null;
    const withGoals = ((profile && profile.players) || []).filter((p) => (p.goals || []).length);
    if (!withGoals.length) return [];
    const { READ } = readers(H);
    const weekOf = (m) => H.weekStart(m.day || H.gamingDay(m.timestamp));
    const from = profile.generatedAt ? H.weekStart(H.gamingDay(Math.floor(Date.parse(profile.generatedAt) / 1000))) : '';
    const aw = H.buildAwards(all);
    const done = Object.fromEntries(aw.weeks.map((w) => [w.key, !!w.done]));
    const keys = [...new Set(all.map(weekOf))].filter((k) => k >= from).sort().reverse();
    const TEAM = teamReaders();
    const tGoals = (profile.period && profile.period.teamGoals) || [];
    return keys.map((wk) => {
      const games = all.filter((m) => weekOf(m) === wk);
      const team = tGoals.map((g) => {
        const T = TEAM[g.measure]; const v = T && games.length >= 3 ? T.read(games) : null;
        const now = shown(g.measure, v); const down = T ? !T.up : false; const wt = weekStep(g);
        const met = now === null ? null : (down ? now <= wt : now >= wt);
        const span = Math.abs(wt - g.from) || 1;
        return { ...g, now, down, wt, wtNext: weekStep(g, 2), met, n: games.length, part: now === null ? 0 : met ? 1 : Math.max(0, Math.min(1, (down ? g.from - now : now - g.from) / span)) };
      });
      const rows = withGoals.map((p) => {
        const lines = games.map((m) => ({ m, l: m.ourPlayers.find((x) => x.name === p.name && (x.secondsPlayed || 0) > 0) })).filter((x) => x.l);
        const list = p.goals.map((g) => {
          const mine = ROLE_OF[g.role] ? lines.filter((x) => H.roleOf(x.l) === ROLE_OF[g.role]) : lines;
          const read = READ[g.measure];
          const v = read && mine.length >= WEEK_MIN ? read(mine) : null;
          const now = shown(g.measure, v);
          const down = DOWN.includes(g.measure);
          const wt = weekStep(g);
          const met = now === null ? null : (down ? now <= wt : now >= wt);
          const full = now === null ? null : (down ? now <= g.target : now >= g.target);
          /* how much of the way from where he stood to the week's step he covered (0 to 1) */
          const span = Math.abs(wt - g.from) || 1;
          const part = now === null ? 0 : met ? 1 : Math.max(0, Math.min(1, (down ? g.from - now : now - g.from) / span));
          return { ...g, now, down, n: mine.length, met, full, part, wt, wtNext: weekStep(g, 2) };
        });
        const measured = list.filter((g) => g.met !== null).length;
        return { tag: p.name, name: H.displayName(p.name), games: lines.length, list, total: list.length, measured, met: list.filter((g) => g.met).length,
          way: list.length ? list.reduce((n, g) => n + g.part, 0) / list.length : 0 };
      }).filter((r) => r.games > 0).sort((a, b) => b.met - a.met || b.way - a.way || b.games - a.games);
      /* the champion: most goals met; equal counts are split by how much of the way to the other goals was covered */
      const top = rows[0] && rows[0].met > 0 ? rows.filter((r) => r.met === rows[0].met && Math.abs(r.way - rows[0].way) < 0.005) : [];
      return { key: wk, done: !!done[wk], matches: games.length, rows, top, team };
    });
  }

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
      withoutPct: without.length >= 15 && mine.length >= 15 ? winPct(without, (m) => m.result === 'W') : null, withoutN: without.length,
      teamGoals, involved, share: teamGoals ? Math.round((100 * involved) / teamGoals) : null,
      scoredN: scoredIn.length, scoredPct: scoredIn.length >= 5 ? winPct(scoredIn, (x) => x.m.result === 'W') : null,
    };

    /* ---- the "now" layer: all counted from his own saved lines, newest first ---- */
    const rawN = raw.slice().sort((a, b) => b.m.timestamp - a.m.timestamp);
    const rate = (x) => H.toRating(H.performanceIndex(x.l, x.m).score);
    /* what the coach told him after his last match that has a summary */
    let talk = null;
    for (const x of rawN.slice(0, 5)) {
      const sm = (S.matches || {})[x.m.id];
      const row = sm && (sm.players || []).find((q) => q.name === tag);
      if (row) { talk = { x, row, rating: rate(x) }; break; }
    }
    /* streaks: how many matches in a row, counted back from the newest, and the longest ever */
    const streak = (ok) => {
      let cur = 0; while (cur < rawN.length && ok(rawN[cur])) cur += 1;
      let best = 0; let run = 0;
      rawN.forEach((x) => { run = ok(x) ? run + 1 : 0; best = Math.max(best, run); });
      return { cur, best };
    };
    /* Streaks and round numbers fit the player (owner, 2026-12-14: not the same list for everyone): the ones of his main
       position come first, and among them the streak that is alive and the number he is closest to. */
    const roleN = {}; raw.forEach((x) => { const r = H.roleOf(x.l); roleN[r] = (roleN[r] || 0) + 1; });
    const myRole = Object.keys(roleN).sort((a, b2) => roleN[b2] - roleN[a])[0] || 'midfielder';
    const won = (l) => (l.tacklesWon || 0) + (l.interceptions || 0);
    const S_ALL = {
      goal: ['משחקים ברצף שכבשתי בהם', (x) => (x.l.goals || 0) > 0],
      ga: ['משחקים ברצף עם שער או בישול', (x) => (x.l.goals || 0) + (x.l.assists || 0) > 0],
      assist: ['משחקים ברצף עם בישול או בישול שני', (x) => (x.l.assists || 0) + (x.l.secondAssists || 0) > 0],
      through: ['משחקים ברצף עם 3 כדורי עומק ומעלה', (x) => (x.l.throughBalls || 0) >= 3],
      def: ['משחקים ברצף עם 3 תיקולים וחטיפות ומעלה', (x) => won(x.l) >= 3],
      r7: ['משחקים ברצף בדירוג 7 ומעלה', (x) => rate(x) >= 7],
      unbeaten: ['משחקים ברצף בלי הפסד כשאני משחק', (x) => x.m.result !== 'L'],
    };
    const S_ROLE = { forward: ['goal', 'ga', 'r7', 'unbeaten', 'assist'], midfielder: ['assist', 'through', 'r7', 'ga', 'def', 'unbeaten'], defender: ['def', 'r7', 'unbeaten', 'through', 'ga'], goalkeeper: ['unbeaten', 'r7'] };
    const order = S_ROLE[myRole] || S_ROLE.midfielder;
    const streaks = order.map((k, i) => ({ key: k, label: S_ALL[k][0], i, ...streak(S_ALL[k][1]) }))
      .sort((a, b2) => (b2.cur >= 2) - (a.cur >= 2) || (a.cur >= 2 ? b2.cur / (b2.best || 1) - a.cur / (a.best || 1) : 0) || a.i - b2.i).slice(0, 3);
    /* next round numbers */
    const tot = myRow ? myRow.totals : {};
    const sum = (f) => raw.reduce((n, x) => n + f(x.l), 0);
    const lastL = rawN[0] ? rawN[0].l : null;
    /* the step grows with the number, so a round number stays an event: 10 up to 50, 25 up to 200, then 50 */
    const stone = (key, label, f, by0) => { const v = sum(f); const by = by0 || (v < 50 ? 10 : v < 200 ? 25 : 50); const to = (Math.floor(v / by) + 1) * by; const before = lastL ? v - f(lastL) : v;
      return { key, label, v, to, left: to - v, from: to - by, hit: lastL && Math.floor(before / by) < Math.floor(v / by) ? Math.floor(v / by) * by : null }; };
    const ST = {
      goals: stone('goals', 'שערים', (l) => l.goals || 0), assists: stone('assists', 'בישולים', (l) => l.assists || 0),
      second: stone('second', 'בישולים שניים', (l) => l.secondAssists || 0), through: stone('through', 'כדורי עומק', (l) => l.throughBalls || 0),
      def: stone('def', 'תיקולים וחטיפות', won), beats: stone('beats', 'דריבלים מוצלחים על שחקן', (l) => l.beats || 0),
      onTarget: stone('onTarget', 'בעיטות למסגרת', (l) => l.shotsOn || 0), games: stone('games', 'משחקים', () => 1, 25),
    };
    const ST_ROLE = { forward: ['goals', 'onTarget', 'beats', 'assists'], midfielder: ['assists', 'through', 'second', 'def'], defender: ['def', 'through', 'second'], goalkeeper: ['games'] };
    const near = (a, b2) => (a.left / (a.to - a.from)) - (b2.left / (b2.to - b2.from));
    const mine2 = (ST_ROLE[myRole] || ST_ROLE.midfielder).map((k) => ST[k]).filter((x) => x.v > 0);
    const core = mine2.length ? [mine2[0], ...mine2.slice(1).sort(near).slice(0, 1)] : []; /* the main number of his position always, then the closest */
    const rest = Object.values(ST).filter((x) => !core.includes(x) && x.v > 0).sort(near).slice(0, 3 - core.length);
    const stones = raw.length ? [...core, ...rest] : [];
    const reached = raw.length ? Object.values(ST).filter((x) => x.hit) : [];
    /* the running week: who leads, where I am (same weighted rating the week's standout is chosen by) */
    const wk = aw.weeks[0] && !aw.weeks[0].done ? aw.weeks[0] : null;
    let race = null;
    if (wk && (wk.rows || []).length) {
      const at = wk.rows.findIndex((r) => r.name === tag);
      race = { key: wk.key, matches: wk.matches, rows: wk.rows.map((r) => ({ tag: r.name, name: H.displayName(r.name), rating: H.toRating(r.weighted), games: r.games })), at };
    }
    /* achievements: counted events, each with its rule */
    const count = (ok) => rawN.filter(ok).length;
    const badges = [
      { name: 'שלושער', rule: '3 שערים ומעלה במשחק אחד', n: count((x) => (x.l.goals || 0) >= 3) },
      { name: 'שלישיית בישולים', rule: '3 בישולים ומעלה במשחק אחד', n: count((x) => (x.l.assists || 0) >= 3) },
      { name: 'משחק של 9', rule: 'דירוג 9 ומעלה במשחק', n: count((x) => rate(x) >= 9) },
      { name: 'מפתח לכל דלת', rule: '7 כדורי עומק ומעלה במשחק אחד', n: count((x) => (x.l.throughBalls || 0) >= 7) },
      { name: 'חומה', rule: '6 תיקולים וחטיפות ומעלה במשחק אחד', n: count((x) => (x.l.tacklesWon || 0) + (x.l.interceptions || 0) >= 6) },
      { name: 'הכדור אצלי', rule: 'משחק של 80 דקות ומעלה עם איבוד אחד לכל היותר', n: count((x) => (x.l.secondsPlayed || 0) >= 4800 && (x.l.possessionLost || 0) <= 1) },
      { name: 'מצטיין היום', rule: 'נבחרתי למצטיין של יום משחקים', n: daysWon.length },
      { name: 'מצטיין השבוע', rule: 'נבחרתי למצטיין של שבוע שנגמר', n: weeksWon.length },
      { name: 'רצף של 5', rule: '5 משחקים ברצף עם שער או בישול', n: streaks[0].best >= 5 ? 1 : 0, once: true },
      { name: '25 משחקים', rule: '25 משחקי ליגה ופלייאוף שמורים', n: raw.length >= 25 ? 1 : 0, once: true },
    ];
    /* the coach's targets against the matches played since he set them (the same measures as scripts/period-goals.mjs) */
    const { READ } = readers(H);
    /* A goal set for one position is measured only on my games in that position; a shared goal ("משותף") on all of them. */
    const oldest = all.slice().sort((a, b) => a.timestamp - b.timestamp);
    const sinceIds = new Set(oldest.slice(profile ? profile.matches || 0 : 0).map((m) => String(m.id)));
    const sinceRows = raw.filter((x) => sinceIds.has(String(x.m.id)));
    const targets = ((prof && prof.goals) || []).map((g) => {
      const read = READ[g.measure];
      const rows = ROLE_OF[g.role] ? sinceRows.filter((x) => H.roleOf(x.l) === ROLE_OF[g.role]) : sinceRows;
      const v = read && rows.length ? read(rows) : null;
      const now = v === null ? null : (g.measure.includes('אחוז') ? Math.round(v) : Math.round(v * 10) / 10);
      const down = DOWN.includes(g.measure);
      const span = Math.abs(g.target - g.from) || 1;
      const done = now === null ? null : (down ? now <= g.target : now >= g.target);
      const part = now === null ? 0 : Math.max(0, Math.min(1, (down ? g.from - now : now - g.from) / span));
      /* Reached on 3 games or more: the next step opens at once, the same step again from the goal (owner: be ready for
         the next goal when one is reached). The coach sets new goals at his next evaluation. */
      const stepUp = done && rows.length >= 3 && typeof g.target === 'number' && typeof g.from === 'number' && g.target !== g.from
        ? Math.max(0, Math.round((g.target + (g.target - g.from)) * 10) / 10) : null;
      const next = stepUp === null || (g.measure.includes('אחוז') && stepUp > 100) ? null : (g.measure.includes('אחוז') ? Math.round(stepUp) : stepUp);
      const part2 = next === null ? null : Math.max(0, Math.min(1, (down ? g.target - now : now - g.target) / (Math.abs(next - g.target) || 1)));
      /* the goal after this one is always ready (owner: prepare the next goal in advance) */
      const aft = typeof g.target === 'number' && typeof g.from === 'number' && g.target !== g.from ? Math.max(0, Math.round((g.target + (g.target - g.from)) * 10) / 10) : null;
      const after = aft === null || (g.measure.includes('אחוז') && aft > 100) ? null : (g.measure.includes('אחוז') ? Math.round(aft) : aft);
      return { ...g, now, down, done, part, n: rows.length, next, part2, after };
    });
    /* the team's goals for the period (from the coach's evaluation), read on the matches since, and the team's next round numbers */
    const TEAMR = teamReaders();
    const sinceMs = oldest.slice(profile ? profile.matches || 0 : 0);
    const teamAims = ((profile && profile.period && profile.period.teamGoals) || []).map((g) => {
      const T = TEAMR[g.measure]; const v = T && sinceMs.length ? T.read(sinceMs) : null; const now = shown(g.measure, v); const down = T ? !T.up : false;
      const span = Math.abs(g.target - g.from) || 1; const done = now === null ? null : (down ? now <= g.target : now >= g.target);
      const after = typeof g.target === 'number' && typeof g.from === 'number' ? Math.max(0, Math.round((g.target + (g.target - g.from)) * 10) / 10) : null;
      return { ...g, now, down, done, n: sinceMs.length, part: now === null ? 0 : done ? 1 : Math.max(0, Math.min(1, (down ? g.from - now : now - g.from) / span)), after: g.measure.includes('אחוז') && after > 100 ? null : after };
    });
    const roundNext = (v) => { const step = v < 50 ? 10 : v < 200 ? 25 : 50; return (Math.floor(v / step) + 1) * step; };
    const teamStone = (label, v) => { const to = roundNext(v); const step = v < 50 ? 10 : v < 200 ? 25 : 50; return { label, v, to, left: to - v, part: (v - (to - step)) / step }; };
    const teamStones = [teamStone('ניצחונות של הקבוצה', all.filter((m) => m.result === 'W').length), teamStone('שערים של הקבוצה', all.reduce((n, m) => n + m.gf, 0)), teamStone('משחקים בלי ספיגה', all.filter((m) => m.ga === 0).length)];
    /* the weekly goals race, and my own goals as this week's missions */
    const gWeeks = goalWeeks(H, all, S);
    const gNow = gWeeks[0] && !gWeeks[0].done ? gWeeks[0] : null;
    const gLast = gWeeks.find((w) => w.done) || null;
    const myWeek = gNow ? gNow.rows.find((r) => r.tag === tag) || null : null;
    const gDone = gWeeks.filter((w) => w.done);
    const goalsMetEver = gDone.reduce((n, w) => n + ((w.rows.find((r) => r.tag === tag) || {}).met || 0), 0);
    const perfectWeeks = gDone.filter((w) => { const r = w.rows.find((x) => x.tag === tag); return r && r.total > 0 && r.met === r.total; }).length;
    const champWeeks = gDone.filter((w) => w.top.some((r) => r.tag === tag)).length;
    /* matches clearly above my own level: a point or more over the average of my five matches before (rewards a step up at any level) */
    const chrono = rawN.slice().reverse();
    const aboveMe = chrono.filter((x, i) => i >= 5 && rate(x) >= avg(chrono.slice(i - 5, i).map(rate)) + 1).length;
    /* Achievements in three levels (bronze, silver, gold), by what was counted in my saved matches. Graded, not yes/no:
       there is always a next step, for a leader and for a player who is still building. */
    const tier = (cat, name, rule, n, steps) => { const lv = steps.filter((t) => n >= t).length; const prev = lv ? steps[lv - 1] : 0; const next = lv < steps.length ? steps[lv] : null;
      return { cat, name, rule, n, steps, lv, next, part: next === null ? 1 : Math.max(0, Math.min(1, (n - prev) / (next - prev))) }; };
    const tiers = [
      tier('היעדים של אבי', 'עומד ביעד', 'יעדים של המאמן שעמדתי בהם בשבוע משחקים שנגמר', goalsMetEver, [1, 5, 12]),
      tier('היעדים של אבי', 'שבוע מושלם', 'שבועות שבהם עמדתי בכל היעדים שלי', perfectWeeks, [1, 2, 4]),
      tier('היעדים של אבי', 'אלוף היעדים', 'שבועות שבהם עמדתי בהכי הרבה יעדים בקבוצה', champWeeks, [1, 2, 4]),
      tier('התקפה', 'שלושער', 'משחקים עם 3 שערים ומעלה', count((x) => (x.l.goals || 0) >= 3), [1, 3, 6]),
      tier('התקפה', 'משחק של 9', 'משחקים בדירוג 9 ומעלה', count((x) => rate(x) >= 9), [1, 5, 12]),
      tier('יצירה', 'שלישיית בישולים', 'משחקים עם 3 בישולים ומעלה', count((x) => (x.l.assists || 0) >= 3), [1, 3, 6]),
      tier('יצירה', 'מפתח לכל דלת', 'משחקים עם 7 כדורי עומק ומעלה', count((x) => (x.l.throughBalls || 0) >= 7), [1, 5, 12]),
      tier('הגנה ושמירה על הכדור', 'חומה', 'משחקים עם 6 תיקולים וחטיפות ומעלה', count((x) => (x.l.tacklesWon || 0) + (x.l.interceptions || 0) >= 6), [1, 5, 12]),
      tier('הגנה ושמירה על הכדור', 'הכדור אצלי', 'משחקים של 80 דקות ומעלה עם איבוד אחד לכל היותר', count((x) => (x.l.secondsPlayed || 0) >= 4800 && (x.l.possessionLost || 0) <= 1), [1, 3, 6]),
      tier('התמדה ושיפור', 'מעל עצמי', 'משחקים בדירוג של נקודה ומעלה מעל הממוצע של חמשת המשחקים שלפניהם', aboveMe, [3, 8, 15]),
      tier('התמדה ושיפור', 'רצף', 'הרצף הכי ארוך שלי של משחקים עם שער או בישול', streaks.length ? Math.max(...streaks.map((x) => x.best || 0)) : 0, [3, 5, 8]),
      tier('התמדה ושיפור', 'ותיק', 'משחקי ליגה ופלייאוף שמורים', raw.length, [10, 25, 50]),
      tier('תארים', 'מצטיין היום', 'ימי משחקים שבהם נבחרתי למצטיין', daysWon.length, [1, 3, 6]),
      tier('תארים', 'מצטיין השבוע', 'שבועות שנגמרו שבהם נבחרתי למצטיין', weeksWon.length, [1, 2, 4]),
    ];

    return { talk, streaks, stones, reached, myRole, race, badges, tiers, gNow, gLast, myWeek, teamAims, teamStones, dayFix: (() => { const k = Object.keys(S.days || {}).sort().pop(); const d = k && S.days[k]; return d && d.fix ? { key: k, text: d.fix } : null; })(), targets, rawN, tot,
      tag, name, call: H.CALL_NAMES[tag] || null, avatar: avatarUrl(tag), me, rank, mine, ratings, last5, before, wins,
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
  const card = (id, ic, title, body, more = '') => `<section class="ixl-card ixme-card ixme-s-${id}" aria-labelledby="ixme-${id}-h">
    <header class="ixl-card__h"><h3 id="ixme-${id}-h">${icon(ic)} ${title}</h3>${more}</header>${body}</section>`;
  const empty = (t) => `<p class="ixme-empty">${esc(t)}</p>`;

  /* One plain line that says where he stands right now, picked from his own numbers (first rule that holds). */
  function pulse(D) {
    const f = D.last5.length >= 3 ? avg(D.last5) : null;
    const prev = D.before.length >= 3 ? avg(D.before) : null;
    const last = D.rawN[0] ? HB().toRating(HB().performanceIndex(D.rawN[0].l, D.rawN[0].m).score) : null;
    const ga = D.streaks[0].cur;
    if (last !== null && last >= 9) return { cls: 'up', text: `משחק ענק: ${fmt1(last)} בדירוג במשחק האחרון שלך.` };
    if (ga >= 3) return { cls: 'up', text: `${ga} משחקים ברצף עם שער או בישול. תמשיך ככה.` };
    if (f !== null && prev !== null && f - prev >= 0.5) return { cls: 'up', text: `אתה בעלייה: ${fmt1(f)} בחמשת המשחקים האחרונים, מול ${fmt1(prev)} לפני כן.` };
    if (D.rank === 1 && D.teamCount > 1) return { cls: 'up', text: 'אתה מוביל את הקבוצה בדירוג שלנו.' };
    const mean = D.me ? D.me.rating : null;
    const low = mean === null ? 0 : D.last5.filter((v) => v < mean).length;
    if (f !== null && prev !== null && prev - f >= 0.5 && D.last5.length >= 5 && low >= 3) return { cls: 'flat', text: `${low} מחמשת המשחקים האחרונים שלך מתחת לממוצע שלך (${fmt1(mean)}). אתה יודע לשחק ברמה הזאת, המשחק הבא הוא ההזדמנות.` };
    if (f !== null && mean !== null) return { cls: 'flat', text: `${fmt1(f)} בממוצע ב-${D.last5.length} המשחקים האחרונים שלך. הממוצע שלך בכל המשחקים: ${fmt1(mean)}.` };
    return null;
  }

  /* The ring around the rating: nine segments from 1 to 10 (our scale), filled up to the rating. Drawing only. */
  function gauge(r) {
    const d = 'M23.23 96.77A52 52 0 1 1 96.77 96.77';
    const v = r === null || r === undefined ? 0 : Math.max(0, Math.min(90, (r - 1) * 10));
    return `<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <defs><linearGradient id="ixme-gg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="var(--ix-cyan)"/><stop offset="1" stop-color="var(--ix-lime)"/></linearGradient>
        <mask id="ixme-gseg" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120"><path d="${d}" fill="none" stroke="#fff" stroke-width="9" pathLength="90" stroke-dasharray="9.2 0.8"/></mask></defs>
      <circle class="ixme-gauge__k" cx="60" cy="60" r="43.5" pathLength="120" stroke-dasharray="0.4 2.6"/>
      <path class="ixme-gauge__t" d="${d}" pathLength="90" stroke-dasharray="9.2 0.8"/>
      <g mask="url(#ixme-gseg)"><path class="ixme-gauge__v" d="${d}" pathLength="90" style="stroke-dasharray:${v.toFixed(1)} 90"/></g>
      <text x="17" y="111" text-anchor="middle">1</text><text x="103" y="111" text-anchor="middle">10</text></svg>`;
  }

  /* The player card: the rating big, who he is, and six counted numbers. */
  function hero(D) {
    const pos = D.mainRole ? HB().posLabel(D.mainRole) : (D.me ? D.me.pos : '');
    const t = D.tot || {};
    const passPct = t.passattempts ? Math.round((100 * (t.passesmade || 0)) / t.passattempts) : null;
    const cell = (v, l) => `<li><b>${v}</b><span>${l}</span></li>`;
    const pl = pulse(D);
    const stats = D.games ? `<ul class="ixme-card__stats" aria-label="המספרים שלי בכל משחקי הליגה והפלייאוף השמורים">
        ${cell(D.games, 'משחקים')}${cell(t.goals ?? 0, 'שערים')}${cell(t.assists ?? 0, 'בישולים')}
        ${cell(t.throughBalls ?? 0, 'כדורי עומק')}${cell((t.tacklesmade ?? 0) + (t.interceptions ?? 0), 'תיקולים וחטיפות')}${cell(passPct === null ? '—' : `${passPct}%`, 'דיוק מסירות')}
      </ul>` : '';
    return `<section class="ixme-hero" aria-labelledby="ixme-hello">
      <div class="ixme-hero__bg" aria-hidden="true"></div>
      <div class="ixme-pc">
        <div class="ixme-pc__top">
          <div class="ixme-gauge">${gauge(D.me ? D.me.rating : null)}
            <p class="ixme-pc__r">${D.me ? `<b>${fmt1(D.me.rating)}</b><span>הדירוג שלי</span>` : '<b>—</b><span>עוד אין דירוג</span>'}${pos ? `<em>${esc(pos)}</em>` : ''}</p></div>
          <span class="ixme-pc__frame">${D.avatar ? `<img class="ixme-pc__av" src="${D.avatar}" width="256" height="256" alt="">` : '<span class="ixme-pc__av ixme-pc__av--none" aria-hidden="true"></span>'}<i class="ixme-pc__sheen" aria-hidden="true"></i></span>
        </div>
        <p class="ixme-hero__k" lang="en">HEBREWS / MY ZONE</p>
        <h2 id="ixme-hello">${esc(D.call || D.name)}</h2>
        <p class="ixme-hero__s"><bdi lang="en">${esc(D.name)}</bdi> · The Hebrews${D.seasons.length ? ` · עונה ${D.seasons[0]}` : ''}${D.rank ? ` · מקום ${D.rank} מתוך ${D.teamCount} בקבוצה` : ''}</p>
        ${stats}
        ${D.games ? `<p class="ixme-pc__n">בכל ${D.games} משחקי הליגה והפלייאוף השמורים שלי, ${D.minutes.toLocaleString('he-IL')} דקות.</p>` : ''}
      </div>
      ${pl ? `<p class="ixme-pulse is-${pl.cls}">${icon(pl.cls === 'down' ? 'flag' : 'fire')}<span>${esc(pl.text)}</span></p>` : ''}
      <p class="ixme-hero__a">
        <button type="button" class="ixme-btn ixme-btn--main" data-player="${esc(D.tag)}">${icon('user')} הפרופיל המלא</button>
        <a class="ixme-btn" href="#home" data-ix-go="home">${icon('bars')} הקבוצה</a>
        <button type="button" class="ixme-btn" data-me-switch>${icon('swap')} החלפת שחקן</button>
      </p>
    </section>`;
  }

  /* ---------- "עכשיו": the last match, the coach's task, the race, streaks, the next round numbers ---------- */
  function lastCard(D) {
    const x = D.rawN[0];
    if (!x) return card('last', 'cal', 'המשחק האחרון שלי', empty('עוד אין לך משחקי ליגה או פלייאוף שמורים. אחרי המשחק הראשון הכל יופיע כאן.'));
    const H = HB();
    const r = H.toRating(H.performanceIndex(x.l, x.m).score);
    const mean = D.me ? D.me.rating : null;
    const d = mean !== null ? r - mean : null;
    const res = RESULT[x.m.result];
    const facts = [[x.l.goals, 'שערים'], [x.l.assists, 'בישולים'], [x.l.throughBalls, 'כדורי עומק'], [(x.l.tacklesWon || 0) + (x.l.interceptions || 0), 'תיקולים וחטיפות']].filter(([v]) => v > 0).slice(0, 3);
    const T = D.talk && String(D.talk.x.m.id) === String(x.m.id) ? D.talk.row : null;
    /* A text written before the rating method changed can name the old rating: say so, next to the rating of today. */
    const old = T && /דירוג/.test(T.verdict || '') && ((T.verdict || '').match(/\d+\.\d/g) || []).some((n) => Math.abs(Number(n) - r) >= 0.05) && !((T.verdict || '').match(/\d+\.\d/g) || []).some((n) => Math.abs(Number(n) - r) < 0.05);
    return card('last', 'cal', 'המשחק האחרון שלי', `
      <a class="ixme-lm" href="#match-${x.m.id}" data-open-match="${x.m.id}">
        <span class="ixme-lm__r"><b>${fmt1(r)}</b><small>הדירוג שלי</small></span>
        <span class="ixme-lm__m"><span class="ixl-res is-${res.cls}">${res.short}</span> <b dir="ltr">${x.m.gf} - ${x.m.ga}</b> מול <bdi lang="en">${esc(x.m.opponent.name)}</bdi>
          <small>${esc(H.formatDate(x.m.timestamp))} · ${esc(H.posLabel(H.roleOf(x.l)))}${d === null ? '' : Math.abs(d) < 0.05 ? ' · <i class="is-flat">בדיוק הממוצע שלי</i>' : ` · <i class="${Math.abs(d) < 0.3 ? 'is-flat' : d > 0 ? 'is-up' : 'is-down'}"><bdi dir="ltr">${d > 0 ? '+' : '−'}${fmt1(Math.abs(d))}</bdi> מול הממוצע שלי</i>`}</small></span>
      </a>
      ${facts.length ? `<ul class="ixme-facts">${facts.map(([v, l]) => `<li><b>${v}</b> ${l}</li>`).join('')}</ul>` : ''}
      ${T ? `<blockquote class="ixme-quote">${esc(T.verdict || '')}</blockquote>
        ${T.recommendation ? `<div class="ixme-task"><h4>${icon('target')} המשימה שלי למשחק הבא</h4><p>${esc(T.recommendation)}</p></div>` : ''}
        <p class="ixme-src">${esc(H.COACH.name)} אחרי המשחק · נכתב על ידי Claude בדמות המאמן${old ? ` · הטקסט נכתב לפני שעודכנה שיטת הדירוג. הדירוג שלי במשחק הזה היום: ${fmt1(r)}` : ''}</p>` : '<p class="ixme-note">המאמן עוד לא כתב על המשחק הזה. הסיכום מגיע זמן קצר אחרי שהמשחק נכנס.</p>'}`);
  }

  function raceCard(D) {
    const R = D.race;
    const d = (k) => HB().formatDate(Date.parse(`${k}T12:00:00Z`) / 1000).split(',')[0];
    if (!R) return card('race', 'cup', 'המרוץ למצטיין השבוע', empty('השבוע עוד לא שוחקו משחקי ליגה או פלייאוף. המרוץ נפתח עם המשחק הראשון של השבוע, ביום ראשון.'));
    const lead = R.rows[0];
    const me = R.at >= 0 ? R.rows[R.at] : null;
    const line = !me ? 'עוד לא שיחקת השבוע. כל משחק מכניס אותך למרוץ.'
      : R.at === 0 ? (R.rows[1] ? `אתה מוביל את השבוע, ${fmt1(me.rating - R.rows[1].rating)} לפני ${R.rows[1].name}.` : 'אתה מוביל את השבוע.')
      : `אתה במקום ${R.at + 1}, ${fmt1(lead.rating - me.rating)} מאחורי ${lead.name}.`;
    return card('race', 'cup', 'המרוץ למצטיין השבוע', `<p class="ixme-lead">${esc(line)}</p>
      <ol class="ixme-race">${R.rows.map((r, i) => `<li class="${r.tag === D.tag ? 'is-me' : ''}" style="--p:${Math.round(Math.max(0, Math.min(10, r.rating)) * 10)}%"><span>${i + 1}</span><bdi lang="en">${esc(r.name)}</bdi><small>${r.games} משחקים</small><b>${fmt1(r.rating)}</b></li>`).join('')}</ol>
      <p class="ixme-note">השבוע שהתחיל ב-${esc(d(R.key))}, ${R.matches} משחקים עד עכשיו. הדירוג משוקלל לפי מספר המשחקים, כמו בבחירת המצטיין. המצטיין נבחר ביום ראשון ב-02:00.</p>`, '<a class="ixl-more" href="#awards">למצטיינים ' + icon('arrow') + '</a>');
  }

  function streakCard(D) {
    if (!D.games) return '';
    const live = D.streaks.filter((x) => x.cur >= 2);
    const rows = (live.length ? live : D.streaks).map((x) => `<li class="${x.cur >= 2 ? 'is-on' : ''}"><b>${x.cur}</b><span>${x.label}</span><small>${x.cur && x.cur >= x.best ? 'זה השיא שלך' : `השיא שלך: ${x.best}`}</small></li>`).join('');
    const stones = D.stones.map((x) => `<li><span>${x.left === 1 ? `עוד אחד ל-${x.to} ${x.label}` : `עוד ${x.left} ל-${x.to} ${x.label}`}</span>
      <i class="ixme-bar" aria-hidden="true"><i style="inline-size:${Math.round(((x.v - x.from) / (x.to - x.from)) * 100)}%"></i></i><small>יש לך ${x.v}</small></li>`).join('');
    return card('streak', 'fire', 'הרצפים שלי', `<ul class="ixme-streaks">${rows}</ul>
      ${live.length ? '' : '<p class="ixme-note">אין רצף פעיל כרגע. רצף מתחיל משני משחקים.</p>'}
      ${D.reached.length ? `<p class="ixme-hit">${icon('medal')} הושג במשחק האחרון: ${D.reached.map((x) => `${x.hit} ${x.label}`).join(', ')}. היעד הבא כבר נפתח.</p>` : ''}
      ${stones ? `<h4 class="ixme-h4">היעד העגול הבא שלי כ${esc(HB().posLabel(D.myRole))}</h4><ul class="ixme-stones">${stones}</ul>` : ''}
      <p class="ixme-note">נספר מהמשחק האחרון שלי אחורה, במשחקי הליגה והפלייאוף השמורים.</p>`);
  }

  function badgeCard(D) {
    if (!D.games) return '';
    if (D.tiers) {
      const LV = ['', 'ארד', 'כסף', 'זהב'];
      const got = D.tiers.reduce((n, t) => n + t.lv, 0); const max = D.tiers.length * 3;
      const cats = [...new Set(D.tiers.map((t) => t.cat))];
      const one = (t) => `<li class="ixme-tier lv-${t.lv}"><i class="ixme-medal" aria-hidden="true"><i class="ixme-hex">${t.lv ? `<b>${t.n}</b>` : icon('lock')}</i></i>
        <span>${esc(t.name)}</span><em>${t.lv ? `דרגת ${LV[t.lv]}` : 'עוד לא נפתח'}</em><small>${esc(t.rule)}</small>
        <i class="ixme-bar" aria-hidden="true"><i style="inline-size:${Math.round(t.part * 100)}%"></i></i>
        <small class="ixme-tier__next">${t.next === null ? 'הדרגה הכי גבוהה' : `${t.n} מתוך ${t.next} לדרגת ${LV[t.lv + 1]}`}</small></li>`;
      return card('badges', 'medal', 'ההישגים שלי', `<p class="ixme-lead">${got} מתוך ${max} דרגות נפתחו. לכל הישג שלוש דרגות: ארד, כסף וזהב.</p>
        ${cats.map((c) => `<h4 class="ixme-h4">${esc(c)}</h4><ul class="ixme-badges ixme-tiers">${D.tiers.filter((t) => t.cat === c).map(one).join('')}</ul>`).join('')}
        <p class="ixme-note">כל הישג נספר מהמשחקים השמורים שלי, ליגה ופלייאוף. המספר במדליה הוא כמה פעמים עשיתי את זה, והפס מראה כמה חסר לדרגה הבאה.</p>`);
    }
    const got = D.badges.filter((b) => b.n > 0).length;
    return card('badges', 'medal', 'ההישגים שלי', `<p class="ixme-lead">${got} מתוך ${D.badges.length} הישגים נפתחו.</p>
      <ul class="ixme-badges">${D.badges.map((b) => `<li class="${b.n > 0 ? 'is-on' : 'is-off'}"><i class="ixme-medal" aria-hidden="${b.n > 0 ? 'false' : 'true'}"><i class="ixme-hex">${b.n > 0 ? `<b>${b.once ? '✓' : `×${b.n}`}</b>` : icon('lock')}</i></i><span>${b.name}</span>${b.n > 0 ? '' : '<em>נעול</em>'}<small>${b.rule}</small></li>`).join('')}</ul>
      <p class="ixme-note">כל הישג נספר מהמשחקים השמורים שלי, ליגה ופלייאוף. המספר הוא כמה פעמים עשיתי את זה.</p>`);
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

  /* ---- the goals centre (owner, 2026-12-15): every goal, mission, streak and achievement in one place, in four time frames ---- */
  const QTABS = [['week', 'השבוע'], ['period', 'התקופה'], ['life', 'לאורך זמן'], ['team', 'הקבוצה']];
  let qtab = (() => { try { return localStorage.getItem('hb-me-goaltab') || 'week'; } catch (e) { return 'week'; } })();
  const stepTxt = (g, v) => `${g.down ? 'עד' : 'לפחות'} <bdi dir="ltr">${esc(v)}</bdi>`;
  function weekCard(D) {
    const w = D.gNow; const me = D.myWeek;
    if (!w) return card('week', 'target', 'המשימות שלי השבוע', empty('המשימות השבועיות נפתחות עם המשחק הראשון של השבוע.'));
    if (!me) return card('week', 'target', 'המשימות שלי השבוע', empty(D.targets.length ? 'עוד לא שיחקת השבוע. המשימות שלך נפתחות עם המשחק הראשון.' : 'עוד אין לך יעדים מהמאמן. הם נקבעים בפרופיל, כל 15 משחקים.'));
    const one = (g) => {
      const role = g.role ? ` <em class="ixme-grole">${g.role === 'משותף' ? 'בכל עמדה' : `כ${esc(g.role)}`}</em>` : '';
      const state = g.met === null ? `צריך ${WEEK_MIN} משחקים${g.role && g.role !== 'משותף' ? ` כ${esc(g.role)}` : ''} השבוע כדי למדוד (יש ${g.n})`
        : g.met ? `הושגה: <bdi dir="ltr">${esc(g.now)}</bdi> ב-${g.n} משחקים השבוע${g.full ? '. עמדת גם ביעד המלא של התקופה' : ''}` : `עכשיו <bdi dir="ltr">${esc(g.now)}</bdi> ב-${g.n} משחקים השבוע`;
      return `<li class="${g.met ? 'is-ok' : ''}"><span>${esc(g.measure)}${role}</span><b>${stepTxt(g, g.wt)}</b>
        <i class="ixme-bar" aria-hidden="true"><i style="inline-size:${Math.round(g.part * 100)}%"></i></i><small>${state}${g.down ? ' (פחות זה טוב)' : ''}</small>
        ${g.met && g.wtNext !== g.wt ? `<p class="ixme-next"><b>המשימה לשבוע הבא כבר מוכנה: ${stepTxt(g, g.wtNext)}</b></p>` : ''}</li>`;
    };
    return card('week', 'target', 'המשימות שלי השבוע', `<p class="ixme-lead">${me.met === me.total && me.total ? 'שבוע מושלם עד עכשיו: כל המשימות הושגו.' : `${me.met} מתוך ${me.total} משימות הושגו השבוע.`}</p>
      <ul class="ixme-goals ixme-goals--live">${me.list.map(one).join('')}</ul>
      <p class="ixme-note">משימה שבועית היא צעד ריאלי: רבע מהדרך מהמקום שבו עמדת אל היעד שאבי קבע לך לתקופה. מי שעומד בה מקבל לשבוע הבא את הרבע הבא.</p>`);
  }
  function teamCard(D) {
    const w = D.gNow;
    const per = (g) => `<li class="${g.done ? 'is-ok' : ''}"><span>${esc(g.measure)}</span><b>מ-<bdi dir="ltr">${esc(g.from)}</bdi> ל-<bdi dir="ltr">${esc(g.target)}</bdi></b>
      <i class="ixme-bar" aria-hidden="true"><i style="inline-size:${Math.round(g.part * 100)}%"></i></i><small>${g.now === null ? 'עוד אין משחקים מאז שהיעד נקבע' : `${g.done ? 'עומדים ביעד' : 'עכשיו'}: <bdi dir="ltr">${esc(g.now)}</bdi> ב-${g.n} המשחקים מאז`}${g.down ? ' (פחות זה טוב)' : ''}</small>
      ${g.done && g.after !== null && g.after !== undefined ? `<p class="ixme-wk is-ok">הושג. היעד הבא כבר מוכן: <bdi dir="ltr">${esc(g.after)}</bdi></p>` : ''}</li>`;
    const wk = (g) => `<li class="${g.met ? 'is-ok' : ''}"><span>${esc(g.measure)}</span><b>${stepTxt(g, g.wt)}</b>
      <i class="ixme-bar" aria-hidden="true"><i style="inline-size:${Math.round(g.part * 100)}%"></i></i><small>${g.met === null ? 'נמדד מ-3 משחקים בשבוע' : `${g.met ? 'הושגה' : 'עכשיו'}: <bdi dir="ltr">${esc(g.now)}</bdi> ב-${g.n} משחקים השבוע`}${g.down ? ' (פחות זה טוב)' : ''}</small></li>`;
    const stones = D.teamStones.map((x) => `<li><span>עוד ${x.left} ל-${x.to} ${esc(x.label)}</span><small>יש לנו ${x.v}</small><i class="ixme-bar" aria-hidden="true"><i style="inline-size:${Math.round(x.part * 100)}%"></i></i></li>`).join('');
    if (!D.teamAims.length) return card('team', 'users', 'היעדים של הקבוצה', empty('המאמן קובע יעדים לקבוצה בפרופיל, כל 15 משחקים.'));
    const focus = D.dayFix ? `<h4 class="ixme-h4">הדגש של אבי לקבוצה</h4><p class="ixq-focus">${esc(D.dayFix.text)}</p><p class="ixme-note">מסיכום יום המשחקים האחרון (${esc(D.dayFix.key.split('-').reverse().join('.'))}). המלצה של המאמן, לא משימה שנמדדת.</p>` : '';
    return card('team', 'users', 'היעדים של הקבוצה', `${focus}${w && w.team.length ? `<h4 class="ixme-h4">המשימות של כולנו השבוע</h4><ul class="ixme-goals ixme-goals--live">${w.team.map(wk).join('')}</ul>` : ''}
      <h4 class="ixme-h4">יעדי הקבוצה עד ההערכה הבאה</h4><ul class="ixme-goals ixme-goals--live">${D.teamAims.map(per).join('')}</ul>
      <h4 class="ixme-h4">המספר העגול הבא של הקבוצה</h4><ul class="ixme-stones">${stones}</ul>
      <p class="ixme-note">יעדי הקבוצה נקבעים על ידי המאמן ונמדדים במשחקי הליגה והפלייאוף של כולנו. המשימה השבועית היא רבע מהדרך אל היעד.</p>`);
  }
  function questHead(D) {
    const me = D.myWeek; const per = D.targets.filter((g) => g.done).length;
    const lv = D.tiers.reduce((n, t) => n + t.lv, 0); const tm = D.gNow ? D.gNow.team.filter((g) => g.met).length : 0;
    const cell = (v, of, label) => `<li><b>${v}<small>/${of}</small></b><span>${label}</span></li>`;
    return `<header class="ixq-head"><div class="ixq-head__bg" aria-hidden="true"></div><div class="ixq-head__in"><p class="ixq-kicker">מרכז היעדים</p><h3>${esc(D.call || D.name)}, אלה היעדים שלך</h3>
      <ul class="ixq-count">${cell(me ? me.met : 0, me ? me.total : D.targets.length, 'משימות השבוע')}${cell(per, D.targets.length, 'יעדי התקופה')}${cell(lv, D.tiers.length * 3, 'דרגות הישג')}${cell(tm, D.gNow ? D.gNow.team.length : D.teamAims.length, 'משימות הקבוצה')}</ul></div></header>`;
  }
  function questPanel(D) {
    const P = {
      week: () => `${weekCard(D)}${goalRaceCard(D)}`,
      period: () => goals(D),
      life: () => `${streakCard(D)}${badgeCard(D)}`,
      team: () => teamCard(D),
    };
    if (!P[qtab]) qtab = 'week';
    return `<div class="ixq">${questHead(D)}
      <div class="ixq-tabs" role="tablist" aria-label="סוגי היעדים">${QTABS.map(([k, t]) => `<button type="button" role="tab" aria-selected="${qtab === k}" data-me-qtab="${k}">${t}</button>`).join('')}</div>
      <div class="ixq-body">${P[qtab]()}</div></div>`;
  }
  /* On "עכשיו": one line that leads to the goals centre, so nothing is shown twice. */
  function questTeaser(D) {
    const me = D.myWeek; if (!D.targets.length && !D.gNow) return '';
    return `<button type="button" class="ixq-teaser" data-me-tab="goals">${icon('target')}<span><b>${me ? `${me.met} מתוך ${me.total} משימות הושגו השבוע` : 'המשימות שלי השבוע'}</b><small>כל היעדים, הרצפים וההישגים שלי במקום אחד</small></span><i aria-hidden="true">‹</i></button>`;
  }

  /* This week's reading of one goal: the goal is also the week's mission. */
  function wkLine(D, g) {
    const w = D.myWeek && D.myWeek.list.find((x) => x.measure === g.measure && x.role === g.role);
    if (!D.gNow) return '';
    if (!w || w.met === null) return `<p class="ixme-wk">המשימה השבוע: צריך ${WEEK_MIN} משחקים${g.role && g.role !== 'משותף' ? ` כ${esc(g.role)}` : ''} השבוע כדי למדוד${w ? ` (יש ${w.n})` : ''}</p>`;
    return `<p class="ixme-wk ${w.met ? 'is-ok' : ''}">${w.met ? '✓ המשימה השבוע הושגה' : w.part > 0 ? `המשימה השבוע: ${Math.round(w.part * 100)}% מהדרך` : 'המשימה השבוע עוד פתוחה'}: <bdi dir="ltr">${esc(w.now)}</bdi> ב-${w.n} משחקים השבוע</p>`;
  }

  /* The weekly goals race: who met the most of his own coach goals this week, and last week's champion. */
  function goalRaceCard(D) {
    const w = D.gNow; const last = D.gLast;
    if (!w && !last) return '';
    const names = (rows) => rows.map((r) => `<bdi lang="en">${esc(r.name)}</bdi>`).join(' ו-');
    const champ = last && last.top.length
      ? `<p class="ixme-champ">${icon('medal')} <span>אלוף היעדים של השבוע שעבר: <b>${names(last.top)}</b>, ${last.top[0].met} מתוך ${last.top[0].total} משימות${last.top.length > 1 ? ' (תואר משותף)' : ''}</span></p>`
      : `<p class="ixme-note">אלוף היעדים הראשון יוכרז כשהשבוע ייגמר, ביום ראשון ב-02:00.</p>`;
    const close = w && w.rows[0] && w.rows[0].met === 0 && w.rows[0].way > 0 ? `<p class="ixme-lead ixme-lead--sub">אף אחד עוד לא עמד במשימה השבוע. הכי קרוב כרגע: <bdi lang="en">${esc(w.rows[0].name)}</bdi>, ${Math.round(w.rows[0].way * 100)}% מהדרך למשימות שלו.</p>` : '';
    const me = D.myWeek;
    const lead = !w ? '' : me
      ? `<p class="ixme-lead">${me.met === me.total && me.total ? 'שבוע מושלם עד עכשיו: עמדת בכל המשימות שלך.' : `השבוע עמדת ב-${me.met} מתוך ${me.total} המשימות שלך.`}</p>`
      : `<p class="ixme-lead">עוד לא שיחקת השבוע. היעדים שלך מחכים למשחק הראשון.</p>`;
    const list = !w ? '' : `<ol class="ixme-race ixme-grace">${w.rows.map((r, i) => `<li class="${r.tag === D.tag ? 'is-me' : ''}"><span>${i + 1}</span><bdi lang="en">${esc(r.name)}</bdi><small>${r.games} משחקים${r.measured < r.total ? ` · ${r.total - r.measured} עוד לא נמדדו` : ''}</small><b class="ixme-pips" aria-label="${r.met} מתוך ${r.total} יעדים">${r.list.map((g) => `<i class="${g.met ? 'is-ok' : g.met === null ? 'is-na' : ''}"></i>`).join('')}<em>${r.met}/${r.total}</em></b><i class="ixme-bar ixme-way" aria-hidden="true"><i style="inline-size:${Math.round(r.way * 100)}%"></i></i></li>`).join('')}</ol>`;
    return card('grace', 'target', 'מרוץ היעדים השבועי', `${lead}${close}${list}${champ}
      <p class="ixme-note">כל שחקן נמדד מול המשימות השבועיות שלו, שנגזרות מהיעדים שהמאמן קבע לו, במשחקים של השבוע הזה בלבד, ולכן המרוץ הוגן לכולם. יעד נמדד מ-${WEEK_MIN} משחקים בשבוע. הפס מראה כמה מהדרך ליעדים כבר נעשתה השבוע. בסוף השבוע מוכרז אלוף היעדים: מי שעמד בהכי הרבה משימות, ובשוויון מכריע מי שהתקרב יותר לשאר.</p>`);
  }

  function goals(D) {
    const p = D.prof;
    const one = (g) => {
      const state = g.now === null ? `עוד אין לי משחקים מאז שהיעד נקבע` : g.done ? `עומד ביעד: ${g.now} ב-${g.n} המשחקים שלי מאז` : `עכשיו ${g.now}, ב-${g.n} המשחקים שלי מאז`;
      return `<li class="${g.done ? 'is-ok' : ''}"><span>${esc(g.measure)}${g.role ? ` <em class="ixme-grole">${g.role === 'משותף' ? 'בכל עמדה' : `כ${esc(g.role)}`}</em>` : ''}</span><b>${g.from === null || g.from === undefined || g.from === '' ? 'יעד: ' : `מ-<bdi dir="ltr">${esc(g.from)}</bdi> ל-`}<bdi dir="ltr">${esc(g.target)}</bdi></b>
        <i class="ixme-bar" aria-hidden="true"><i style="inline-size:${Math.round((g.done ? 1 : g.part) * 100)}%"></i></i><small>${state}${g.down ? ' (פחות זה טוב)' : ''}</small>
        ${g.next !== null && g.next !== undefined ? `<p class="ixme-next"><b>היעד הושג. השלב הבא: <bdi dir="ltr">${esc(g.next)}</bdi></b></p><i class="ixme-bar" aria-hidden="true"><i style="inline-size:${Math.round(g.part2 * 100)}%"></i></i>` : g.after !== null && g.after !== undefined ? `<p class="ixme-wk">היעד שאחריו כבר מוכן: <bdi dir="ltr">${esc(g.after)}</bdi></p>` : ''}</li>`;
    };
    const now = D.targets.length ? `<h4 class="ixme-h4">היעדים שלי עד ההערכה הבאה</h4><ul class="ixme-goals ixme-goals--live">${D.targets.map(one).join('')}</ul>${p.trend ? `<p class="ixme-trendtxt">${esc(p.trend)}</p>` : ''}` : '';
    const chk = D.goalCheck && D.goalCheck.length ? `<details class="ixme-fold"><summary>היעדים הקודמים שלי</summary><ul class="ixme-goals">${D.goalCheck.map((g) => `<li class="${g['תוצאה'] === 'הושג' ? 'is-ok' : 'is-no'}"><span>${esc(g['מדד'])}</span><b>יעד <bdi dir="ltr">${esc(g['יעד'])}</bdi>, בפועל <bdi dir="ltr">${esc(g['בפועל'])}</bdi> · ${esc(g['תוצאה'])}</b></li>`).join('')}</ul><p class="ixme-note">נבדק על ${esc(D.goalCheck[0]['משחקים מאז'] ?? '')} המשחקים שלי מאז ההערכה הקודמת.</p></details>` : '';
    if (!now && !chk) return card('goals', 'target', 'היעדים שלי מאבי', empty('עוד אין לך יעדים מהמאמן. הם נקבעים בפרופיל, כל 15 משחקים.'));
    return card('goals', 'target', 'יעדי התקופה שלי מאבי', `${now}${chk}<p class="ixme-note">המאמן קובע יעדים כל 15 משחקים. הפס מראה כמה מהדרך עברתי במשחקים שמאז.</p>`);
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
    const d = ap !== null ? a10 - ap : null;
    /* Level first, then ups and downs (owner, 2026-12-14: a leading player is never "לא יציב"). Counted, not a spread:
       our rating spreads about 1.7 by design, so a spread threshold called almost everyone unstable. */
    const N = ten.length; const hi = ten.filter((x) => x.p.rating >= 7).length; const lo = ten.filter((x) => x.p.rating < 6).length;
    const tail = `${hi} מתוך ${N} המשחקים האחרונים שלי בדירוג 7 ומעלה${lo ? `, ${lo} מתחת ל-6` : ''}`;
    const steady = N < 5 ? '' : hi >= 0.7 * N && lo <= 1 ? `רמה גבוהה ויציבה: ${tail}`
      : a10 >= 7 || hi >= 0.6 * N ? `רמה גבוהה עם עליות וירידות: ${tail}`
        : hi >= 0.4 * N ? `משחקים טובים לצד משחקים חלשים: ${tail}`
          : lo <= 1 ? `רמה קבועה סביב ${fmt1(a10)}: ${tail}`
            : `תקופה פחות טובה: ${tail}, ממוצע ${fmt1(a10)}`;
    const steadyCmp = N >= 5 && prev.length >= 5 ? `. ב-${prev.length} המשחקים שלפני: ${prev.filter((x) => x.p.rating >= 7).length} בדירוג 7 ומעלה` : '';
    const by = ten.slice().sort((x, y) => y.p.rating - x.p.rating);
    const one = (x, t) => `<a class="ixme-bw" href="#match-${x.m.id}" data-open-match="${x.m.id}"><small>${t}</small><b>${fmt1(x.p.rating)}</b><span>${esc(x.m.resultLabel)} ${x.m.gf}–${x.m.ga} מול <bdi lang="en">${esc(x.m.opponent)}</bdi> · ${esc(x.m.short)}</span></a>`;
    return card('form', 'pulse', 'הכושר שלי', `
      <ol class="ixme-strip" aria-label="הדירוג ב-${ten.length} המשחקים האחרונים, מהחדש לישן">${ten.map((x) => `<li><a href="#match-${x.m.id}" data-open-match="${x.m.id}" class="is-${RESULT[x.m.result].cls}" title="${esc(x.m.resultLabel)} מול ${esc(x.m.opponent)}"><i aria-hidden="true" style="--h:${Math.round(Math.max(0, Math.min(10, x.p.rating)) * 10)}%"></i><span>${fmt1(x.p.rating)}</span></a></li>`).join('')}</ol>
      <p class="ixme-note">מהחדש (מימין) לישן. גובה העמודה הוא הדירוג, והצבע הוא תוצאת המשחק.</p>
      <div class="ixme-avgs">
        <p><b>${fmt1(a5)}</b><span>ממוצע ${Math.min(5, ten.length)} אחרונים</span></p>
        <p><b>${fmt1(a10)}</b><span>ממוצע ${ten.length} אחרונים</span></p>
        <p><b>${ap === null ? '—' : fmt1(ap)}</b><span>${ap === null ? 'אין עוד 10 משחקים קודמים להשוואה' : `ממוצע ${prev.length} המשחקים שלפני`}</span>
          ${d === null ? '' : Math.abs(d) < 0.05 ? '<em class="is-flat">ללא שינוי</em>' : `<em class="${Math.abs(d) < 0.5 || (d < 0 && a10 >= 7) ? 'is-flat' : d > 0 ? 'is-up' : 'is-down'}"><bdi dir="ltr">${d > 0 ? '+' : '−'}${fmt1(Math.abs(d))}</bdi></em>`}</p>
      </div>
      ${ten.length >= 5 ? `<div class="ixme-bws">${one(by[0], `המשחק הכי טוב מ-${ten.length} האחרונים`)}${one(by[by.length - 1], `המשחק הכי חלש מ-${ten.length} האחרונים`)}</div>` : ''}
      ${steady ? `<p class="ixme-steady">${esc(steady + steadyCmp)}.</p>` : ''}`);
  }

  /* My game by area, against everyone who played the same role (owner rule: fair comparison within the position). */
  function perfCard(D) {
    const P = D.perf;
    const roleName = (r) => HB().posLabel(r);
    if (!P || P.games < 3) return card('perf', 'target', 'המשחק שלי לפי תחומים', empty('צריך לפחות 3 משחקים באותה עמדה כדי להשוות לשחקנים באותה עמדה.'));
    const state = (a) => {
      /* Owner (2026-12-14): a number above the average was grey. Only the same displayed number is "even". */
      const mine = Math.round(a.w90 * 10); const avg = Math.round(a.avg90 * 10);
      const even = mine === avg;
      const better = a.lower ? mine < avg : mine > avg;
      return even ? 'even' : better ? 'good' : 'bad';
    };
    /* Owner (2026-12-14): it was not clear which numbers are above the average. Each row now says it in words. */
    const verdict = (a, st) => {
      const d = fmt1(Math.abs(a.w90 - a.avg90));
      if (st === 'even') return 'כמו ממוצע העמדה';
      if (a.lower) return st === 'good' ? `▲ טוב מהממוצע: ${d} פחות` : `▼ מתחת לממוצע: ${d} יותר`;
      return st === 'good' ? `▲ מעל הממוצע ב-${d}` : `▼ מתחת לממוצע ב-${d}`;
    };
    const row = (a) => {
      const st = state(a);
      const top = Math.max(a.w90, a.avg90, 0.01) * 1.2;
      return `<li class="is-${st}"><span class="ixme-vs__l">${a.label}${a.lower ? ' <small>(פחות זה טוב)</small>' : ''}</span>
        <span class="ixme-vs__t" aria-hidden="true"><i style="inline-size:${(a.w90 / top) * 100}%"></i><em style="inset-inline-start:${(a.avg90 / top) * 100}%"></em></span>
        <b>${fmt1(a.w90)}</b><small><span class="ixme-vs__v">${verdict(a, st)}</span> · ממוצע העמדה ${fmt1(a.avg90)}</small></li>`;
    };
    const cnt = { good: 0, even: 0, bad: 0 };
    P.axes.forEach((a) => { cnt[state(a)] += 1; });
    return card('perf', 'target', `המשחק שלי לפי תחומים, כ${esc(roleName(P.role))}`, `
      <p class="ixme-note ixme-note--top">${P.games} משחקים שלי כ${esc(roleName(P.role))} (${P.minutes.toLocaleString('he-IL')} דקות), מול כל מי ששיחק ${esc(roleName(P.role))} במשחקי הליגה והפלייאוף השמורים.${P.rank ? ` בדירוג שלנו אני במקום ${P.rank} מתוך ${P.peers} ששיחקו ${esc(roleName(P.role))} 3 משחקים ומעלה.` : ''}</p>
      <p class="ixme-tally"><span class="is-good">▲ ${cnt.good} מעל ממוצע העמדה</span><span class="is-even">${cnt.even} כמו הממוצע</span><span class="is-bad">▼ ${cnt.bad} מתחת לממוצע</span></p>
      <p class="ixme-key"><i aria-hidden="true"></i> הקו הלבן בכל פס הוא ממוצע העמדה. פס שעובר את הקו = יותר מהממוצע.</p>
      <div class="ixme-perf">
        <div class="ixme-radarbox"><div class="ixme-radar" id="ixme-radar" role="img" aria-label="המשחק שלי מול ממוצע העמדה, לפי תחומים"></div><i class="ixme-sweep" aria-hidden="true"></i></div>
        <div class="ixme-groups">${GROUPS.map((g) => `<h4 class="ixme-h4">${g.label}</h4><ul class="ixme-vs">${P.axes.filter((a) => a.group === g.key).map(row).join('')}</ul>`).join('')}</div>
      </div>
      <p class="ixme-note">כל מספר הוא ל-90 דקות. שחקן עם מעט משחקים נמשך לממוצע העמדה במשקל של 5 משחקים, כדי שמשחק אחד לא יקבע. בגרף, הקו המקווקו הוא ממוצע העמדה, ומה שמחוץ לו טוב יותר ממנו.</p>`);
  }

  /* Head to head (owner, 2026-12-14): pick any player and compare everything we collect, so a player sees where he
     stands. Per 90 minutes, raw (no pull to the average), in one position both played or in all games. */
  const VS_GROUPS = [
    ['בעיטות', [
      { k: 'goals', label: 'שערים' }, { k: 'shots', label: 'בעיטות' }, { k: 'shotsOn', label: 'בעיטות למסגרת' },
      { k: 'conv', label: 'ניצול מצבים', note: 'אחוז השערים מתוך הבעיטות', pct: (p) => (p.shots ? (100 * (p.goals || 0)) / p.shots : null) },
      { k: 'shotsInBox', label: 'בעיטות מהרחבה' }]],
    ['יצירה', [
      { k: 'assists', label: 'בישולים' }, { k: 'secondAssists', label: 'בישול שני', note: 'המסירה שלפני הבישול' },
      { k: 'throughBalls', label: 'כדורי עומק' }, { k: 'beats', label: 'דריבל מוצלח על שחקן' }, { k: 'dribbles', label: 'דריבלים' }]],
    ['מסירות', [
      { k: 'passesmade', label: 'מסירות מוצלחות' },
      { k: 'passPct', label: 'דיוק מסירות', pct: (p) => (p.passattempts ? (100 * (p.passesmade || 0)) / p.passattempts : null) },
      { k: 'passFwdOk', label: 'מסירות קדימה' }, { k: 'passBackSide', label: 'מסירות אחורה ולצד', get: (p) => (p.passBackOk || 0) + (p.passSideOk || 0), flat: true },
      { k: 'passLongOk', label: 'מסירות ארוכות' },
      { k: 'passFailed', label: 'מסירות שנכשלו', lower: true, get: (p) => Math.max(0, (p.passattempts || 0) - (p.passesmade || 0)) }]],
    ['איבודים וזכיות', [
      { k: 'possessionLost', label: 'איבודים', lower: true }, { k: 'lostDef', label: 'איבודים ליד השער שלנו', lower: true },
      { k: 'lostMid', label: 'איבודים באמצע', lower: true }, { k: 'lostAtt', label: 'איבודים בהתקפה', lower: true },
      { k: 'possessionWon', label: 'זכיות בכדור' }]],
    ['הגנה', [
      { k: 'tacklesmade', label: 'תיקולים' }, { k: 'interceptions', label: 'חטיפות' }, { k: 'wonDef', label: 'זכיות ליד השער שלנו' },
      { k: 'tackleFailed', label: 'תיקולים שנכשלו', lower: true, get: (p) => Math.max(0, (p.tackleattempts || 0) - (p.tacklesmade || 0)) },
      { k: 'outOfPosition', label: 'יציאות מעמדה', lower: true }]],
  ];
  function vsData(tag, scope) {
    const H = HB();
    const all = H.competitive(H.buildMatches(window.HEBREWS_DATA))
      .map((m) => ({ ...m, ourPlayers: m.ourPlayers.filter((l) => (l.secondsPlayed || 0) > 0) }));
    const row = H.aggregateRecent(all, scope === 'all' ? null : scope).find((r) => r.name === tag);
    if (!row) return null;
    const rs = row.log.map((x) => H.toRating(H.performanceIndex(x.line, x.match).score));
    return { row, games: row.games, min: (row.secondsPlayed || 0) / 60, rating: avg(rs), high: rs.filter((r) => r >= 7.5).length,
      winPct: row.games ? (100 * row.wins) / row.games : null };
  }
  function vsRoles(tag) {
    const H = HB(); const n = {};
    H.competitive(H.buildMatches(window.HEBREWS_DATA)).forEach((m) => m.ourPlayers.forEach((l) => {
      if (l.name === tag && (l.secondsPlayed || 0) > 0) { const r = H.roleOf(l); n[r] = (n[r] || 0) + 1; }
    }));
    return n;
  }
  function compareCard(D) {
    const H = HB();
    const mineRoles = vsRoles(D.tag);
    const others = squad().filter((p) => p.tag !== D.tag && Object.keys(vsRoles(p.tag)).length);
    if (!others.length) return card('vs', 'swap', 'השוואה מול שחקן', empty('אין עדיין שחקן אחר עם משחקים שמורים להשוואה.'));
    if (!others.some((p) => p.tag === vsTag)) vsTag = null;
    const chips = `<div class="ixme-vsp" role="group" aria-label="בחירת שחקן להשוואה">${others.map((p) => `<button type="button" data-me-vs="${esc(p.tag)}" aria-pressed="${p.tag === vsTag}">${p.avatar ? `<img src="${p.avatar}" width="64" height="64" alt="" loading="lazy">` : '<span class="ixme-vsp__ph" aria-hidden="true"></span>'}<bdi lang="en">${esc(p.name)}</bdi></button>`).join('')}</div>`;
    if (!vsTag) return card('vs', 'swap', 'השוואה מול שחקן', `<p class="ixme-note ixme-note--top">בחרו שחקן, וכל הנתונים שאנחנו אוספים יופיעו זה מול זה.</p>${chips}`);
    const him = others.find((p) => p.tag === vsTag);
    const hisRoles = vsRoles(vsTag);
    const shared = Object.keys(mineRoles).filter((r) => hisRoles[r]).sort((a, b) => Math.min(mineRoles[b], hisRoles[b]) - Math.min(mineRoles[a], hisRoles[a]));
    const scopes = [...shared, 'all'];
    const firm = shared.filter((r) => mineRoles[r] >= 3 && hisRoles[r] >= 3);
    const scope = scopes.includes(vsScope) ? vsScope : (firm.includes(D.mainRole) ? D.mainRole : firm[0] || 'all');
    const scopeName = (r) => (r === 'all' ? 'כל המשחקים' : `כ${H.posLabel(r)}`);
    const A = vsData(D.tag, scope); const B = vsData(vsTag, scope);
    const seg = `<div class="ixl-seg ixme-vsseg" role="group" aria-label="באיזו עמדה להשוות">${scopes.map((r) => `<button type="button" data-me-vsscope="${r}" aria-pressed="${r === scope}">${esc(scopeName(r))}</button>`).join('')}</div>`;
    const tally = { me: 0, him: 0, even: 0 };
    const per90 = (X, st) => { const raw = st.get ? st.get(X.row) : (X.row[st.k] || 0); return X.min ? (raw / X.min) * 90 : null; };
    const line = (label, a, b, o = {}) => {
      const f = o.fmt || fmt1;
      let win = 'even';
      if (a !== null && b !== null && !o.flat) {
        /* Any difference in the numbers as shown marks a leader; only the same shown number is even. */
        if (f(a) !== f(b)) win = (o.lower ? a < b : a > b) ? 'me' : 'him';
      }
      if (!o.plain && !o.flat && a !== null && b !== null) tally[win] += 1;
      const share = a !== null && b !== null && a + b > 0 ? (a / (a + b)) * 100 : 50;
      return `<li class="is-${o.plain || o.flat ? 'plain' : win}"><b class="ixme-h2h__a">${a === null ? '—' : f(a)}${o.subA ? `<small>${o.subA}</small>` : ''}</b>
        <span class="ixme-h2h__l">${label}${o.lower ? ' <small>(פחות זה טוב)</small>' : ''}${o.note ? ` <small>${o.note}</small>` : ''}</span>
        <b class="ixme-h2h__b">${b === null ? '—' : f(b)}${o.subB ? `<small>${o.subB}</small>` : ''}</b>
        ${o.plain ? '' : `<span class="ixme-h2h__t" aria-hidden="true"><i style="inline-size:${share}%"></i></span>`}</li>`;
    };
    const int = (v) => Math.round(v).toLocaleString('he-IL');
    const pc = (v) => `${Math.round(v)}%`;
    const general = [
      line('הדירוג שלנו', A.rating, B.rating),
      line('משחקים', A.games, B.games, { fmt: int, plain: true }),
      line('דקות', A.min, B.min, { fmt: int, plain: true }),
      line('ניצחונות', A.winPct, B.winPct, { fmt: pc, subA: `${A.row.wins} מתוך ${A.games}`, subB: `${B.row.wins} מתוך ${B.games}` }),
      line('משחקים בדירוג 7.5 ומעלה', A.games ? (100 * A.high) / A.games : null, B.games ? (100 * B.high) / B.games : null, { fmt: pc, subA: `${A.high} משחקים`, subB: `${B.high} משחקים` }),
    ].join('');
    const groups = VS_GROUPS.map(([title, stats]) => `<h4 class="ixme-h4">${title}</h4><ul class="ixme-h2h">${stats.map((st) => {
      if (st.pct) return line(st.label, st.pct(A.row), st.pct(B.row), { fmt: pc, note: st.note });
      const tot = (X) => `סה"כ ${int(st.get ? st.get(X.row) : (X.row[st.k] || 0))}`;
      return line(st.label, per90(A, st), per90(B, st), { lower: st.lower, flat: st.flat, note: st.note, subA: tot(A), subB: tot(B) });
    }).join('')}</ul>`).join('');
    const thin = Math.min(A.games, B.games) < 3;
    const mixed = scope === 'all' && vsMain(mineRoles) !== vsMain(hisRoles);
    const head = (av, nm, sub) => `<div class="ixme-h2h__p">${av ? `<img src="${av}" width="96" height="96" alt="" loading="lazy">` : '<span class="ixme-vsp__ph" aria-hidden="true"></span>'}<bdi lang="en">${esc(nm)}</bdi><small>${sub}</small></div>`;
    const body = `<ul class="ixme-h2h">${general}</ul>${groups}`;   /* built first: it fills the tally */
    return card('vs', 'swap', 'השוואה מול שחקן', `
      <p class="ixme-note ixme-note--top">בחרו שחקן, וכל הנתונים שאנחנו אוספים יופיעו זה מול זה.</p>${chips}${seg}
      <div class="ixme-h2h__head">${head(D.avatar, D.name, 'אני')}<span class="ixme-h2h__x" aria-hidden="true">מול</span>${head(him.avatar, him.name, esc(him.call || ''))}</div>
      <p class="ixme-tally"><span class="is-good">אני מוביל ב-${tally.me} נתונים</span><span class="is-even">${tally.even} שווים</span><span class="is-him"><bdi lang="en">${esc(him.name)}</bdi> מוביל ב-${tally.him}</span></p>
      ${thin ? '<p class="ixme-warn">לאחד מאיתנו יש פחות מ-3 משחקים כאן, אז זו התרשמות ראשונית בלבד.</p>' : ''}
      ${mixed ? '<p class="ixme-warn">אנחנו משחקים בדרך כלל בעמדות שונות, ולכן ההשוואה בכל המשחקים פחות הוגנת. חלוץ לא נמדד כמו קשר.</p>' : ''}
      ${body}
      <p class="ixme-note">${esc(scopeName(scope))}, רק משחקי הליגה והפלייאוף השמורים. המספר הגדול הוא ל-90 דקות, כדי שמי ששיחק יותר לא ינצח רק בגלל הכמות, ומתחתיו הסכום. הצבע מסמן מי מוביל בנתון, ורק מספר זהה נשאר אפור. "מסירות אחורה ולצד" לא נספר כיתרון לאף אחד.</p>`);
  }
  const vsMain = (roles) => Object.keys(roles).sort((a, b) => roles[b] - roles[a])[0] || null;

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
      ${down.length ? `<h4 class="ixme-h4">ירד ב-10 האחרונים</h4><ul class="ixme-list">${down.map(li).join('')}</ul>` : ''}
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
    /* A card and four tabs instead of one long page (owner: fast tabs, no long scroll). "עכשיו" is what gives drive today;
       the other three answer how I develop, what my game is, and what I have achieved. */
    const PANELS = {
      now: () => `${lastCard(D)}${questTeaser(D)}${raceCard(D)}`,
      goals: () => questPanel(D),
      progress: () => `<div class="ixme-grid">${form(D)}${trend(D)}</div>${changesCard(D)}`,
      game: () => `${perfCard(D)}<div class="ixme-grid">${coach(D)}${contribCard(D)}</div>`,
      vs: () => compareCard(D),
      wins: () => `<div class="ixme-grid">${bests(D)}${awards(D)}</div>${matches(D)}`,
    };
    if (!D.games) {
      root.innerHTML = `<div class="ixme wrap ixme--boot">${hero(D)}${card('last', 'cal', 'עוד אין לי משחקים שמורים', empty('אחרי משחק הליגה או הפלייאוף הראשון שלך יופיעו כאן הדירוג, המשימה מהמאמן, היעדים, הרצפים וההישגים שלך.'))}</div>`;
      current = D; chart = null; radar = null;
      return;
    }
    const boot = booted !== tag; booted = tag;   /* the card's entrance plays once per player, not on every tab */
    root.innerHTML = `<div class="ixme wrap${boot ? ' ixme--boot' : ''}">${hero(D)}
      <div class="ixme-tabs" role="tablist" aria-label="האזור האישי">${TABS.map(([k, t]) => `<button type="button" role="tab" id="ixme-tab-${k}" aria-selected="${tab === k}" data-me-tab="${k}">${t}</button>`).join('')}</div>
      <div class="ixme-panel" role="tabpanel" aria-labelledby="ixme-tab-${tab}">${PANELS[tab]()}</div></div>`;
    chart = null; radar = null;
    current = D;
    if (window.IXMeFx) window.IXMeFx.run(root, boot);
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
        symbol: 'circle', symbolSize: rows.length > 30 ? 6 : 9, lineStyle: { color: css('--ix-cyan'), width: 2.2, shadowColor: 'rgba(34,211,238,0.55)', shadowBlur: 10 },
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
    /* the sweep (css/ix-me.css) is drawn over the same circle as the chart */
    el.parentNode.style.setProperty('--sw', `${Math.round((phone ? 0.54 : 0.66) * Math.min(el.offsetWidth, el.offsetHeight))}px`);
    radar.setOption({
      animationDuration: 500,
      radar: {
        radius: phone ? '54%' : '66%', center: ['50%', '54%'], startAngle: 90, splitNumber: 4, shape: 'circle',
        indicator: ax.map((a) => ({ name: a.short || a.label, max: 200, min: 0 })),
        axisName: { color: css('--ix-text-2'), fontFamily: css('--ix-font'), fontSize: phone ? 10 : 12 },
        splitLine: { lineStyle: { color: css('--ix-line-2') } }, splitArea: { show: true, areaStyle: { color: ['rgba(34,211,238,0.05)', 'rgba(34,211,238,0)'] } }, axisLine: { lineStyle: { color: css('--ix-line') } },
      },
      series: [{
        type: 'radar', silent: true,
        data: [
          { value: ax.map(() => 100), name: 'ממוצע העמדה', symbol: 'none', lineStyle: { color: css('--ix-text-3'), type: 'dashed', width: 1.4 }, areaStyle: { opacity: 0 } },
          { value: ax.map((a) => Math.round(a.idx)), name: 'אני', symbol: 'circle', symbolSize: 5, itemStyle: { color: css('--ix-lime') }, lineStyle: { color: css('--ix-cyan'), width: 2.2, shadowColor: 'rgba(34,211,238,0.6)', shadowBlur: 12 }, areaStyle: { color: 'rgba(34,211,238,0.22)' } },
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
      const tb = e.target.closest('[data-me-tab]');
      if (tb) {
        tab = tb.dataset.meTab;
        try { localStorage.setItem(TAB_KEY, tab); } catch (err) { /* private mode: the tab is kept for this visit only */ }
        const y = window.scrollY;
        render();
        window.scrollTo(0, y);
        return;
      }
      const qb = e.target.closest('[data-me-qtab]');
      if (qb) {
        qtab = qb.dataset.meQtab;
        try { localStorage.setItem('hb-me-goaltab', qtab); } catch (err) { /* private mode */ }
        const y = window.scrollY;
        render();
        window.scrollTo(0, y);
        return;
      }
      const vp = e.target.closest('[data-me-vs]'); const vr = e.target.closest('[data-me-vsscope]');
      if (vp || vr) {
        if (vp) { vsTag = vp.dataset.meVs; vsScope = null; try { localStorage.setItem(VS_KEY, vsTag); } catch (err) { /* private mode */ } }
        else vsScope = vr.dataset.meVsscope;
        const y = window.scrollY;
        render();
        window.scrollTo(0, y);
        return;
      }
      const r = e.target.closest('[data-me-range]');
      if (r && current) {
        range = r.dataset.meRange;
        root.querySelectorAll('[data-me-range]').forEach((b) => b.setAttribute('aria-pressed', String(b === r)));
        drawChart(current);
        return;
      }
      if (e.target.closest('[data-me-all]') && current) {
        showAll = !showAll;
        const host = root.querySelector('.ixme-s-matches');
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
