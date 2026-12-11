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
    return PLAYER_NUMERIC.reduce((acc, k) => ({ ...acc, [k]: num(raw[k]) }), base);
  }

  const SUM_KEYS = [...PLAYER_NUMERIC, ...EVENT_KEYS];

  /** Adds lines key by key; rating becomes the average. */
  function sumLines(lines) {
    const totals = SUM_KEYS.reduce((acc, k) => ({ ...acc, [k]: lines.reduce((s, p) => s + (p[k] || 0), 0) }), {});
    return { ...totals, rating: lines.length ? lines.reduce((s, p) => s + p.rating, 0) / lines.length : 0 };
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
      opponent: { id: oppId, name: opp.details?.name || `מועדון ${oppId}`, crest: opp.details?.customKit?.crestAssetId },
      ourPlayers, oppPlayers,
      ourTotals: sumLines(ourPlayers),
      oppTotals: sumLines(oppPlayers),
      motm: [...ourPlayers, ...oppPlayers].find((p) => p.mom === 1) || null,
    };
  }

  function buildMatches(data) {
    const source = data.history || data.matches || {};
    return MATCH_TYPES.flatMap(({ key }) =>
      (source[key] || []).map((m) => parseMatch(m, String(data.clubId), key)).filter(Boolean),
    ).sort((a, b) => b.timestamp - a.timestamp);
  }

  /** Per-player totals across the stored matches (our club only), plus a match-by-match log. */
  function aggregateRecent(matches) {
    const logs = new Map();
    matches.forEach((m) => {
      m.ourPlayers.forEach((p) => {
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
    };
  }

  window.HB = Object.assign(window.HB, { SUM_KEYS,
    regionCode, buildStandings,
    MATCH_TYPES, buildMatches, aggregateRecent, buildSquad, buildClub,
  });
})();
