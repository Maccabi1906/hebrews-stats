/* Turns raw EA responses into the shapes the page renders. Pure functions; nothing here touches the DOM. */
(function () {
  'use strict';
  const { num, eventStats, EVENT_KEYS } = window.HB;

  const MATCH_TYPES = [
    { key: 'league', label: 'ליגה' },
    { key: 'playoff', label: 'פלייאוף' },
    { key: 'friendly', label: 'ידידות' },
  ];

  const PLAYER_NUMERIC = [
    'goals', 'assists', 'shots', 'passesmade', 'passattempts', 'tacklesmade', 'tackleattempts',
    'saves', 'goalsconceded', 'redcards', 'mom', 'secondsPlayed', 'cleansheetsany',
  ];

  /** @returns {object} one player's line in one match, numbers parsed */
  function parsePlayerLine(id, raw) {
    const base = { id, name: raw.playername || id, pos: raw.pos, rating: num(raw.rating), ...eventStats(raw) };
    const line = PLAYER_NUMERIC.reduce((acc, k) => ({ ...acc, [k]: num(raw[k]) }), base);
    /* EA's event counters sometimes miss shots that ended in a goal (a player with 2 goals and "0 on target").
       Every goal is a shot on target, and a shot is on or off target, so repair the counters from those facts. */
    const shotsOn = Math.max(line.shotsOn, line.goals);
    return { ...line, shotsOn, shots: Math.max(line.shots, shotsOn + line.shotsOff) };
  }

  const SUM_KEYS = [...PLAYER_NUMERIC, ...EVENT_KEYS];

  /** Adds lines key by key; rating becomes the average. */
  function sumLines(lines) {
    const totals = SUM_KEYS.reduce((acc, k) => ({ ...acc, [k]: lines.reduce((s, p) => s + (p[k] || 0), 0) }), {});
    return { ...totals, rating: lines.length ? lines.reduce((s, p) => s + p.rating, 0) / lines.length : 0 };
  }

  /*
   * Opponent strength, from data/opponents.js (scripts/fetch-opponents.mjs): EA's skill rating of the opponent and ours, taken when the
   * club was first seen (close to the match), and its league. gap = their rating minus ours; null when not known.
   */
  function opponentStrength(oppId) {
    const o = (window.HEBREWS_OPPONENTS || {})[oppId];
    if (!o || !o.skillRating || !o.ourSkillRating) return null;
    return { skillRating: o.skillRating, ourSkillRating: o.ourSkillRating, gap: o.skillRating - o.ourSkillRating, division: o.currentDivision || null };
  }

  /** Normalises one EA match from our club's point of view. Returns null if our club is missing. */
  function parseMatch(raw, clubId, type) {
    const us = raw.clubs?.[clubId];
    const oppId = Object.keys(raw.clubs || {}).find((id) => id !== clubId);
    if (!us || !oppId) return null;
    const opp = raw.clubs[oppId];
    const linesFor = (id) =>
      Object.entries(raw.players?.[id] || {})
        .map(([pid, p]) => parsePlayerLine(pid, p))
        /* A line with 0 seconds played is a player who was listed but never played: it is not a performance, and he does not count as a player on the pitch. */
        .filter((p) => p.secondsPlayed > 0)
        .sort((a, b) => b.rating - a.rating);
    const ourPlayers = linesFor(clubId);
    const oppPlayers = linesFor(oppId);
    const gf = num(us.goals);
    const ga = num(opp.goals);
    return {
      id: raw.matchId,
      type,
      timestamp: num(raw.timestamp),
      gf, ga,
      result: gf > ga ? 'W' : gf < ga ? 'L' : 'D',
      dnf: us.winnerByDnf === '1' || opp.winnerByDnf === '1',
      opponent: { id: oppId, name: opp.details?.name || `מועדון ${oppId}`, crest: opp.details?.customKit?.crestAssetId, strength: opponentStrength(oppId) },
      ourPlayers, oppPlayers,
      ourTotals: sumLines(ourPlayers),
      oppTotals: sumLines(oppPlayers),
      motm: [...ourPlayers, ...oppPlayers].find((p) => p.mom === 1) || null,
    };
  }

  /*
   * The "day" a match belongs to, for the day's standout and the day's matches: a session (matches less than 3 hours apart) is one day,
   * and it takes the date (Israel time) on which it started (owner, 2026-12-13: matches after midnight belong to the day before). A session
   * that starts at 23:00 and runs past midnight is therefore one day, not two halves. A session that starts before 02:00 belongs to the
   * day before as well; from 02:00 it is the new day (owner, 2026-12-13). The old rule (the date of most of its matches) gave a late-night session and the next evening's session the same
   * date, so two sessions were merged and nobody had played every match of that "day".
   */
  const SESSION_GAP_SECONDS = 3 * 3600;
  const SESSION_DAY_CUTOFF_SECONDS = 2 * 3600;  /* same as DAY_CUTOFF_HOURS in performance.js: a session that starts after 02:00 is the next day */
  const israelDate = (ts) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts * 1000));
  function assignDays(matches) {
    const byTime = [...matches].sort((a, b) => a.timestamp - b.timestamp);
    const sessions = byTime.reduce((list, m) => {
      const last = list[list.length - 1];
      if (last && m.timestamp - last[last.length - 1].timestamp < SESSION_GAP_SECONDS) last.push(m); else list.push([m]);
      return list;
    }, []);
    const dayOf = new Map();
    sessions.forEach((session) => {
      const day = israelDate(session[0].timestamp - SESSION_DAY_CUTOFF_SECONDS);
      session.forEach((m) => dayOf.set(m, day));
    });
    return matches.map((m) => ({ ...m, day: dayOf.get(m) }));
  }

  /* Seasons (owner, 2026-12-13): the saved matches up to now are Season 3; scripts/seasons.mjs opens the next one
     when EA's season count resets. Each match gets m.season from those boundaries. League and playoff stay apart by type. */
  const FIRST_SEASON = 3;
  function seasonOf(ts, seasons) {
    const list = (seasons && seasons.seasons) || [];
    const hit = list.find((x) => (x.start == null || ts >= x.start) && (x.end == null || ts <= x.end));
    return hit ? hit.n : (list.length ? list[list.length - 1].n : FIRST_SEASON);
  }
  /* Stats views (squad ratings, leaders, players table, records) show one season, the current one by default, once there
     are two (owner, 2026-12-13): a chip per season plus "כל העונות שלנו" (our saved seasons only). The choice is kept in the browser. */
  const SEASON_KEY = 'hb-season-scope';
  function seasonInfo(data) {
    const list = (data && data.seasons && data.seasons.seasons) || [];
    const nums = list.map((x) => x.n).sort((x, y) => y - x);
    return { current: (data && data.seasons && data.seasons.current) || FIRST_SEASON, nums, multi: nums.length > 1 };
  }
  /* 'all' (every season we saved, never EA's all-time numbers: those stay in their own EA tabs) or a season number. */
  function seasonScope(data) {
    const s = seasonInfo(data);
    let v = null;
    try { v = localStorage.getItem(SEASON_KEY); } catch (e) { /* private mode */ }
    if (v === 'all') return 'all';
    const n = Number(v);
    return s.nums.includes(n) ? n : s.current;
  }
  function seasonScoped(matches, data) {
    const s = seasonInfo(data);
    if (!s.multi) return matches;
    const pick = seasonScope(data);
    return pick === 'all' ? matches : matches.filter((m) => m.season === pick);
  }
  function renderSeasonBars(data) {
    const s = seasonInfo(data);
    document.querySelectorAll('.ix-season-bar').forEach((root) => {
      root.hidden = !s.multi;
      if (!s.multi) return;
      const cur = seasonScope(data);
      root.innerHTML = `<span class="ix-season-bar__label">עונה:</span>`
        + s.nums.map((n) => `<button type="button" class="aw-chip" data-season-scope="${n}" aria-pressed="${cur === n}">עונה ${n}</button>`).join('')
        + `<button type="button" class="aw-chip" data-season-scope="all" aria-pressed="${cur === 'all'}">כל העונות שלנו</button>`;
      root.addEventListener('click', (e) => {
        const b = e.target.closest('[data-season-scope]');
        if (!b || b.getAttribute('aria-pressed') === 'true') return;
        try { localStorage.setItem(SEASON_KEY, b.dataset.seasonScope); } catch (err) { /* private mode: nothing to keep */ }
        location.reload();
      });
    });
  }
  function buildMatches(data) {
    const source = data.history || data.matches || {};
    return assignDays(MATCH_TYPES.flatMap(({ key }) =>
      (source[key] || []).map((m) => parseMatch(m, String(data.clubId), key)).filter(Boolean),
    )).map((m) => ({ ...m, season: seasonOf(m.timestamp, data.seasons) }))
      .sort((a, b) => b.timestamp - a.timestamp);
  }

  /** Per-player totals across the stored matches (our club only), plus a match-by-match log. */
  /* role: only the lines a player played in that role (owner, 2026-12-14: the players table by position counts only
     the matches in that position). Role as in the rating (roleOf in js/performance.js: a "goalkeeper" with no saves is a midfielder). */
  function aggregateRecent(matches, role = null) {
    const logs = new Map();
    const roleOf = window.HB && window.HB.roleOf;
    matches.forEach((m) => {
      m.ourPlayers.forEach((p) => {
        if (role && roleOf && roleOf(p) !== role) return;
        logs.set(p.name, [...(logs.get(p.name) || []), { match: m, line: p }]);
      });
    });
    return [...logs.entries()].map(([name, log]) => {
      const lines = log.map((x) => x.line);
      const totals = sumLines(lines);
      return {
        ...totals,
        name,
        pos: lines[0].pos,
        games: lines.length,
        wins: log.filter((x) => x.match.result === 'W').length,
        ratingAve: totals.rating,
        ratings: log.map((x) => ({ t: x.match.timestamp, r: x.line.rating })).sort((a, b) => a.t - b.t),
        log: [...log].sort((a, b) => b.match.timestamp - a.match.timestamp),
      };
    });
  }

  /** Career + current-season member stats merged by gamertag. */
  function buildSquad(data, recent) {
    const members = data.members?.members || [];
    const career = new Map((data.career?.members || []).map((c) => [c.name, c]));
    const recentBy = new Map(recent.map((r) => [r.name, r]));
    return members.map((m) => {
      const games = num(m.gamesPlayed);
      return {
        tag: m.name,
        proName: m.proName || m.name,
        pos: m.favoritePosition,
        overall: num(m.proOverall),
        height: num(m.proHeight),
        nation: m.proNationality,
        games,
        goals: num(m.goals),
        assists: num(m.assists),
        ratingAve: num(m.ratingAve),
        winRate: num(m.winRate),
        motm: num(m.manOfTheMatch),
        passesMade: num(m.passesMade),
        passPct: num(m.passSuccessRate),
        tackles: num(m.tacklesMade),
        tacklePct: num(m.tackleSuccessRate),
        shotPct: num(m.shotSuccessRate),
        cleanSheets: num(m.cleanSheetsDef) + num(m.cleanSheetsGK),
        redCards: num(m.redCards),
        careerGames: num(career.get(m.name)?.gamesPlayed) || games,
        recent: recentBy.get(m.name) || null,
      };
    }).sort((a, b) => b.games - a.games);
  }

  function buildClub(data) {
    const overall = (data.overall || [])[0] || {};
    const board = data.allTimeLeaderboardEntry || null;
    const info = data.info?.[data.clubId] || {};
    const kit = info.customKit || {};
    const wins = num(overall.wins);
    const ties = num(overall.ties);
    const losses = num(overall.losses);
    return {
      name: info.name || 'The Hebrews',
      stadium: kit.stadName,
      crest: kit.crestAssetId,
      kit,
      platform: data.platform,
      clubId: data.clubId,
      fetchedAt: data.fetchedAt,
      wins, ties, losses,
      games: num(overall.gamesPlayed) || wins + ties + losses,
      playoffGames: num(overall.gamesPlayedPlayoff),
      goals: num(overall.goals),
      goalsAgainst: num(overall.goalsAgainst),
      promotions: num(overall.promotions),
      relegations: num(overall.relegations),
      bestDivision: num(overall.bestDivision),
      skillRating: num(overall.skillRating),
      unbeatenStreak: num(overall.unbeatenstreak),
      winStreak: num(overall.wstreak),
      reputationTier: num(overall.reputationtier),
      season: data.currentSeasonEntry || null,
      allTimeBoard: data.seasonEntry || null,
      board,
      divisions: data.divisionSettings || {},
      playoffAchievements: data.playoffAchievements || [],
    };
  }

  /* EA region ids are ASCII codes packed into an integer (5457237 -> "SEU"). */
  function regionCode(id) {
    let n = num(id);
    let out = '';
    while (n > 0) {
      const ch = n % 256;
      if (ch >= 32 && ch < 127) out = String.fromCharCode(ch) + out;
      n = Math.floor(n / 256);
    }
    return out || String(id ?? '—');
  }

  const slimBoard = (list) => (list || []).map((c) => ({
    rank: num(c.rank),
    clubId: String(c.clubId),
    name: c.clubName,
    skillRating: num(c.skillRating),
    wins: num(c.wins), ties: num(c.ties), losses: num(c.losses),
    games: num(c.gamesPlayed),
    goals: num(c.goals), goalsAgainst: num(c.goalsAgainst),
    division: num(c.currentDivision),
    region: regionCode(c.regionId),
    crest: c.crest,
  }));

  /**
   * Where the club stands: division, region and the two global top-100 boards.
   * EA only publishes the top 100 per board, so outside it we report the gap to the cut-off.
   */
  function buildStandings(data, club) {
    const id = String(data.clubId);
    const info = data.info?.[id] || {};
    const region = regionCode(info.regionId);
    const season = club.season || {};
    const boards = data.leaderboards || {};
    const current = slimBoard(boards.current);   // ranked by wins this season
    const allTime = slimBoard(boards.allTime);   // ranked by skill rating
    const us = {
      clubId: id,
      name: club.name,
      region,
      skillRating: club.skillRating,
      seasonWins: num(season.wins),
      seasonGames: num(season.gamesPlayed),
      division: num(season.currentDivision),
      crest: club.crest,
    };
    const board = (list, key, ourValue) => {
      const entry = list.find((c) => c.clubId === id) || null;
      const last = list[list.length - 1];
      return {
        list,
        entry,
        cutoff: last ? last[key] : 0,
        leader: list[0] || null,
        gap: last && !entry ? Math.max(0, last[key] - ourValue + 1) : 0,
        regionClubs: list.filter((c) => c.region === region),
      };
    };
    return {
      us,
      region,
      currentBoard: board(current, 'wins', us.seasonWins),
      allTimeBoard: board(allTime, 'skillRating', us.skillRating),
      sameDivision: current.filter((c) => c.division === us.division),
      ratingPace: ratingPace(data.ratingLog || [], club),
    };
  }

  const MIN_WINS_FOR_PACE = 5;
  const MIN_INTERVALS_FOR_PACE = 4;

  /* Solves a 3x3 system by Cramer's rule; null when it has no single answer. */
  function solve3(m, v) {
    const det = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1])
      - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
    const d = det(m);
    if (Math.abs(d) < 1e-9) return null;
    return [0, 1, 2].map((col) => det(m.map((row, i) => row.map((x, j) => (j === col ? v[i] : x)))) / d);
  }

  /**
   * How much a win, a loss and a draw move our skill rating, measured from the hourly snapshots
   * (rating change = a x wins + b x losses + c x draws, least squares). EA doesn't publish the formula:
   * it also depends on the opponent, the margin and playoff vs league, so this is our own average.
   * Returns null until enough matches have been logged.
   */
  function ratingPace(log, club) {
    const steps = log.slice(1).map((s, i) => ({
      r: s.rating - log[i].rating, w: s.w - log[i].w, l: s.l - log[i].l, d: s.d - log[i].d,
    })).filter((x) => x.w >= 0 && x.l >= 0 && x.d >= 0 && x.w + x.l + x.d > 0);
    const wins = steps.reduce((s, x) => s + x.w, 0);
    if (wins < MIN_WINS_FOR_PACE || steps.length < MIN_INTERVALS_FOR_PACE) return { measuring: true, wins, since: log[0]?.t || null };
    const X = steps.map((x) => [x.w, x.l, x.d]);
    const XtX = [0, 1, 2].map((i) => [0, 1, 2].map((j) => X.reduce((s, row) => s + row[i] * row[j], 0)));
    const Xty = [0, 1, 2].map((i) => X.reduce((s, row, k) => s + row[i] * steps[k].r, 0));
    /* With no draws logged the draw column is all zero: solve for wins and losses only. */
    const coef = solve3(XtX, Xty) || (() => {
      const det = XtX[0][0] * XtX[1][1] - XtX[0][1] * XtX[1][0];
      if (Math.abs(det) < 1e-9) return null;
      return [(Xty[0] * XtX[1][1] - XtX[0][1] * Xty[1]) / det, (XtX[0][0] * Xty[1] - XtX[1][0] * Xty[0]) / det, 0];
    })();
    if (!coef || coef[0] <= 0) return { measuring: true, wins, since: log[0]?.t || null };
    /* The pace is this season's mix of wins, losses and draws (owner, 2026-12-17): the club's all-time mix was
       kinder than this season and gave a too-optimistic number of matches. Before a season has games, all-time. */
    const s = club.season || {};
    const sw = num(s.wins), sl = num(s.losses), sd = num(s.ties);
    const mix = sw + sl + sd > 0 ? [sw, sl, sd] : [club.wins, club.losses, club.ties];
    const games = mix[0] + mix[1] + mix[2];
    const perMatch = games ? (mix[0] * coef[0] + mix[1] * coef[1] + mix[2] * coef[2]) / games : 0;
    return { measuring: false, perWin: coef[0], perLoss: coef[1], perDraw: coef[2], perMatch, winsLogged: wins };
  }

  window.HB = Object.assign(window.HB, { SUM_KEYS,
    regionCode, buildStandings, ratingPace,
    MATCH_TYPES, buildMatches, seasonOf, seasonInfo, seasonScope, seasonScoped, renderSeasonBars, aggregateRecent, buildSquad, buildClub,
  });
})();
