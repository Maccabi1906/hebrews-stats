/* "מצטיינים": daily and weekly standouts by our performance index, the ranking behind them, and the Claude summary per 10 matches. */
(function () {
  'use strict';
  const { esc, fmt, $, PERF_GROUPS, PERF_WEIGHTS, PERF_BONUS, toRating, POINTS_TO_RATING } = window.HB;
  const { POINTS_FOR_MAX: RATING_MAX } = window.HB.RATING_SCALE;
  const ratingText = (n) => toRating(n).toLocaleString('he-IL', { minimumFractionDigits: 1 });

  const MONTHS_FMT = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const dayLabel = (key) => MONTHS_FMT.format(new Date(`${key}T12:00:00Z`));
  const weekLabel = (key) => {
    const end = new Date(`${key}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 6);
    return `${dayLabel(key)} – ${MONTHS_FMT.format(end)}`;
  };
  const DEC = new Intl.NumberFormat('he-IL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const dec = (n) => DEC.format(n);
  const signed = (n) => (n === 0 ? '0' : `${n > 0 ? '+' : '−'}${dec(Math.abs(n))}`);
  const pctText = (v) => (v === null || v === undefined ? '—' : `${v}%`);

  function nameOf(squad, tag) {
    const p = squad.find((s) => s.tag === tag);
    return p ? p.proName : tag;
  }

  /* scope ("day:<key>" or "week:<key>") opens the profile on that period only, from a standout card. */
  function playerBtn(squad, tag, scope = '') {
    return `<button class="link-btn" type="button" data-player="${esc(tag)}"${scope ? ` data-scope="${esc(scope)}"` : ''}><bdi>${esc(nameOf(squad, tag))}</bdi></button>`;
  }

  /* What each part of the index counts, shown under the chips so none of them needs explaining in chat. */
  const PART_INFO = {
    attack: 'שערים, בישולים, בעיטות ועקיפות שחקן. בעיטה שלא הפכה לשער מורידה קצת.',
    passing: 'מסירות מוצלחות (קדימה שוות יותר מאחורה ולצד), כדורי עומק והגבהות. מסירה שנכשלה מורידה.',
    defense: 'תיקולים מוצלחים, חטיפות וזכיות בכדור.',
    possession: 'איבודי כדור. איבוד בשליש ההגנה מוריד הכי הרבה ואיבוד בשליש ההתקפה הכי מעט. קשר שיוצר הרבה מצבים לא נענש על חלק קטן מהאיבודים באמצע ובהתקפה.',
    discipline: 'עבירות וכרטיסים: כל עבירה, כרטיס צהוב, כרטיס אדום ופנדל שספגנו מורידים מהדירוג.',
    position: 'יציאות מהעמדה שהמשחק סימן, אבל מוריד רק העודף: מעל מה שחבריך עשו באותו משחק ומעל מה שההגנה שלך מחייבת (תיקולים וחטיפות מוציאים מהעמדה). נספר רק כשהקבוצות שוות בערך. כשיש לנו 2 שחקנים או יותר פחות מהיריבה, יציאה מהעמדה היא טבעית ולא מורידה.',
    opponent: 'כמה קשה היה המשחק לפי חוזק היריבה (דירוג הכישורים של EA, שלהם מול שלנו): משחק טוב מול קבוצה חזקה שווה יותר, ומול קבוצה חלשה פחות. אותו דבר לכל השחקנים במשחק.',
    scale: 'הדירוג עובר מנקודות לציון בעקומה ולא בקו ישר: משחק חריג לטובה או לרעה לא קופץ ל-10 או נופל ל-1, והסדר בין השחקנים לא משתנה. הסעיף הזה הוא כמה העקומה הוסיפה או הורידה.',
    team: 'ניצחון או תיקו, ושער נקי לשחקני הגנה ושוער.',
  };

  /* The parts of the index in rating units: 1 + the parts (+ the games adjustment for a week) is the rating. */
  const inRating = (points) => Math.round(points * POINTS_TO_RATING * 10) / 10;

  function partsBar(parts, adjustment = 0, positiveOnly = false) {
    const adjust = inRating(adjustment);
    const every = [...PERF_GROUPS.map((g) => ({ label: g.label, value: inRating(parts[g.key]), info: PART_INFO[g.key] })),
      ...(Math.abs(adjust) >= 0.05 ? [{ label: 'התאמה לכמות המשחקים', value: adjust, info: 'מי ששיחק פחות משחקים מקבל דירוג קרוב יותר לממוצע הקבוצה, כדי שמשחק טוב אחד לא יכריע.' }] : [])];
    /* A standout card shows only what added to the rating; the full breakdown, with the deductions, is in the table below. */
    const all = positiveOnly ? every.filter((c) => c.value > 0) : every;
    const chips = all.map((c) => `<li class="${c.value < 0 ? 'neg' : ''}" data-tip="${esc(c.info)}" tabindex="0">
      <span>${c.label}</span><b><bdi>${signed(c.value)}</bdi></b></li>`).join('');
    const help = all.map((c) => `<li><b>${c.label}</b> ${esc(c.info)}</li>`).join('');
    return `<p class="aw-parts-h">${positiveOnly ? 'מה הוסיף לדירוג שלו. הפירוט המלא, כולל מה שהוריד, בטבלה למטה.' : 'כך הדירוג מורכב: מתחילים מ-1 ומוסיפים או מורידים לפי כל סעיף.'}</p>
      <ul class="aw-parts">${chips}</ul>
      <details class="aw-parts-help"><summary>מה כל סעיף אומר</summary><ul>${help}</ul></details>`;
  }

  /*
   * The four facts a standout card shows: where the winner is furthest above the other players, so the card shows what he
   * excelled at (goals and assists, finishing, passing, through balls, defending) and never a weakness like losses.
   */
  function strengthFacts(w, rows) {
    const per = (r, f) => (r.games ? f(r) / r.games : 0);
    const t = (r) => r.totals;
    const candidates = [
      { label: 'שערים ובישולים', own: per(w, (r) => t(r).goals + t(r).assists), of: (r) => per(r, (x) => t(x).goals + t(x).assists), show: `${fmt(t(w).goals)} ש׳, ${fmt(t(w).assists)} ב׳` },
      { label: 'ניצול מצבים', own: w.efficiency.shotConversion, of: (r) => r.efficiency.shotConversion, show: pctText(w.efficiency.shotConversion) },
      { label: 'דיוק מסירות', own: w.efficiency.passAccuracy, of: (r) => r.efficiency.passAccuracy, show: pctText(w.efficiency.passAccuracy) },
      { label: 'כדורי עומק', own: per(w, (r) => t(r).throughBalls), of: (r) => per(r, (x) => t(x).throughBalls), show: fmt(t(w).throughBalls) },
      { label: 'תיקולים וחטיפות', own: per(w, (r) => t(r).tacklesWon + t(r).interceptions), of: (r) => per(r, (x) => t(x).tacklesWon + t(x).interceptions), show: fmt(t(w).tacklesWon + t(w).interceptions) },
      { label: 'זכיות בכדור', own: per(w, (r) => t(r).possessionWon), of: (r) => per(r, (x) => t(x).possessionWon), show: fmt(t(w).possessionWon) },
    ].filter((c) => c.own !== null && c.own !== undefined);
    const lead = (c) => {
      const others = rows.filter((r) => r.name !== w.name).map(c.of).filter((v) => v !== null && v !== undefined);
      const mean = others.length ? others.reduce((a, b) => a + b, 0) / others.length : 0;
      return (c.own - mean) / Math.max(Math.abs(mean), 1);
    };
    return candidates.map((c) => ({ c, lead: lead(c) })).sort((a, b) => b.lead - a.lead).slice(0, 4).map(({ c }) => [c.label, c.show]);
  }

  function winnerCard(kind, period, squad, summary) {
    const title = kind === 'day' ? 'מצטיין היום' : 'מצטיין השבוע';
    if (!period) {
      return `<article class="aw-card aw-empty"><h3>${title}</h3><p>עוד אין משחקים בתקופה הזו.</p></article>`;
    }
    if (!period.winner) {
      const why = period.reason === 'few-matches'
        ? `שיחקנו ${fmt(period.matches)} משחקים. מצטיין יומי נבחר רק ביום עם ${fmt(period.minMatches)} משחקים ומעלה.`
        : `אף שחקן לא שיחק בכל ${fmt(period.matches)} המשחקים, ומצטיין יומי חייב לשחק בכולם.`;
      return `<article class="aw-card aw-empty"><h3>${title}</h3><p><b>לא היה מצטיין</b> ב-${esc(dayLabel(period.key))}.</p><p class="aw-small">${why}</p></article>`;
    }
    const w = period.winner;
    const e = w.efficiency;
    const line = summary?.players?.find((p) => p.name === w.name);
    const when = kind === 'day' ? dayLabel(period.key) : weekLabel(period.key);
    const score = kind === 'week' ? w.weighted : w.index;
    const rule = kind === 'day'
      ? `שיחק בכל ${fmt(period.matches)} המשחקים של היום, ${fmt(w.wins)} ניצחונות.`
      : `שיחק ב-${fmt(w.games)} מתוך ${fmt(period.matches)} משחקי השבוע, ${fmt(w.wins)} ניצחונות. הדירוג הממוצע שלו במשחקים ששיחק הוא ${ratingText(w.index)}. הדירוג של השבוע מקרב מי ששיחק פחות משחקים לממוצע הקבוצה (${ratingText(period.teamAvg)}), כדי שמשחק טוב אחד לא יכריע.`;
    return `<article class="aw-card aw-${kind}">
      <header>
        <h3>${kind === 'day' ? 'מצטיין היום' : 'מצטיין השבוע'}</h3>
        <p>${esc(when)}, ${fmt(period.matches)} משחקים</p>
      </header>
      <div class="aw-main">
        <div class="aw-name">${window.HB.avatarHtml(w.name, 'aw-avatar')}${playerBtn(squad, w.name, `${kind}:${period.key}`)}</div>
        <div class="aw-score" data-tip="דירוג הביצוע מ-1 עד 10${kind === 'week' ? ', מותאם לכמות המשחקים' : ''}"><b>${ratingText(score)}</b><span>דירוג מתוך 10</span></div>
      </div>
      <dl class="aw-facts">
        ${strengthFacts(w, period.rows).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}
      </dl>
      ${partsBar(w.parts, kind === 'week' ? w.weighted - w.index : 0, true)}
      ${line ? `<p class="aw-quote">${esc(line.strength)}</p>` : ''}
      <p class="aw-small">${rule}</p>
    </article>`;
  }

  /* The ranking as a short list: rank, avatar, name, rating. Tapping a player opens what makes up his rating and a few numbers. */
  function rankingTable(period, squad) {
    const isWeek = period.rule === 'week';
    const items = period.rows.map((r, i) => {
      const adjust = isWeek ? inRating(r.weighted - r.index) : 0;
      const chips = [...PERF_GROUPS.map((g) => ({ label: g.label, v: inRating(r.parts[g.key] || 0), info: PART_INFO[g.key] })),
        ...(isWeek && Math.abs(adjust) >= 0.05 ? [{ label: 'התאמה לכמות משחקים', v: adjust, info: 'מי ששיחק פחות משחקים מקבל דירוג קרוב יותר לממוצע הקבוצה.' }] : [])]
        .filter((c) => Math.abs(c.v) >= 0.05)
        .map((c) => `<li class="${c.v < 0 ? 'neg' : ''}" data-tip="${esc(c.info || '')}" tabindex="0"><span>${c.label}</span><b><bdi>${signed(c.v)}</bdi></b></li>`).join('');
      const e = r.efficiency;
      return `<li class="aw-item${r === period.winner ? ' is-top' : ''}" data-name="${esc(r.name)}">
        <details>
          <summary>
            <span class="aw-rank-n">${fmt(i + 1)}</span>
            ${window.HB.avatarHtml(r.name, 'aw-item-av')}
            <span class="aw-item-name"><bdi>${esc(nameOf(squad, r.name))}</bdi><small>${fmt(r.games)} משחקים</small></span>
            <b class="aw-item-rating">${ratingText(isWeek ? r.weighted : r.index)}</b>
          </summary>
          <div class="aw-item-body">
            <p class="aw-item-h">מה הוסיף ומה הוריד מהדירוג</p>
            <ul class="aw-parts">${chips}</ul>
            <dl class="aw-item-stats">
              <div><dt>ניצול מצבים</dt><dd>${pctText(e.shotConversion)}</dd></div>
              <div><dt>דיוק מסירות</dt><dd>${pctText(e.passAccuracy)}</dd></div>
              <div><dt>איבודים למשחק</dt><dd>${e.lossesPerMatch === null ? '—' : dec(e.lossesPerMatch)}</dd></div>
            </dl>
            ${playerBtn(squad, r.name).replace('<bdi>', '<bdi>לפרופיל המלא של ').replace('</bdi>', '</bdi>')}
          </div>
        </details>
      </li>`;
    }).join('');
    return `<ol class="aw-list">${items}</ol>`;
  }

  function pointList(cls, title, items) {
    if (!items.length) return '';
    return `<div class="aw-points ${cls}"><h5>${title}</h5><ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
  }

  /* Weekly report only: what the team did well, what to fix, and next week's targets. */
  function teamPoints(summary) {
    const t = summary.teamPoints;
    if (!t) return '';
    return `<div class="aw-team-points">${pointList('aw-plus', 'מה עבד השבוע', t.good ?? [])}${pointList('aw-minus', 'מה צריך לתקן', t.improve ?? [])}${pointList('aw-focus', 'יעדים לשבוע הבא', t.goals ?? [])}${pointList('aw-unusual', 'משחק חריג בנתונים', summary.exceptions ?? [])}</div>`;
  }

  /* Weekly report only: the coach's game plan for next week. */
  function gamePlan(summary) {
    const g = summary.gamePlan;
    if (!g) return '';
    return `<section class="aw-plan"><h4>תוכנית המשחק לשבוע הבא</h4><p class="aw-plan-idea">${esc(g.idea)}</p>
      <div class="aw-plan-cols">${pointList('aw-plus', 'כשהכדור אצלנו', g.withBall ?? [])}${pointList('aw-minus', 'כשהכדור אצלם', g.withoutBall ?? [])}</div></section>`;
  }

  /* Weekly report only: one line per match. */
  function matchLessons(summary) {
    if (!summary.matchLessons?.length) return '';
    return `<details class="aw-lessons"><summary>מה למדנו מכל משחק (${fmt(summary.matchLessons.length)})</summary><ul>${summary.matchLessons.map((m) =>
      `<li><b><bdi>${esc(m.opponent)}</bdi> <bdi dir="ltr">${esc(m.result)}</bdi></b> ${esc(m.lesson)}</li>`).join('')}</ul></details>`;
  }

  /* Weekly report: who we are as a team, built up over time from the team memory. */
  /* Weekly report: recommended positions and how we build our play, from the sample so far. */
  function lineup(summary) {
    const l = summary.lineup;
    if (!l) return '';
    const rows = (l.positions || []).map((p) => `<li><b><bdi>${esc(window.HB.displayName(p.name))}</bdi></b> <span class="aw-pos">${esc(p.position)}</span> ${esc(p.why)}</li>`).join('');
    return `<section class="aw-identity" aria-label="הרכב ובניית משחק">
      <h4>עמדות ובניית המשחק</h4>
      ${l.buildUp ? `<p>${esc(l.buildUp)}</p>` : ''}
      ${rows ? `<ul class="aw-lineup">${rows}</ul>` : ''}
      ${l.sample ? `<p class="aw-small">${esc(l.sample)}</p>` : ''}
    </section>`;
  }

  function teamIdentity(summary) {
    const t = summary.teamIdentity;
    if (!t) return '';
    const line = (title, text) => (text ? `<p><b>${title}</b> ${esc(text)}</p>` : '');
    return `<section class="aw-identity" aria-label="הזהות של הקבוצה">
      <h4>מי אנחנו כקבוצה</h4>
      ${line('מה השתנה:', t.changed)}
      ${pointList('aw-plus', 'החוזקות שלנו', t.strengths || [])}
      ${pointList('aw-minus', 'הבעיות שחוזרות', t.problems || [])}
      ${line('כשאנחנו מנצחים:', t.winsLookLike)}
      ${line('כשאנחנו מפסידים:', t.lossesLookLike)}
      ${line('תלות:', t.dependency)}
      ${line('הדבר הכי חשוב לעבוד עליו:', t.mainFocus)}
    </section>`;
  }

  function summaryBlock(summary, squad, label, note) {
    if (!summary) {
      return `<p class="aw-nosum">${esc(label)}. ${note}</p>`;
    }
    return `<div class="aw-summary">
      ${window.HB.coachByline()}
      <h3>${esc(summary.headline)}</h3>
      ${summary.from ? `<p class="aw-small">דוח שבועי של המאמן: ראשון עד חמישי, ${fmt(summary.games)} משחקים.</p>` : ''}
      <p class="aw-team">${esc(summary.team)}</p>
      ${teamIdentity(summary)}
      ${lineup(summary)}
      ${summary.keep || summary.fix ? `<div class="ms-keepfix">${summary.keep ? `<p><b>לשמר:</b> ${esc(summary.keep)}</p>` : ''}${summary.fix ? `<p><b>לתקן:</b> ${esc(summary.fix)}</p>` : ''}</div>` : ''}
      ${teamPoints(summary)}
      ${gamePlan(summary)}
      ${matchLessons(summary)}
      <div class="aw-players">${summary.players.map((p) => `<article class="aw-player">
        <h4>${playerBtn(squad, p.name)}</h4>
        <p class="aw-conclusion">${esc(p.conclusion ?? p.summary ?? '')}</p>
        ${p.keyStats?.length ? `<dl class="aw-stats">${p.keyStats.map((k) => `<div><dt>${esc(k.label)}</dt><dd><bdi>${esc(k.value)}</bdi></dd></div>`).join('')}</dl>` : ''}
        ${pointList('aw-plus', 'חוזקות', p.strengths ?? (p.strength ? [p.strength] : []))}
        ${pointList('aw-minus', 'ביקורת', p.critique ?? (p.improve ? [p.improve] : []))}
        ${pointList('aw-focus', 'להמשיך להתמקד', p.focus ?? [])}
        ${p.role ? `<p class="aw-role"><b>התפקיד שלך בשבוע הבא:</b> ${esc(p.role)}</p>` : ''}
      </article>`).join('')}</div>
      <p class="aw-small">${window.HB.coachNote(summary.model)}</p>
    </div>`;
  }

  const GLOSSARY = [
    ['כדור עומק', 'מסירה אל מאחורי קו ההגנה של היריבה. הרבה כדורי עומק פירושם שאנחנו שוברים את ההגנה שלהם, ומעט פירושם שהם עושים לנו את זה.'],
    ['בישול', 'המסירה האחרונה לפני שער.'],
    ['בישול שני', 'המסירה שלפני הבישול.'],
    ['ניצול מצבים', 'כמה בעיטות הפכו לשער.'],
    ['איבוד בשליש ההתקפה', 'כדור שאיבדנו קרוב לשער של היריבה. הוא עוצר מתקפה ומחזיר אותה למשחק.'],
    ['איבוד בשליש ההגנה', 'כדור שאיבדנו קרוב לשער שלנו. הוא מסוכן הכי הרבה, כי היריבה כבר קרובה לשער.'],
    ['חטיפה', 'כדור שלקחנו מהיריבה באמצע מסירה שלה.'],
  ];
  const glossary = `<details class="aw-glossary"><summary>מילון קצר: מה כל מונח אומר</summary><dl>${GLOSSARY.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl></details>`;

  function hallOfFame(awards, squad) {
    const item = (p, label) => (p.winner ? `<li><span>${esc(label)}</span>${playerBtn(squad, p.winner.name)}<b>${ratingText(p.rule === 'week' ? p.winner.weighted : p.winner.index)}</b></li>` : '');
    return `<div class="aw-hall">
      <div><h4>מצטייני היום</h4><ol>${awards.days.slice(0, 14).map((d) => item(d, dayLabel(d.key))).join('')}</ol></div>
      <div><h4>מצטייני השבוע</h4><ol>${awards.weeks.slice(0, 10).map((w) => item(w, weekLabel(w.key))).join('')}</ol></div>
    </div>`;
  }

  const PASS_LABELS = { passFwdOk: 'מסירה מוצלחת קדימה', passBackOk: 'מסירה מוצלחת אחורה', passSideOk: 'מסירה מוצלחת לצד' };

  function formulaBlock() {
    const byGroup = PERF_GROUPS.filter((g) => !['team', 'scale', 'opponent'].includes(g.key)).map((g) => {
      const items = PERF_WEIGHTS.filter(([key, , grp]) => grp === g.key && key !== 'passOk');
      return `<div><h4>${g.label}</h4><ul>${items.map(([key, pts]) => `<li><span>${esc(PASS_LABELS[key] || window.HB.statLabel(key))}</span><b><bdi>${signed(pts)}</bdi></b></li>`).join('')}</ul></div>`;
    }).join('');
    const b = PERF_BONUS;
    /* The biggest movers, with their points read from the real weights so this text can't drift from the calculation. */
    const pts = (key) => PERF_WEIGHTS.find(([k]) => k === key)[1];
    const F = window.HB.RATING_V2.FACTOR; /* the current scale, so these numbers are what a match now adds */
    const row = (label, v) => `<li><span>${label}</span><b><bdi>${signed(inRating(v * F))}</bdi></b></li>`;
    const adds = [['שער', pts('goals')], ['בישול', pts('assists')], ['בישול שני (המסירה שלפני הבישול)', pts('secondAssists')],
      ['תיקול מוצלח', pts('tacklesWon')], ['חטיפה', pts('interceptions')], ['כדור עומק', pts('throughBalls')], ['ניצחון', b.WIN_BONUS]];
    const ROLE_NAME = { forward: 'חלוץ', midfielder: 'קשר', defender: 'מגן' };
    const AREA = { attack: 'התקפה', passing: 'מסירות', defense: 'הגנה', possession: 'איבודים' };
    const ROLE_ROWS = Object.entries(ROLE_NAME).map(([r, name]) => `<b>${name}</b>: ${Object.entries(AREA).map(([g, a]) => `${a} ${String(window.HB.RATING_V2.ROLES[r][g]).replace('.', ',')}`).join(', ')}`).join('. ');
    const cuts = [['איבוד כדור בשליש ההגנה', pts('lostDef')], ['איבוד כדור באמצע', pts('lostMid')], ['איבוד כדור בשליש ההתקפה', pts('lostAtt')],
      ['כרטיס אדום', pts('redcards')], ['כרטיס צהוב', pts('yellows')], ['בעיטה שלא הפכה לשער', pts('missedChances')], ['מסירה שנכשלה', pts('passFail')]];
    return `<details class="aw-formula">
      <summary>איך מחושב הדירוג</summary>
      <p class="aw-f-lead">הדירוג מ-1 עד 10 נגזר ממה שעשית על המגרש. כל פעולה מוסיפה לדירוג או מורידה ממנו. במשחק אחד זה הסכום, ובתקופה זה הממוצע למשחק. הציון של EA לא נכנס.</p>
      <div class="aw-f-two">
        <div class="aw-f-up"><h4>מוסיף לדירוג</h4><ul>${adds.map(([l, v]) => row(l, v)).join('')}</ul></div>
        <div class="aw-f-down"><h4>מוריד מהדירוג</h4><ul>${cuts.map(([l, v]) => row(l, v)).join('')}</ul></div>
      </div>
      <p class="aw-f-note">כל מספר הוא כמה הפעולה מוסיפה או מורידה מהדירוג של שחקן במשחק אחד. דריבל מוצלח משפיע רק קצת, כדי שהרבה דריבלים לא יבטלו איבודים. מסירה שנכשלה ובעיטה שלא הפכה לשער מורידות מעט, והראשונה פוגעת פחות מאיבוד.</p>
      <h4 class="aw-f-h">לפי העמדה</h4>
      <p class="aw-f-note">כל שחקן נמדד לפי העמדה שלו במשחק, כי חלוץ לא נמדד על מה שקשר עושה. עמדה נותנת משקל גדול או קטן יותר לתחומים: ${ROLE_ROWS}. מספר גדול מ-1 אומר שהתחום חשוב יותר בעמדה הזו, ומספר קטן מ-1 אומר שהוא פחות. הדירוג גם נמתח מעט כלפי מעלה, כי יצא נמוך מדי גם במשחקים טובים. הדירוג החדש חל על 10 המשחקים שהיו כשהוא נכנס ועל כל משחק אחריהם, ומשחקים ישנים יותר נשארו בשיטה הקודמת.</p>
      <h4 class="aw-f-h">מי נבחר למצטיין</h4>
      <ul class="aw-f-rules">
        <li><b>מצטיין היום:</b> רק ביום שבו שוחקו יותר מ-5 משחקים, ורק מי ששיחק בכולם. אחרת אין מצטיין.</li>
        <li><b>מצטיין השבוע:</b> לפי כל משחקי השבוע. מי ששיחק מעט משחקים מקבל דירוג קרוב יותר לממוצע הקבוצה, כדי שמשחק טוב אחד לא יכריע. מי ששיחק הרבה נמדד לפי עצמו.</li>
        <li><b>כל 10 משחקים:</b> נכנס רק מי ששיחק לפחות חצי מהם.</li>
        <li>יום משחקים נגמר ב-06:00, ושבוע מתחיל ביום ראשון.</li>
      </ul>
      <details class="aw-f-all">
        <summary>כל המשקלים בפירוט (נקודות גולמיות)</summary>
        <p class="aw-f-note">מאחורי הקלעים כל פעולה שווה נקודות גולמיות, והסכום של המשחק מומר לדירוג: 0 נקודות ומטה הוא 1, ${fmt(RATING_MAX)} נקודות ומעלה הוא 10, וביניהן קו ישר, כך שנקודה אחת שווה ${String(POINTS_TO_RATING).replace('.', ',')} בדירוג. למשל 10 נקודות הן ${ratingText(10)}, ו-15 נקודות הן ${ratingText(15)}.</p>
        <div class="aw-weights">${byGroup}
          <div><h4>תוצאה ושער נקי</h4><ul>
            <li><span>ניצחון</span><b><bdi>${signed(b.WIN_BONUS)}</bdi></b></li><li><span>תיקו</span><b><bdi>${signed(b.DRAW_BONUS)}</bdi></b></li>
            <li><span>שער נקי (הגנה ושוער)</span><b><bdi>${signed(b.CLEAN_SHEET_BONUS)}</bdi></b></li><li><span>גול שספג השוער</span><b><bdi>${signed(b.GK_CONCEDED)}</bdi></b></li>
          </ul></div>
        </div>
      </details>
    </details>`;
  }

  /* The coach's player profiles: how he sees each player and the team, from every match so far (rewritten every 15 matches). */
  function renderProfiles(squad) {
    const root = $('#coach-profiles');
    if (!root) return;
    const all = (window.HEBREWS_SUMMARIES || {}).profiles || {};
    const key = Object.keys(all).sort((a, b) => Number(b) - Number(a))[0];
    const pr = key && all[key];
    if (!pr) { root.innerHTML = '<p class="aw-nosum">פרופיל השחקנים של המאמן ייכתב אחרי 15 משחקים, ויתעדכן כל 15 משחקים.</p>'; return; }
    const pts = (title, items, cls) => (items?.length ? `<div class="cp-pts ${cls}"><h5>${title}</h5><ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '');
    const players = (pr.players || []).map((p) => `<article class="cp-player">
        <header>${window.HB.avatarHtml(p.name, 'cp-av')}<div><h4>${playerBtn(squad, p.name)}</h4><span class="aw-pos">${esc(p.position)}</span></div></header>
        <p class="cp-profile">${esc(p.profile)}</p>
        <p class="cp-why">${esc(p.positionWhy)}</p>
        ${pts('חוזקות', p.strengths, 'aw-plus')}${pts('חולשות שחוזרות', p.weaknesses, 'aw-minus')}${pts('להתמקד בעכשיו', p.focus, 'aw-focus')}
      </article>`).join('');
    root.innerHTML = `${window.HB.coachByline()}
      <h3 class="cp-head">${esc(pr.headline)}</h3>
      <p class="aw-small">פרופיל אחרי ${fmt(pr.matches)} משחקים. ${esc(pr.sample || '')}</p>
      ${pts('המסקנות שלי', pr.conclusions, 'cp-conc')}
      <div class="cp-build">
        <div><h5>התקפה</h5><p>${esc(pr.build?.attack || '')}</p></div>
        <div><h5>קישור</h5><p>${esc(pr.build?.midfield || '')}</p></div>
        <div><h5>הגנה</h5><p>${esc(pr.build?.defense || '')}</p></div>
      </div>
      <div class="cp-players">${players}</div>
      <p class="aw-small">${window.HB.coachNote(pr.model, 'מתוך כל המשחקים השמורים')}</p>`;
  }

  function renderAwards(matches, squad) {
    renderProfiles(squad);
    window.HB.__squad = squad;
    const awards = window.HB.buildAwards(matches);
    const store = window.HEBREWS_SUMMARIES || { days: {}, weeks: {} };
    const day = awards.days[0];
    const week = awards.weeks[0];
    $('#awards-cards').innerHTML = winnerCard('day', day, squad) + winnerCard('week', week, squad);

    const blocks = window.HB.buildBlocks(matches);
    const blockSums = store.blocks || {};
    const blockNote = (b) => (b.complete
      ? 'הסיכום המילולי ייכתב בדקות הקרובות.'
      : `עוד ${fmt(window.HB.BLOCK_SIZE - (b.last - b.first + 1))} משחקים והסיכום של הבלוק הזה ייכתב.`);
    const periods = [
      ...blocks.map((b) => ({
        id: `b:${b.key}`, group: 'b', label: `משחקים ${b.first}–${b.last}${b.complete ? '' : ' (בתהליך)'}`,
        period: b, summary: blockSums[b.key], note: blockNote(b),
      })),
      ...awards.days.map((d) => ({ id: `d:${d.key}`, group: 'd', label: `יום ${dayLabel(d.key)}`, period: d, summary: (store.days || {})[d.key], note: 'סיכום היום של המאמן נכתב כשיום המשחקים נגמר (שלוש שעות בלי משחק).' })),
      ...awards.weeks.map((w) => ({
        id: `w:${w.key}`, group: 'w', label: `שבוע ${weekLabel(w.key)}`, period: w, summary: (store.weeks || {})[w.key],
        note: 'הדוח השבועי של המאמן ייכתב ביום חמישי ב-18:00, על המשחקים של ראשון עד חמישי.',
      })),
    ];
    /* Period picker: first the kind (week, 10 matches, day), then the period itself as chips, newest first. */
    const KINDS = [{ g: 'd', label: 'יום' }, { g: 'b', label: '10 משחקים' }].filter((k) => periods.some((p) => p.group === k.g));
    const short = (p) => (p.group === 'w' ? weekLabel(p.period.key) : p.group === 'd' ? dayLabel(p.period.key) : `${fmt(p.period.first)}–${fmt(p.period.last)}${p.period.complete ? '' : ' (בתהליך)'}`);
    const kindRoot = $('#awards-kind'), chipRoot = $('#awards-chips');
    let current = null;
    const show = (id) => {
      const p = periods.find((x) => x.id === id);
      if (!p) return;
      current = p;
      kindRoot.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.kind === p.group)));
      chipRoot.innerHTML = periods.filter((x) => x.group === p.group).map((x) => `<button type="button" class="aw-chip${x.summary ? ' has-sum' : ''}" data-period="${x.id}" aria-pressed="${x.id === p.id}"${x.summary ? ' title="יש דוח מאמן לתקופה הזו"' : ''}>${esc(short(x))}</button>`).join('');
      $('#awards-table').innerHTML = rankingTable(p.period, squad);
      $('#awards-summary').innerHTML = (p.summary ? glossary : '') + summaryBlock(p.summary, squad, p.label, p.note);
      window.HB.freshen($('#awards-table'));
      window.HB.freshen($('#awards-summary'));
    };
    kindRoot.innerHTML = KINDS.map((k) => `<button role="tab" type="button" class="tab" data-kind="${k.g}" aria-selected="false">${k.label}</button>`).join('');
    kindRoot.addEventListener('click', (e) => {
      const b = e.target.closest('[data-kind]');
      if (!b || current?.group === b.dataset.kind) return;
      const list = periods.filter((p) => p.group === b.dataset.kind);
      show((list.find((p) => p.summary) || list[0]).id);
    });
    chipRoot.addEventListener('click', (e) => { const b = e.target.closest('[data-period]'); if (b) show(b.dataset.period); });
    /* Open on the newest week with a report, else the newest 10 matches with a summary, else the newest period. */
    const first = periods.find((p) => p.group === 'd' && p.summary) || periods.find((p) => p.group === 'd') || periods.find((p) => p.group === 'b') || periods[0];
    if (first) show(first.id);
    else $('#awards-table').innerHTML = '<p class="empty">אין עדיין משחקים שמורים.</p>';

    $('#awards-hall').innerHTML = hallOfFame(awards, squad);
    $('#awards-formula').innerHTML = formulaBlock();
  }

  window.HB = Object.assign(window.HB, { renderAwards, summaryBlock: (summary, label, note) => summaryBlock(summary, window.HB.__squad || [], label, note) });
})();
