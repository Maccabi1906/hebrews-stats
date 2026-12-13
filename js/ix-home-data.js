/*
 * Overview dashboard ("סקירה"), data layer. Classic script, ported from demo3/data.js.
 * window.IXHomeData.compute() returns the dashboard model from the same data and helpers as the rest of the site
 * (js/model.js, js/performance.js, js/util.js). Nothing here touches the DOM and nothing is invented: every number is
 * computed from data/hebrews.js, coach text comes from data/summaries.js. Our rating ("הדירוג שלנו", 1-10) is computed
 * only from league and playoff matches; friendlies are left out.
 */
(function () {
  'use strict';
  const WINDOW = 10;           /* the KPI period: the last 10 league and playoff matches, against the 10 before them */
  const FORM_GAMES = 5;        /* "form" = average rating over a player's last 5 matches */
  const PRIOR_GAMES = 5;       /* players with few matches are pulled toward the team average when ranking (CLAUDE.md) */
  const ALERT_MIN_HISTORY = 4; /* an outlier needs at least 4 earlier matches of the same player */

  const round1 = (n) => Math.round(n * 10) / 10;
  const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  const sd = (xs) => {
    const m = avg(xs);
    return xs.length > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)) : 0;
  };
  const pctOf = (a, b) => (b ? Math.round((a / b) * 100) : null);
  const avatarUrl = (tag) => {
    const m = /src="([^"]+)"/.exec(window.HB.avatarHtml(tag) || '');
    return m ? m[1] : null;
  };
  const DAY_FMT = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const dayLabel = (key) => DAY_FMT.format(new Date(`${key}T12:00:00Z`));
  const TIME_FMT = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
  const SHORT_FMT = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });
  const typeLabel = (key) => (window.HB.MATCH_TYPES.find((t) => t.key === key) || {}).label || '';

  function compute() {
    const HB = window.HB;
    const SUMS = window.HEBREWS_SUMMARIES || {};
    const data = window.HEBREWS_DATA;
    if (!data || !data.clubId) return { empty: true };
    const club = HB.buildClub(data);
    const all = HB.buildMatches(data);                 /* newest first */
    const squad = HB.buildSquad(data, HB.aggregateRecent(all));
    HB.setDisplayNames(squad);
    const comp = HB.competitive(all);                  /* league + playoff, newest first */
    const nameOf = (tag) => (squad.find((p) => p.tag === tag) || {}).proName || HB.displayName(tag);
    const matchSums = SUMS.matches || {};

    /* ---- every match, with our players' ratings in it ---- */
    const matches = all.map((m) => {
      const counts = m.type !== 'friendly';
      const players = m.ourPlayers.map((line) => {
        const rating = counts ? HB.toRating(HB.performanceIndex(line, m).score) : null;
        return {
          tag: line.name, name: nameOf(line.name), callName: HB.CALL_NAMES[line.name] || null,
          pos: HB.posLabel(line.pos), rating, goals: line.goals, assists: line.assists, shots: line.shots,
          minutes: Math.round((line.secondsPlayed || 0) / 60), avatar: avatarUrl(line.name),
        };
      }).sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || b.goals - a.goals);
      const rated = players.filter((p) => p.rating !== null);
      const s = matchSums[m.id] || null;
      const st = m.opponent.strength;
      return {
        id: String(m.id), ts: m.timestamp, day: m.day, dayLabel: dayLabel(m.day),
        time: TIME_FMT.format(new Date(m.timestamp * 1000)), short: SHORT_FMT.format(new Date(m.timestamp * 1000)),
        date: HB.formatDate(m.timestamp),
        type: m.type, typeLabel: typeLabel(m.type), competitive: counts,
        result: m.result, resultLabel: HB.RESULT_LABEL[m.result], gf: m.gf, ga: m.ga,
        opponent: m.opponent.name,
        oppStrength: st ? { skillRating: st.skillRating, ourSkillRating: st.ourSkillRating, gap: st.gap, division: st.division ? HB.divisionLabel(st.division) : null } : null,
        us: m.ourPlayers.length, them: m.oppPlayers.length,
        shots: m.ourTotals.shots, oppShots: m.oppTotals.shots,
        conversion: pctOf(m.gf, m.ourTotals.shots), oppConversion: pctOf(m.ga, m.oppTotals.shots),
        teamRating: rated.length ? round1(avg(rated.map((p) => p.rating))) : null,
        players,
        coach: s ? { headline: s.headline || '', why: s.why || '', keep: s.keep || '', fix: s.fix || '' } : null,
      };
    });
    const compRows = matches.filter((m) => m.competitive);   /* newest first */

    /* ---- KPIs: last 10 league/playoff matches vs the 10 before them ---- */
    const last = compRows.slice(0, WINDOW);
    const prev = compRows.slice(WINDOW, WINDOW * 2);
    const rec = (list) => ({
      n: list.length,
      w: list.filter((m) => m.result === 'W').length,
      d: list.filter((m) => m.result === 'D').length,
      l: list.filter((m) => m.result === 'L').length,
      gf: list.reduce((s, m) => s + m.gf, 0),
      ga: list.reduce((s, m) => s + m.ga, 0),
      shots: list.reduce((s, m) => s + m.shots, 0),
    });
    const L = rec(last);
    const P = rec(prev);
    const winRate = (r) => (r.n ? Math.round((r.w / r.n) * 100) : null);
    const gpm = (r) => (r.n ? round1(r.gf / r.n) : null);
    const conv = (r) => pctOf(r.gf, r.shots);
    const delta = (a, b) => (a === null || b === null ? null : round1(a - b));
    const oldestFirst = [...compRows].reverse();
    /* Rolling 5-match win rate along the last 20 league/playoff matches, for the win-rate sparkline. */
    const rolling = (list, k, fn) => list.map((_, i) => (i + 1 >= k ? fn(list.slice(i + 1 - k, i + 1)) : null)).filter((v) => v !== null);
    const spark20 = oldestFirst.slice(-WINDOW * 2);
    const log = (data.ratingLog || []).filter((x) => x.rating > 0);
    const kpi = {
      period: { n: L.n, prevN: P.n, label: `${L.n} משחקי הליגה והפלייאוף האחרונים`, prevLabel: `${P.n} המשחקים שלפניהם` },
      winRate: {
        value: winRate(L), prev: winRate(P), delta: delta(winRate(L), winRate(P)),
        spark: rolling(spark20, 5, (xs) => Math.round((xs.filter((m) => m.result === 'W').length / xs.length) * 100)),
      },
      record: { w: L.w, d: L.d, l: L.l, n: L.n, prev: { w: P.w, d: P.d, l: P.l, n: P.n }, results: [...last].reverse().map((m) => m.result) },
      goals: {
        value: gpm(L), prev: gpm(P), delta: delta(gpm(L), gpm(P)), gf: L.gf, ga: L.ga,
        againstValue: gpm({ n: L.n, gf: L.ga }),
        spark: [...last].reverse().map((m) => m.gf),
      },
      conversion: {
        value: conv(L), prev: conv(P), delta: delta(conv(L), conv(P)), goals: L.gf, shots: L.shots,
        spark: [...last].reverse().map((m) => m.conversion).filter((v) => v !== null),
      },
      ea: {
        skillRating: club.skillRating,
        division: HB.divisionLabel(HB.num(club.season?.currentDivision)),
        change: log.length > 1 ? log[log.length - 1].rating - log[0].rating : null,
        since: log.length > 1 ? HB.formatDate(log[0].t) : null,
        spark: log.map((x) => x.rating),
      },
    };

    /* ---- trend: per league/playoff match, oldest first ---- */
    const trend = oldestFirst.map((m, i) => ({
      id: m.id, n: i + 1, label: `${m.short} ${m.time}`, date: m.date, rating: m.teamRating, gf: m.gf, ga: m.ga,
      result: m.result, resultLabel: m.resultLabel, opponent: m.opponent, us: m.us, them: m.them,
    }));

    /* ---- players: league/playoff rows from performance.js ---- */
    const rows = HB.playerPeriod(HB.competitive(all));
    const totalGames = rows.reduce((s, r) => s + r.games, 0);
    const teamAvgIndex = totalGames ? rows.reduce((s, r) => s + r.index * r.games, 0) / totalGames : 0;
    const perPlayer = new Map();
    compRows.forEach((m) => m.players.forEach((p) => {
      perPlayer.set(p.tag, [...(perPlayer.get(p.tag) || []), { rating: p.rating, goals: p.goals, assists: p.assists, match: m }]);
    }));
    const players = rows.map((r) => {
      const hist = perPlayer.get(r.name) || []; /* newest first */
      const recent = hist.slice(0, FORM_GAMES).map((h) => h.rating);
      const sq = squad.find((p) => p.tag === r.name);
      return {
        tag: r.name, name: nameOf(r.name), callName: HB.CALL_NAMES[r.name] || null,
        pos: HB.posLabel(r.pos), avatar: avatarUrl(r.name), games: r.games,
        rating: HB.toRating(r.index),
        /* ranking key: average index pulled toward the team average by 5 matches, so few games can't top the list */
        weighted: HB.toRating((r.index * r.games + PRIOR_GAMES * teamAvgIndex) / (r.games + PRIOR_GAMES)),
        form: recent.length ? round1(avg(recent)) : null, formGames: recent.length,
        goals: r.totals.goals, assists: r.totals.assists, shots: r.totals.shots,
        conversion: r.efficiency.shotConversion,
        spark: [...hist].reverse().map((h) => h.rating),
        eaOverall: sq ? sq.overall : null,
      };
    }).sort((a, b) => b.weighted - a.weighted || b.games - a.games);

    /* ---- alerts: true outliers only, each with its numbers ---- */
    const alerts = [];
    players.forEach((p) => {
      const hist = perPlayer.get(p.tag) || [];
      if (hist.length < ALERT_MIN_HISTORY + 1) return;
      const [latest, ...before] = hist;
      if (latest.match.day !== compRows[0].day) return; /* only about the newest match day, so an alert is never stale */
      const base = before.map((h) => h.rating);
      const mean = avg(base);
      const spread = sd(base);
      const diff = latest.rating - mean;
      if (Math.abs(diff) >= Math.max(1.2, 1.5 * spread)) {
        alerts.push({
          kind: diff > 0 ? 'good' : 'warn', code: diff > 0 ? 'ABOVE BASELINE' : 'BELOW BASELINE', metric: `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)}`, tag: p.tag, matchId: latest.match.id,
          title: `${p.name}: ${diff > 0 ? 'מעל' : 'מתחת'} לממוצע שלו`,
          text: `במשחק האחרון שלו (${latest.match.resultLabel} ${latest.match.gf}–${latest.match.ga} מול ${latest.match.opponent}) קיבל ${latest.rating.toFixed(1)} בדירוג שלנו, מול ממוצע אישי של ${mean.toFixed(1)} ב-${before.length} המשחקים שלפניו.`,
          size: Math.abs(diff),
        });
      }
      const goalsBefore = before.map((h) => h.goals);
      const gMean = avg(goalsBefore);
      if (latest.goals >= 3 && latest.goals >= gMean + 2 * Math.max(sd(goalsBefore), 0.75)) {
        alerts.push({
          kind: 'good', code: 'SCORING SPIKE', metric: `${latest.goals}`, tag: p.tag, matchId: latest.match.id,
          title: `${p.name}: ${latest.goals} שערים במשחק אחד`,
          text: `כבש ${latest.goals} שערים במשחק האחרון שלו, מול ממוצע של ${gMean.toFixed(1)} שערים למשחק ב-${before.length} המשחקים שלפניו.`,
          size: latest.goals - gMean,
        });
      }
    });
    /* Team: a streak of 3 or more equal results in a row, counted from the newest league/playoff match. */
    if (compRows.length) {
      const r0 = compRows[0].result;
      let k = 0;
      while (k < compRows.length && compRows[k].result === r0) k += 1;
      if (k >= 3 && r0 !== 'D') {
        alerts.push({
          kind: r0 === 'W' ? 'good' : 'warn', code: r0 === 'W' ? 'WIN STREAK' : 'LOSING STREAK', metric: `${k}`, tag: null, matchId: compRows[0].id,
          title: r0 === 'W' ? `רצף של ${k} ניצחונות` : `רצף של ${k} הפסדים`,
          text: `${k} משחקי הליגה והפלייאוף האחרונים הסתיימו ב${r0 === 'W' ? 'ניצחון' : 'הפסד'}.`,
          size: k,
        });
      }
    }
    /* Team: ניצול מצבים in the last 10 against the 10 before, only when it moved by 10 points or more. */
    if (kpi.conversion.delta !== null && Math.abs(kpi.conversion.delta) >= 10 && P.n >= 5) {
      const up = kpi.conversion.delta > 0;
      alerts.push({
        kind: up ? 'good' : 'warn', code: 'FINISHING', metric: `${up ? '+' : '−'}${Math.abs(kpi.conversion.delta)}%`, tag: null, matchId: null,
        title: `ניצול מצבים ${up ? 'עלה' : 'ירד'}`,
        text: `${kpi.conversion.value}% (${L.gf} שערים מתוך ${L.shots} בעיטות) ב-${L.n} המשחקים האחרונים, מול ${kpi.conversion.prev}% (${P.gf} מתוך ${P.shots}) ב-${P.n} שלפניהם.`,
        size: Math.abs(kpi.conversion.delta) / 10,
      });
    }
    alerts.sort((a, b) => b.size - a.size);

    /* ---- coach insight: the newest day summary, else the newest match summary ---- */
    const days = SUMS.days || {};
    const dayKey = Object.keys(days).sort().pop();
    let insight = null;
    const steps = (s) => [
      s.body ? { label: 'הסיפור', code: 'READ', text: s.body } : null,
      s.keep ? { label: 'לשמר', code: 'KEEP', text: s.keep, kind: 'good' } : null,
      s.fix ? { label: 'לתקן', code: 'FIX', text: s.fix, kind: 'warn' } : null,
    ].filter(Boolean);
    if (dayKey) {
      const d = days[dayKey];
      insight = { source: `סיכום יום · ${dayLabel(dayKey)}`, headline: d.headline || '', steps: steps({ body: d.team, keep: d.keep, fix: d.fix }) };
    } else {
      const m = matches.find((x) => x.coach);
      if (m) insight = { source: `סיכום משחק · ${m.date}`, headline: m.coach.headline, steps: steps({ body: m.coach.why, keep: m.coach.keep, fix: m.coach.fix }) };
    }
    if (insight) {
      insight.tag = insight.steps.some((s) => s.code === 'FIX') ? { label: 'לתקן', code: 'TACTICAL ATTENTION', kind: 'warn' } : { label: 'לשמר', code: 'KEEP', kind: 'good' };
    }
    const coach = { name: HB.COACH.name, avatar: HB.COACH.avatar, byline: `${HB.COACH.name} · נכתב על ידי Claude בדמות המאמן` };

    /* ---- standout of the newest match day (performance.js rules) ---- */
    let standout = null;
    const latestDay = compRows[0]?.day;
    if (latestDay) {
      const dayMatches = HB.competitive(all).filter((m) => m.day === latestDay);
      const award = HB.buildAwards(dayMatches).days[0];
      if (award?.winner) {
        const w = award.winner;
        standout = {
          day: award.key, dayLabel: dayLabel(award.key), tag: w.name, name: nameOf(w.name), callName: HB.CALL_NAMES[w.name] || null,
          pos: HB.posLabel(w.pos), avatar: avatarUrl(w.name), rating: HB.toRating(w.index), matches: award.matches, wins: w.wins,
          stats: [
            { label: 'שערים ביום', value: w.totals.goals },
            { label: 'בישולים ביום', value: w.totals.assists },
            { label: 'כדורי עומק ביום', value: w.totals.throughBalls },
          ],
          praise: (SUMS.standouts || {})[`day:${award.key}`]?.praise || '',
        };
      } else if (award) {
        standout = {
          day: award.key, dayLabel: dayLabel(award.key), none: true,
          text: award.reason === 'few-matches'
            ? `שיחקנו ${award.matches} משחקי ליגה ופלייאוף. מצטיין היום נבחר רק ביום עם ${award.minMatches} משחקים ומעלה.`
            : `אף שחקן לא שיחק בכל ${award.matches} המשחקים, ומצטיין היום חייב לשחק בכולם.`,
        };
      }
    }

    const fetchedTs = club.fetchedAt ? Date.parse(club.fetchedAt) / 1000 : null;
    return {
      club: { name: club.name, clubId: club.clubId, skillRating: club.skillRating, division: kpi.ea.division,
        stadium: club.stadium || '', wins: club.wins, ties: club.ties, losses: club.losses, games: club.games },
      fetchedAt: club.fetchedAt || null, fetchedTs, fetchedText: fetchedTs ? HB.formatDate(fetchedTs) : null,
      counts: { all: all.length, competitive: compRows.length, friendly: all.length - compRows.length },
      kpi, trend, matches, players, alerts, insight, coach, standout,
    };
  }

  window.IXHomeData = {
    compute() {
      try {
        return compute();
      } catch (err) {
        if (window.console) console.warn('ix-home: data failed', err);
        return { empty: true, error: String((err && err.message) || err) };
      }
    },
  };
})();
