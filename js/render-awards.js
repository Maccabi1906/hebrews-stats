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
    attack: 'שערים, בישולים, בישולים שניים, בעיטות למסגרת ודריבלים מוצלחים על שחקן. בעיטה שלא הפכה לשער מורידה קצת, ובעיטה מחוץ למסגרת עוד יותר.',
    passing: 'מסירות מוצלחות (קדימה שוות יותר מאחורה ולצד), כדורי עומק והגבהות. מסירה שנכשלה מורידה.',
    defense: 'תיקולים מוצלחים, חטיפות, זכיות בכדור, הגבהות שנחסמו והצלות. תיקול שנכשל מוריד קצת.',
    possession: 'איבודי כדור. איבוד ליד השער שלנו מוריד הכי הרבה, ואיבוד בהתקפה הכי מעט. מי שמנסה ויוצר מקבל מכסה הוגנת של עד 6 איבודים באמצע ובהתקפה (לפי דריבלים מוצלחים על שחקן, כדורי עומק, בישולים ובישולים שניים, בעיטות למסגרת של חלוץ, ותיקולים וחטיפות של מגן), ובתוכה איבוד עולה חצי. חלוץ שכבש או בישל, עם לפחות 2 דריבלים מוצלחים או 75% מסירות מוצלחות, משלם רק רבע על איבודים באמצע ובהתקפה עד הממוצע של החברים במשחק ועוד 2. מעל המכסה, וליד השער שלנו תמיד, איבוד עולה מחיר מלא. מול יריבה חזקה מאיתנו, האיבודים של חלוץ או קשר נחשבים 10% פחות על כל 100 נקודות שהיא מעלינו בדירוג הכישורים של EA, עד 30% פחות. כשחסרים לנו שני שחקנים או יותר, האיבודים של כולם נחשבים 30% פחות. שתי ההקלות לא מצטברות: חלה הגדולה מביניהן.',
    discipline: 'עבירות וכרטיסים: כל עבירה, כרטיס צהוב, כרטיס אדום ופנדל שספגנו מורידים מהדירוג.',
    position: 'יציאות מהעמדה שהמשחק סימן, אבל מוריד רק העודף: מעל מה שחבריך עשו באותו משחק ומעל מה שההגנה והיצירה שלך מחייבות (תיקולים, חטיפות, זכיות בכדור, כדורי עומק, דריבלים מוצלחים על שחקן ובישולים מוציאים מהעמדה). מי שמתקל וחוטף לפחות כמו הממוצע של הקבוצה במשחק לא נענש על יציאות בכלל. נספר רק כשהקבוצות שוות בערך. כשיש לנו 2 שחקנים או יותר פחות מהיריבה, יציאה מהעמדה היא טבעית ולא מורידה.',
    opponent: 'כמה קשה היה המשחק לפי חוזק היריבה (דירוג הכישורים של EA, שלהם מול שלנו): משחק טוב מול קבוצה חזקה שווה יותר, ומול קבוצה חלשה פחות. אותו דבר לכל השחקנים במשחק.',
    scale: 'הדירוג עובר מנקודות לציון בעקומה ולא בקו ישר: משחק חריג לטובה או לרעה לא קופץ ל-10 או נופל ל-1, והסדר בין השחקנים לא משתנה. הסעיף הזה הוא כמה העקומה הוסיפה או הורידה. שחקן ששיחק רק חלק מהמשחק נמשך לכיוון משחק רגיל לפי החלק ששיחק, וגם זה נכנס לסעיף הזה. משחק מכריע מקבל רצפה: קשר או מגן עם 2 שערים ובישולים יחד מקבל לפחות 7.5, ועם 3 לפחות 8.5 (חלוץ, שהשערים הם התפקיד שלו, צריך 3 ו-4). מעל הרצפה האיבודים עדיין מורידים.',
    team: 'ניצחון או תיקו, ושער נקי לשחקני הגנה ושוער. שוער מאבד קצת על כל שער שספג.',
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
        : `אף שחקן לא שיחק לפחות בחצי מ-${fmt(period.matches)} המשחקים, ומצטיין יומי חייב לשחק לפחות בחצי ממשחקי היום.`;
      return `<article class="aw-card aw-empty"><h3>${title}</h3><p><b>לא היה מצטיין</b> ב-${esc(dayLabel(period.key))}.</p><p class="aw-small">${why}</p></article>`;
    }
    const w = period.winner;
    const e = w.efficiency;
    const line = summary?.players?.find((p) => p.name === w.name);
    const when = kind === 'day' ? dayLabel(period.key) : weekLabel(period.key);
    const score = w.weighted ?? w.index;
    const rule = kind === 'day'
      ? `שיחק ב-${fmt(w.games)} מתוך ${fmt(period.matches)} המשחקים של היום, ${fmt(w.wins)} ניצחונות. מצטיין היום נבחר מבין מי ששיחק לפחות בחצי מהמשחקים, לפי דירוג שמקרב מי ששיחק פחות משחקים לממוצע הקבוצה ביום (${ratingText(period.teamAvg)}), כך שמי ששיחק יותר משחקים מקבל משקל גבוה יותר.`
      : `שיחק ב-${fmt(w.games)} מתוך ${fmt(period.matches)} משחקי השבוע, ${fmt(w.wins)} ניצחונות. הדירוג הממוצע שלו במשחקים ששיחק הוא ${ratingText(w.index)}. הדירוג של השבוע מקרב מי ששיחק פחות משחקים לממוצע הקבוצה (${ratingText(period.teamAvg)}), כדי שמשחק טוב אחד לא יכריע.`;
    return `<article class="aw-card aw-${kind}">
      <header>
        <h3>${kind === 'day' ? 'מצטיין היום' : 'מצטיין השבוע'}</h3>
        <p>${esc(when)}, ${fmt(period.matches)} משחקים</p>
      </header>
      <div class="aw-main">
        <div class="aw-name">${window.HB.avatarHtml(w.name, 'aw-avatar')}${playerBtn(squad, w.name, `${kind}:${period.key}`)}</div>
        <div class="aw-score" data-tip="דירוג הביצוע מ-1 עד 10${w.weighted != null ? ', מותאם לכמות המשחקים' : ''}"><b>${ratingText(score)}</b><span>דירוג מתוך 10</span></div>
      </div>
      <dl class="aw-facts">
        ${strengthFacts(w, period.rows).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}
      </dl>
      ${partsBar(w.parts, w.weighted != null ? w.weighted - w.index : 0, true)}
      ${line ? `<p class="aw-quote">${esc(line.strength)}</p>` : ''}
      <p class="aw-small">${rule}</p>
    </article>`;
  }

  /* The ranking as a short list: rank, avatar, name, rating. Tapping a player opens what makes up his rating and a few numbers. */
  function rankingTable(period, squad) {
    /* A day ranks like its standout is chosen (owner, 2026-12-14): first the players who played at least half of the day's matches, by
       the games-weighted rating, then the rest by their plain rating. */
    const eligible = period.rule === 'day' && period.eligible ? period.eligible : null;
    const rows = eligible ? [...eligible, ...period.rows.filter((r) => !eligible.some((e) => e.name === r.name))] : period.rows;
    const items = rows.map((r, i) => {
      const isWeek = r.weighted != null;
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
            <span class="aw-item-name"><bdi>${esc(nameOf(squad, r.name))}</bdi><small>${fmt(r.games)} משחקים${eligible && !isWeek ? ' · פחות מחצי ממשחקי היום' : ''}</small></span>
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
    ['איבוד בהתקפה', 'כדור שאיבדנו קרוב לשער של היריבה. הוא עוצר מתקפה ומחזיר אותה למשחק.'],
    ['איבוד ליד השער שלנו', 'כדור שאיבדנו קרוב לשער שלנו. הוא מסוכן הכי הרבה, כי היריבה כבר קרובה לשער.'],
    ['חטיפה', 'כדור שלקחנו מהיריבה באמצע מסירה שלה.'],
  ];
  const glossary = `<details class="aw-glossary"><summary>מילון קצר: מה כל מונח אומר</summary><dl>${GLOSSARY.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl></details>`;

  function hallOfFame(awards, squad) {
    const item = (p, label) => (p.winner ? `<li><span>${esc(label)}</span>${playerBtn(squad, p.winner.name)}<b>${ratingText(p.winner.weighted ?? p.winner.index)}</b></li>` : '');
    return `<div class="aw-hall">
      <div><h4>מצטייני היום</h4><ol>${awards.days.slice(0, 14).map((d) => item(d, dayLabel(d.key))).join('')}</ol></div>
      <div><h4>מצטייני השבוע</h4><ol>${awards.weeks.filter((w) => w.done).slice(0, 10).map((w) => item(w, weekLabel(w.key))).join('')}</ol></div>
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
    const cuts = [['איבוד כדור ליד השער שלנו', pts('lostDef')], ['איבוד כדור באמצע', pts('lostMid')], ['איבוד כדור בהתקפה', pts('lostAtt')],
      ['כרטיס אדום', pts('redcards')], ['כרטיס צהוב', pts('yellows')], ['בעיטה שלא הפכה לשער', pts('missedChances')], ['מסירה שנכשלה', pts('passFail')]];
    return `<details class="aw-formula">
      <summary>איך מחושב הדירוג</summary>
      <p class="aw-f-lead">הדירוג מ-1 עד 10 נגזר ממה שעשית על המגרש. כל פעולה מוסיפה לדירוג או מורידה ממנו. במשחק אחד זה הסכום, ובתקופה זה הממוצע למשחק. הציון של EA לא נכנס.</p>
      <div class="aw-f-two">
        <div class="aw-f-up"><h4>מוסיף לדירוג</h4><ul>${adds.map(([l, v]) => row(l, v)).join('')}</ul></div>
        <div class="aw-f-down"><h4>מוריד מהדירוג</h4><ul>${cuts.map(([l, v]) => row(l, v)).join('')}</ul></div>
      </div>
      <p class="aw-f-note">כל מספר הוא כמה הפעולה מוסיפה או מורידה בפירוט הדירוג של שחקן במשחק אחד, לפני משקל העמדה. אחר כך הסך עובר בעקומה, שמרככת משחק חריג, וההפרש מופיע בסעיף "התאמת סקאלה". דריבל מוצלח משפיע רק קצת, כדי שהרבה דריבלים לא יבטלו איבודים. מסירה שנכשלה ובעיטה שלא הפכה לשער מורידות מעט, והראשונה פוגעת פחות מאיבוד.</p>
      <h4 class="aw-f-h">לפי העמדה</h4>
      <p class="aw-f-note">כל שחקן נמדד לפי העמדה שלו במשחק, כי חלוץ לא נמדד על מה שקשר עושה. עמדה נותנת משקל גדול או קטן יותר לתחומים: ${ROLE_ROWS}. מספר גדול מ-1 אומר שהתחום חשוב יותר בעמדה הזו, ומספר קטן מ-1 אומר שהוא פחות. מעבר לזה הדירוג מתחשב בדקות ששיחקת, בחוזק היריבה, בכמה ניסית ויצרת (מכסת איבודים), ובמשחק מכריע עם רצפה. הפירוט ב"מה כל סעיף אומר" ליד כל דירוג. כל משחק מדורג לפי השיטה שהייתה בתוקף בתאריך שלו, כדי שדירוג שכבר הוצג לא ישתנה בדיעבד. המשקלים כאן הם של השיטה הנוכחית.</p>
      <h4 class="aw-f-h">מי נבחר למצטיין</h4>
      <ul class="aw-f-rules">
        <li><b>מצטיין היום:</b> רק ביום שבו שוחקו יותר מ-5 משחקים, ורק מבין מי ששיחק לפחות בחצי מהם. מי ששיחק פחות משחקים מקבל דירוג קרוב יותר לממוצע הקבוצה ביום, כך שמי ששיחק יותר משחקים מקבל משקל גבוה יותר. אחרת אין מצטיין.</li>
        <li><b>מצטיין השבוע:</b> לפי כל משחקי השבוע. מי ששיחק מעט משחקים מקבל דירוג קרוב יותר לממוצע הקבוצה, כדי שמשחק טוב אחד לא יכריע. מי ששיחק הרבה נמדד לפי עצמו. הוא נבחר רק כשהשבוע נגמר, ביום ראשון ב-02:00, ועד אז מוצג רק מי שמוביל כרגע.</li>
        <li>יום משחקים הוא רצף משחקים בלי הפסקה של שלוש שעות, והוא שייך לתאריך שבו התחיל: רצף שמתחיל לפני 02:00 בלילה שייך ליום הקודם. שבוע מתחיל ביום ראשון.</li>
        <li>משחקי ידידות לא נכנסים לדירוג ולמצטיינים.</li>
      </ul>
      <details class="aw-f-all">
        <summary>כל המשקלים בפירוט (נקודות גולמיות)</summary>
        <p class="aw-f-note">מאחורי הקלעים כל פעולה שווה נקודות גולמיות. הנקודות של כל תחום מוכפלות במשקל העמדה, והסכום של המשחק עובר לדירוג בעקומה ולא בקו ישר: משחק אמצעי אצלנו (החציון של המשחקים השמורים) נוחת בערך על 7, וככל שמשחק רחוק יותר מהאמצע, כל נקודה נוספת מזיזה את הדירוג פחות. כך משחק חריג לא קופץ ל-10 ולא נופל ל-1. מרכז העקומה זז מעט לפי העמדה, כדי שההקלות לא ינפחו את הממוצע של אף עמדה. בפירוט הסעיפים ליד כל דירוג נקודה אחת מוצגת כ-${String(Math.round(POINTS_TO_RATING * 100) / 100).replace('.', ',')} בדירוג, וההפרש שהעקומה יוצרת מופיע בסעיף "התאמת סקאלה".</p>
        <div class="aw-weights">${byGroup}
          <div><h4>תוצאה ושער נקי</h4><ul>
            <li><span>ניצחון</span><b><bdi>${signed(b.WIN_BONUS)}</bdi></b></li><li><span>תיקו</span><b><bdi>${signed(b.DRAW_BONUS)}</bdi></b></li>
            <li><span>שער נקי (הגנה ושוער)</span><b><bdi>${signed(b.CLEAN_SHEET_BONUS)}</bdi></b></li><li><span>גול שספג השוער</span><b><bdi>${signed(b.GK_CONCEDED)}</bdi></b></li>
          </ul></div>
        </div>
      </details>
    </details>`;
  }

  /* "דברי המאמן" at the owner's request (2026-12-13): one place for each thing, no repeats.
     The data keeps every field (profiles, plans, staff); only the display is merged:
     01 the team (identity + goals until the next assessment, from the latest profile),
     02 the game plan (how we play, partnerships, why), 03 the players (one card each: the profile and the
     plan's task together). The staff meeting is internal (owner 2026-12-13): it stays in the coaches' memory
     and is not published. The 10-match summaries are no longer shown. */
  const latest = (o) => { const k = Object.keys(o || {}).sort((x, y) => Number(y) - Number(x))[0]; return k && o[k]; };
  const pts = (title, items, cls) => (items?.length ? `<div class="cp-pts ${cls}"><h5>${title}</h5><ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '');
  const goalList = (goals) => (goals?.length ? `<ul class="pg-goals">${goals.map((g) => `<li><span>${esc(g.measure)}</span> <b>עכשיו <bdi>${g.from ?? '?'}</bdi> · יעד <bdi>${g.target}</bdi></b></li>`).join('')}</ul>` : '');

  function renderTeam(squad) {
    const root = $('#coach-team');
    if (!root) return;
    const pr = latest((window.HEBREWS_SUMMARIES || {}).profiles);
    if (!pr) { root.innerHTML = '<p class="aw-nosum">הפרופיל של הקבוצה ייכתב אחרי 15 משחקים, ויתעדכן כל 15 משחקים.</p>'; return; }
    const nextAt = pr.matches + (pr.every || 15);
    $('#coach-team-sub').textContent = `איך המאמן רואה את הקבוצה, מכל ${pr.matches} המשחקים עד עכשיו. מתעדכן כל 15 משחקים, והבא ייכתב אחרי ${nextAt} משחקים.`;
    const id = pr.identity || {};
    const line = (t, v) => (v ? `<div><h5>${t}</h5><p>${esc(v)}</p></div>` : '');
    const gc = pr.goalCheck;
    const checkRow = (g, who) => `<li class="${g['תוצאה'] === 'הושג' ? 'pg-met' : 'pg-miss'}">${who ? `<b>${who}</b> ` : ''}${esc(g['מדד'])}: יעד <bdi>${g['יעד']}</bdi>, בפועל <bdi>${g['בפועל'] ?? '?'}</bdi> · ${esc(g['תוצאה'])}</li>`;
    const lastGoals = gc && (gc['קבוצה'].length || gc['שחקנים'].length) ? `<details class="cs-rank pg-check"><summary>היעדים מההערכה הקודמת (${gc['משחקים מאז ההערכה הקודמת']} משחקים מאז)</summary>
        ${pr.period?.lastGoals ? `<p>${esc(pr.period.lastGoals)}</p>` : ''}
        <ul>${gc['קבוצה'].map((g) => checkRow(g, 'הקבוצה')).join('')}${gc['שחקנים'].map((g) => checkRow(g, playerBtn(squad, g['שם']))).join('')}</ul></details>` : '';
    /* Older profiles have no identity block: fall back to their conclusions. */
    const body = pr.identity
      ? `${line('סגנון המשחק', id.style) ? `<div class="cp-build">${line('סגנון המשחק', id.style)}</div>` : ''}
        <div class="ixc-two">${pts('החוזקות שלנו', id.strengths, 'aw-plus')}${pts('חולשות שחוזרות', id.weaknesses, 'aw-minus')}</div>
        <div class="cp-build">${line('כך נראים הניצחונות שלנו', id.winsLookLike)}${line('כך נראים ההפסדים שלנו', id.lossesLookLike)}</div>
        <div class="cp-build">${line('תלות בשחקנים', id.dependency)}${line('יציבות', id.stability)}</div>`
      : pts('המסקנות שלי', pr.conclusions, 'cp-conc');
    const period = pr.period ? `<div class="cp-pts cp-conc pg-period"><h5>מה אני רוצה לראות עד ההערכה הבאה (אחרי ${nextAt} משחקים)</h5><p>${esc(pr.period.trend || '')}</p>${goalList(pr.period.teamGoals)}</div>` : '';
    root.innerHTML = `${window.HB.coachByline()}
      <h3 class="cp-head">${esc(pr.headline)}</h3>
      ${body}
      ${period}
      ${lastGoals}
      <p class="aw-small">${window.HB.coachNote(pr.model, `מתוך ${fmt(pr.matches)} המשחקים השמורים`)}</p>`;
  }

  function renderPlan(squad) {
    const root = $('#coach-plan');
    if (!root) return;
    const pl = latest((window.HEBREWS_SUMMARIES || {}).plans);
    if (!pl) { root.innerHTML = '<p class="aw-nosum">התוכנית הראשונה של המאמן ועוזר המאמן תיכתב בקרוב, ותתעדכן כל 30 משחקים.</p>'; return; }
    $('#coach-plan-sub').textContent = `גרסה ${pl.version}, על סמך ${pl.matches} משחקים. המאמן ועוזר המאמן, ${window.HB.ASSISTANT.name}, קבעו אותה יחד. הגרסה הבאה תיכתב אחרי ${pl.matches + 30} משחקים. התפקיד של כל שחקן נמצא בפרק "השחקנים".`;
    const pairs = (pl.partnerships || []).map((x) => `<li><b>${x.players.map((n) => playerBtn(squad, n)).join(' ו')}:</b> ${esc(x.seen)} ${esc(x.use)}</li>`).join('');
    root.innerHTML = `${window.HB.staffByline()}
      <h3 class="cp-head">${esc(pl.headline)}</h3>
      <div class="cp-build">
        <div><h5>בניית ההתקפה</h5><p>${esc(pl.attack?.build || '')}</p></div>
        <div><h5>חלוץ</h5><p>${esc(pl.attack?.striker || '')}</p></div>
        <div><h5>ניהול הקישור</h5><p>${esc(pl.midfield || '')}</p></div>
        <div><h5>ניהול ההגנה</h5><p>${esc(pl.defense || '')}</p></div>
      </div>
      ${pairs ? `<div class="cp-pts pl-pairs"><h5>מי משחק טוב ליד מי</h5><ul>${pairs}</ul></div>` : ''}
      ${pl.explanation ? `<details class="cs-rank"><summary>למה החלטנו כך</summary><p>${esc(pl.explanation)}</p><p class="aw-small">${esc(pl.sample || '')}</p></details>` : ''}
      <p class="aw-small">${window.HB.staffNote(pl.model, 'מתוך כל המשחקים השמורים')}</p>`;
  }

  /* One card per player: how the coach sees him (profile) and his task in the plan, together. */
  function renderPlayers(squad) {
    const root = $('#coach-players');
    if (!root) return;
    const S = window.HEBREWS_SUMMARIES || {};
    const pr = latest(S.profiles);
    const pl = latest(S.plans);
    const prBy = new Map((pr?.players || []).map((p) => [p.name, p]));
    const plBy = new Map((pl?.players || []).map((p) => [p.name, p]));
    const names = [...new Set([...(pl?.players || []).map((p) => p.name), ...(pr?.players || []).map((p) => p.name)])];
    if (!names.length) { root.innerHTML = '<p class="aw-nosum">פרופיל השחקנים של המאמן ייכתב אחרי 15 משחקים.</p>'; return; }
    $('#coach-players-sub').textContent = 'לכל שחקן: איך המאמן רואה אותו, התפקיד שלו בתוכנית, ומה הוא צריך להראות עד ההערכה הבאה.';
    const roleCls = { 'יותר הגנתי': 'pl-def', 'יוזם': 'pl-init', 'מאוזן': 'pl-bal' };
    root.innerHTML = `<div class="cp-players">${names.map((n) => {
      const a = prBy.get(n) || {};
      const b = plBy.get(n) || {};
      const why = [a.positionWhy, b.why].filter(Boolean).map((t) => `<p>${esc(t)}</p>`).join('');
      return `<article class="cp-player">
        <header>${window.HB.avatarHtml(n, 'cp-av')}<div><h4>${playerBtn(squad, n)}</h4><span class="aw-pos">${esc(b.position || a.position || '')}</span>${b.role ? ` <span class="pl-role ${roleCls[b.role] || ''}">${esc(b.role)}</span>` : ''}</div></header>
        ${a.profile ? `<p class="cp-profile">${esc(a.profile)}</p>` : ''}
        ${b.task ? `<div class="cp-pts pl-task"><h5>התפקיד שלך בתוכנית</h5><p>${esc(b.task)}</p></div>` : ''}
        ${pts('חוזקות', a.strengths, 'aw-plus')}
        ${(() => { /* folded from the weaknesses on, to save room (owner, 2026-12-13) */
          const more = `${pts('חולשות שחוזרות', a.weaknesses, 'aw-minus')}
            ${a.trend ? `<div class="cp-pts aw-focus"><h5>עד ההערכה הבאה</h5><p>${esc(a.trend)}</p>${goalList(a.goals)}</div>` : pts('להתמקד בעכשיו', a.focus, 'aw-focus')}
            ${why ? `<div class="cp-pts"><h5>למה בעמדה הזאת</h5>${why}</div>` : ''}`;
          return more.trim() ? `<details class="cs-rank cp-more"><summary>חולשות, יעדים ולמה בעמדה הזאת</summary>${more}</details>` : '';
        })()}
      </article>`;
    }).join('')}</div>`;
  }

  function renderAwards(matches, squad) {
    renderTeam(squad);
    renderPlan(squad);
    renderPlayers(squad);
    window.HB.__squad = squad;
    const awards = window.HB.buildAwards(matches);
    const store = window.HEBREWS_SUMMARIES || { days: {}, weeks: {} };
    const day = awards.days[0];
    /* The week card shows the last finished week; the running week only as "leading so far" (owner, 2026-12-14). */
    const week = awards.weeks.find((w) => w.done);
    const running = awards.weeks[0] && !awards.weeks[0].done ? awards.weeks[0] : null;
    const leader = running && running.winner
      ? `<p class="aw-small aw-leader">בשבוע הנוכחי (${esc(weekLabel(running.key))}) מוביל כרגע ${playerBtn(squad, running.winner.name)}, ${ratingText(running.winner.weighted)}. מצטיין השבוע נבחר רק כשהשבוע נגמר, ביום ראשון ב-02:00.</p>`
      : '';
    const weekCard = week
      ? winnerCard('week', week, squad).replace(/<\/article>\s*$/, `${leader}</article>`)
      : `<article class="aw-card aw-empty"><h3>מצטיין השבוע</h3><p>מצטיין השבוע נבחר כשהשבוע נגמר.</p>${leader}</article>`;
    $('#awards-cards').innerHTML = winnerCard('day', day, squad) + weekCard;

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
      ...awards.days.map((d) => ({ id: `d:${d.key}`, group: 'd', label: `יום ${dayLabel(d.key)}`, period: d, summary: (store.days || {})[d.key], note: 'סיכום היום של המאמן נכתב כשיום המשחקים נגמר: שלוש שעות בלי משחק, או אחרי חצות כשעברה חצי שעה בלי משחק.' })),
      ...awards.weeks.map((w) => ({
        id: `w:${w.key}`, group: 'w', label: `שבוע ${weekLabel(w.key)}`, period: w, summary: (store.weeks || {})[w.key],
        note: 'הדוח השבועי של המאמן ייכתב ביום חמישי ב-18:00, על המשחקים של ראשון עד חמישי.',
      })),
    ];
    /* Two pickers, each in its own panel: one gaming day, and one block of 10 matches. Newest first, a yellow dot = the coach wrote it. */
    const short = (p) => (p.group === 'd' ? dayLabel(p.period.key) : `${fmt(p.period.first)}–${fmt(p.period.last)}${p.period.complete ? '' : ' (בתהליך)'}`);
    const picker = (group, prefix, tableTitle) => {
      const list = periods.filter((p) => p.group === group);
      const chipRoot = $(`#${prefix}-chips`);
      if (!chipRoot) return;
      if (!list.length) { $(`#${prefix}-summary`).innerHTML = '<p class="empty">אין עדיין משחקים שמורים.</p>'; return; }
      const show = (id) => {
        const p = list.find((x) => x.id === id);
        if (!p) return;
        chipRoot.innerHTML = list.map((x) => `<button type="button" class="aw-chip${x.summary ? ' has-sum' : ''}" data-period="${x.id}" aria-pressed="${x.id === p.id}"${x.summary ? ' title="יש סיכום מאמן"' : ''}>${esc(short(x))}</button>`).join('');
        $(`#${prefix}-summary`).innerHTML = summaryBlock(p.summary, squad, p.label, p.note);
        $(`#${prefix}-table`).innerHTML = `<details class="cs-rank"><summary>${tableTitle(p)}</summary>${rankingTable(p.period, squad)}${p.summary ? glossary : ''}</details>`;
        window.HB.freshen($(`#${prefix}-table`));
        window.HB.freshen($(`#${prefix}-summary`));
      };
      chipRoot.addEventListener('click', (e) => { const b = e.target.closest('[data-period]'); if (b) show(b.dataset.period); });
      /* The short day summary at the top of the page links here: open that day and scroll to it. */
      if (group === 'd') document.addEventListener('click', (e) => {
        const a = e.target.closest('[data-coach-day]');
        if (!a) return;
        e.preventDefault();
        show(`d:${a.dataset.coachDay}`);
        $('#daily').scrollIntoView({ block: 'start' });
      });
      show((list.find((p) => p.summary) || list[0]).id);
    };
    picker('d', 'days', (p) => `דירוג השחקנים ביום ${dayLabel(p.period.key)}`);
    picker('b', 'blocks', (p) => `דירוג השחקנים במשחקים ${fmt(p.period.first)}–${fmt(p.period.last)}`);

    $('#awards-hall').innerHTML = hallOfFame(awards, squad);
    $('#awards-formula').innerHTML = formulaBlock();
  }

  window.HB = Object.assign(window.HB, { renderAwards, summaryBlock: (summary, label, note) => summaryBlock(summary, window.HB.__squad || [], label, note) });
})();
