/*
 * "שיאים אישיים" view (#personal-records): single-match personal records from every saved match. Classic script.
 * Renders into #ixr-root. Data: window.HEBREWS_DATA through the site's own readers (HB.buildMatches in js/model.js,
 * EA event stats from js/events.js, our 1-10 rating from js/performance.js). Nothing is invented and nothing is stored.
 *
 *   Counting stats  every match type (league, playoff, friendly), each record says which type it came from.
 *   Our rating      league and playoff only (friendlies are not rated), HB.toRating(HB.performanceIndex(line, match).score).
 *   EA rating       shown as EA's own number, labelled EA; it is not part of our rating.
 *   Played          a line with 0 seconds played is a player who didn't play: it never counts.
 *   Ties            every performance equal to the record shares it ("שיא משותף"), listed oldest first; the runners-up
 *                   use shared ranks (1, 1, 3) and a tie at the cut-off is said, not hidden.
 * Links: a player opens the full profile (#player=<gamertag>, js/player-panel.js); a match opens it in the matches view
 * ([data-open-match], js/render-matches.js through js/ix-shell.js). All data text goes through HB.esc.
 * Motion: the cards rise in a short stagger each time the view is shown ('ix:view'); reduced motion gets a plain fade.
 */
(function () {
  'use strict';

  const VIEW = 'personal-records';
  const HB = window.HB;
  const root = document.getElementById('ixr-root');
  if (!root || !HB || !window.HEBREWS_DATA || !window.HEBREWS_DATA.clubId) return;

  const esc = (v) => HB.esc(v);
  const fmt = (n) => HB.fmt(n);
  const dec1 = (n) => Number(n).toLocaleString('he-IL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const DATE_FMT = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jerusalem' });
  const dateText = (ts) => DATE_FMT.format(new Date(ts * 1000));
  const typeLabel = (key) => ((HB.MATCH_TYPES || []).find((t) => t.key === key) || {}).label || '';
  const plural = (n, one, many) => (n === 1 ? one : many);

  /*
   * The categories, in the order the owner named them. unit(n) is the Hebrew unit after the number; note explains the
   * stat where it needs it. comp: our rating, counted only in league and playoff matches. decimal: shown with one decimal.
   */
  const CATS = [
    { key: 'goals', title: 'שערים', code: 'GOALS', unit: (n) => plural(n, 'שער', 'שערים') },
    { key: 'assists', title: 'בישולים', code: 'ASSISTS', unit: (n) => plural(n, 'בישול', 'בישולים') },
    { key: 'secondAssists', title: 'בישולים שניים', code: 'SECOND ASSISTS', unit: (n) => plural(n, 'בישול שני', 'בישולים שניים'), note: 'בישול שני: המסירה שלפני הבישול.' },
    { key: 'throughBalls', title: 'כדורי עומק מוצלחים', code: 'THROUGH BALLS', unit: (n) => plural(n, 'כדור עומק', 'כדורי עומק') },
    { key: 'interceptions', title: 'חטיפות', code: 'INTERCEPTIONS', unit: (n) => plural(n, 'חטיפה', 'חטיפות') },
    { key: 'tacklesmade', title: 'תיקולים מוצלחים', code: 'TACKLES', unit: (n) => plural(n, 'תיקול', 'תיקולים') },
    { key: 'possessionWon', title: 'זכיות בכדור', code: 'BALL WINS', unit: (n) => plural(n, 'זכייה', 'זכיות'), note: 'כל פעם שהשחקן החזיר לנו את הכדור, בכל חלק של המגרש.' },
    { key: 'shotsOn', title: 'בעיטות למסגרת', code: 'SHOTS ON TARGET', unit: (n) => plural(n, 'בעיטה למסגרת', 'בעיטות למסגרת') },
    { key: 'passesmade', title: 'מסירות מוצלחות', code: 'PASSES', unit: (n) => plural(n, 'מסירה מוצלחת', 'מסירות מוצלחות') },
    { key: 'beats', title: 'דריבל מוצלח על שחקן', code: 'PLAYERS BEATEN', unit: (n) => plural(n, 'דריבל מוצלח על שחקן', 'דריבלים מוצלחים על שחקן') },
    { key: 'dribbles', title: 'דריבלים מוצלחים', code: 'DRIBBLES', unit: (n) => plural(n, 'דריבל', 'דריבלים') },
    { key: 'ourRating', title: 'הדירוג שלנו', code: 'OUR RATING', unit: () => 'מתוך 10', comp: true, decimal: true, note: 'הדירוג שלנו מ-1 עד 10, רק במשחקי ליגה ופלייאוף. משחקי ידידות לא מדורגים.' },
  ];

  /* ---------- data ---------- */
  const matches = HB.seasonScoped(HB.buildMatches(window.HEBREWS_DATA), window.HEBREWS_DATA); /* newest first, 0-second lines out; current season once there are two */
  const squad = HB.buildSquad(window.HEBREWS_DATA, HB.aggregateRecent(matches));
  HB.setDisplayNames(squad);
  const name = (tag) => HB.displayName(tag);

  /* One row per player per match. */
  const rows = matches.flatMap((m) => m.ourPlayers
    .filter((p) => (p.secondsPlayed || 0) > 0)
    .map((p) => {
      const rated = m.type !== 'friendly';
      return {
        tag: p.name, match: m,
        values: {
          ...Object.fromEntries(CATS.filter((c) => !c.comp).map((c) => [c.key, p[c.key] || 0])),
          ourRating: rated ? HB.toRating(HB.performanceIndex(p, m).score) : null,
        },
      };
    }));

  /** Performances in one category, best first; equal values oldest first (the first to set a record holds it longest). */
  function ranked(cat) {
    return rows
      .filter((r) => typeof r.values[cat.key] === 'number' && r.values[cat.key] > 0)
      .map((r) => ({ ...r, value: r.values[cat.key] }))
      .sort((a, b) => b.value - a.value || a.match.timestamp - b.match.timestamp);
  }

  const counts = matches.reduce((c, m) => ({ ...c, [m.type]: (c[m.type] || 0) + 1 }), {});

  /* ---------- small pieces ---------- */
  const monogram = (tag) => {
    const parts = String(name(tag)).replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    const first = (w) => [...w][0];
    return (parts.length > 1 ? first(parts[0]) + first(parts[parts.length - 1]) : [...(parts[0] || '?')].slice(0, 2).join('')).toUpperCase();
  };
  const avatar = (tag, cls) => HB.avatarHtml(tag, cls) || `<span class="${cls} is-mono" aria-hidden="true" lang="en">${esc(monogram(tag))}</span>`;
  const playerLink = (tag) => `<a class="ixr-player" href="#player=${encodeURIComponent(tag)}"><bdi>${esc(name(tag))}</bdi></a>`;
  const valueText = (cat, v) => (cat.decimal ? dec1(v) : fmt(v));
  const score = (m) => `<span class="ixr-score is-${m.result.toLowerCase()}" dir="ltr">${m.gf}–${m.ga}</span>`;
  /* "מול X · 5–2 ניצחון · ליגה · 12 בדצמ׳ 2026": every part says what it is. */
  const matchLink = (m, cls = 'ixr-match') => `<a class="${cls}" href="#match-${esc(m.id)}" data-open-match="${esc(m.id)}" aria-label="${esc(`למשחק מול ${m.opponent.name}, ${HB.RESULT_LABEL[m.result]} ${m.gf}–${m.ga}, ${typeLabel(m.type)}, ${dateText(m.timestamp)}`)}">
      <span class="ixr-match__opp">מול <bdi>${esc(m.opponent.name)}</bdi></span>
      <span class="ixr-match__meta">${score(m)} <span>${esc(HB.RESULT_LABEL[m.result])}</span><span class="ixr-dot" aria-hidden="true">·</span><span class="ixr-type is-${esc(m.type)}">${esc(typeLabel(m.type))}</span><span class="ixr-dot" aria-hidden="true">·</span><span>${esc(dateText(m.timestamp))}</span></span>
    </a>`;

  /* The same match, on one line, for the runners-up: "מול X · 5–2 · ליגה · 12 בדצמ׳". */
  const SHORT_DATE = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', timeZone: 'Asia/Jerusalem' });
  const matchLine = (m) => `<a class="ixr-match ixr-match--line" href="#match-${esc(m.id)}" data-open-match="${esc(m.id)}" aria-label="${esc(`למשחק מול ${m.opponent.name}, ${HB.RESULT_LABEL[m.result]} ${m.gf}–${m.ga}, ${typeLabel(m.type)}, ${dateText(m.timestamp)}`)}">
      <span>מול <bdi>${esc(m.opponent.name)}</bdi></span><span class="ixr-dot" aria-hidden="true">·</span>${score(m)}<span class="ixr-dot" aria-hidden="true">·</span><span class="ixr-type is-${esc(m.type)}">${esc(typeLabel(m.type))}</span><span class="ixr-dot" aria-hidden="true">·</span><span>${esc(SHORT_DATE.format(new Date(m.timestamp * 1000)))}</span>
    </a>`;

  /* ---------- one record tile (owner, 2026-12-13: just the record and who holds it; the detail is in the per-player section) ---------- */
  function recordCard(cat, i) {
    const list = ranked(cat);
    if (!list.length) return '';
    const best = list[0].value;
    const holders = list.filter((r) => r.value === best);
    const shared = holders.length > 1;
    const one = holders[0];
    const who = shared
      ? `<div class="ixr-tile__who"><span class="ixr-tile__avs">${holders.slice(0, 3).map((r) => avatar(r.tag, 'ixr-av')).join('')}</span>
          <span class="ixr-tile__names">${[...new Set(holders.map((r) => r.tag))].slice(0, 3).map(playerLink).join(', ')}${holders.length > 3 ? ` <small>ועוד ${fmt(holders.length - 3)}</small>` : ''}</span></div>
         <p class="ixr-tile__match">שיא משותף ל-${fmt(holders.length)} ${plural(holders.length, 'הופעה', 'הופעות')}</p>`
      : `<div class="ixr-tile__who">${avatar(one.tag, 'ixr-av')}<span class="ixr-tile__names">${playerLink(one.tag)}</span></div>
         ${matchLine(one.match)}`;
    return `<article class="ixr-card ixr-tile" style="--i:${i}" aria-labelledby="ixr-c-${esc(cat.key)}">
      <h3 class="ixr-tile__title" id="ixr-c-${esc(cat.key)}">${esc(cat.title)}</h3>
      <p class="ixr-tile__value"><b class="ixr-num">${esc(valueText(cat, best))}</b><span>${esc(cat.unit(best))}</span></p>
      ${who}
      ${cat.note ? `<p class="ixr-tile__note">${esc(cat.note)}</p>` : ''}
    </article>`;
  }

  /* ---------- team records: one card, facts only (owner, 2026-12-13) ----------
     Every row is a counted number from the stored matches: the team's total in one match, or a run of results.
     Nothing estimated. A tie shows the first match that set it and how many share it. */
  function teamRecords(start) {
    if (!matches.length) return '';
    const T = (m, k) => (m.ourTotals && m.ourTotals[k]) || 0;
    const oldest = (a, b) => a.timestamp - b.timestamp;
    const best = (list, val, min = 1) => {
      const v = list.length ? Math.max(...list.map(val)) : 0;
      if (!(v >= min)) return null;
      const holders = list.filter((m) => val(m) === v).sort(oldest);
      return { v, holders };
    };
    const wins = matches.filter((m) => m.result === 'W');
    const pctOK = matches.filter((m) => T(m, 'passattempts') >= 40);
    const scorers = (m) => m.ourPlayers.filter((l) => (l.goals || 0) > 0).length;
    const ONE = (n, a, b) => `${plural(n, a, b)}`;
    const rows = [
      ['הניצחון הגדול', best(wins, (m) => m.gf - m.ga), (v) => ONE(v, 'שער הפרש', 'שערי הפרש')],
      ['הכי הרבה שערים', best(matches, (m) => m.gf), (v) => ONE(v, 'שער שלנו', 'שערים שלנו')],
      ['הכי הרבה כובשים שונים', best(matches, scorers, 2), () => 'שחקנים שכבשו באותו משחק'],
      ['מסירות מוצלחות', best(matches, (m) => T(m, 'passesmade')), () => 'של כל הקבוצה'],
      ['דיוק מסירות', best(pctOK, (m) => Math.round((T(m, 'passesmade') / T(m, 'passattempts')) * 100)), () => 'מהמסירות הצליחו (לפחות 40 ניסיונות)', '%'],
      ['בישולים שניים', best(matches, (m) => T(m, 'secondAssists')), () => 'המסירה שלפני הבישול'],
      ['כדורי עומק', best(matches, (m) => T(m, 'throughBalls')), () => 'מוצלחים, של כל הקבוצה'],
      ['בעיטות למסגרת', best(matches, (m) => T(m, 'shotsOn')), () => 'של כל הקבוצה'],
      ['תיקולים', best(matches, (m) => T(m, 'tacklesmade')), () => 'מוצלחים, של כל הקבוצה'],
      ['חטיפות', best(matches, (m) => T(m, 'interceptions')), () => 'של כל הקבוצה'],
      ['זכיות בכדור', best(matches, (m) => T(m, 'possessionWon')), () => 'פעמים שזכינו בכדור'],
    ].filter(([, r]) => r).map(([title, r, unit, suf = '']) => ({ title, value: fmt(r.v) + suf, unit: unit(r.v), m: r.holders[0], shared: r.holders.length }));

    /* runs and totals over league and playoff matches, oldest to newest */
    const comp = HB.competitive(matches).slice().sort(oldest);
    const run = (ok) => {
      let bestN = 0; let bestEnd = -1; let n = 0;
      comp.forEach((m, k) => { n = ok(m) ? n + 1 : 0; if (n > bestN) { bestN = n; bestEnd = k; } });
      return bestN ? { n: bestN, from: comp[bestEnd - bestN + 1], to: comp[bestEnd] } : null;
    };
    const span = (r) => {
      const a = SHORT_DATE.format(new Date(r.from.timestamp * 1000)); const z = SHORT_DATE.format(new Date(r.to.timestamp * 1000));
      return `<span class="ixr-trow__match">${esc(a === z ? `ב-${a}` : `${a} עד ${z}`)}</span>`;
    };
    const streaks = [
      ['רצף ניצחונות', run((m) => m.result === 'W'), 'ניצחונות ברצף'],
      ['רצף בלי הפסד', run((m) => m.result !== 'L'), 'משחקים ברצף בלי הפסד'],
      ['רצף כיבושים', run((m) => m.gf > 0), 'משחקים ברצף עם שער שלנו'],
    ].filter(([, r]) => r && r.n > 1);
    const clean = comp.filter((m) => m.ga === 0).length;

    const row = (r) => `<li class="ixr-trow">
        <span class="ixr-trow__k">${esc(r.title)}<small>${esc(r.unit)}</small></span>
        <span class="ixr-trow__v"><b class="ixr-num">${esc(r.value)}</b></span>
        ${r.m ? `${matchLine(r.m)}${r.shared > 1 ? `<span class="ixr-trow__shared">שיא משותף ל-${fmt(r.shared)} משחקים</span>` : ''}` : r.extra || ''}
      </li>`;
    const runRows = streaks.map(([title, r, unit]) => ({ title, value: fmt(r.n), unit, extra: span(r) }));
    if (comp.length) runRows.push({ title: 'משחקים בלי ספיגה', value: fmt(clean), unit: `מתוך ${fmt(comp.length)} משחקים`, extra: '' });
    return `<section class="ixr-block" aria-labelledby="ixr-team-h">
        <h2 class="ixr-sr" id="ixr-team-h">שיאי הקבוצה</h2>
        <article class="ixr-card ixr-teamcard" style="--i:${start}">
          <h3 class="ixr-teamcard__h">במשחק אחד <small>סך הקבוצה, מכל המשחקים השמורים</small></h3>
          <ul class="ixr-trows">${rows.map(row).join('')}</ul>
          ${runRows.length ? `<h3 class="ixr-teamcard__h">רצפים <small>ליגה ופלייאוף</small></h3><ul class="ixr-trows">${runRows.map(row).join('')}</ul>` : ''}
        </article>
      </section>`;
  }

  /* ---------- each player's own bests ---------- */
  const SHORT = { goals: 'שערים', assists: 'בישולים', secondAssists: 'בישולים שניים', throughBalls: 'כדורי עומק', interceptions: 'חטיפות', tacklesmade: 'תיקולים', possessionWon: 'זכיות בכדור', shotsOn: 'בעיטות למסגרת', passesmade: 'מסירות מוצלחות', beats: 'דריבל מוצלח על שחקן', dribbles: 'דריבלים', ourRating: 'הדירוג שלנו (שיא במשחק)' };
  function playerBests(start, cats) {
    const records = Object.fromEntries(cats.map((c) => [c.key, ranked(c)[0]?.value ?? null]));
    // the same number as the squad card: our rating over the player's league and playoff games
    const ourByTag = new Map(HB.playerPeriod(HB.competitive(matches)).map((r) => [r.name, r]));
    const byTag = new Map();
    rows.forEach((r) => byTag.set(r.tag, [...(byTag.get(r.tag) || []), r]));
    const players = [...byTag.entries()].sort((a, b) => b[1].length - a[1].length || name(a[0]).localeCompare(name(b[0])));
    const chips = [];
    const cardsHtml = players.map(([tag, list], idx) => {
      const held = [];
      const cells = cats.map((c) => {
        const own = list.filter((r) => typeof r.values[c.key] === 'number' && r.values[c.key] > 0)
          .sort((a, b) => b.values[c.key] - a.values[c.key] || a.match.timestamp - b.match.timestamp)[0];
        const label = `<span class="ixr-cell__k">${esc(SHORT[c.key])}</span>`;
        if (!own) {
          const none = c.comp && !list.some((r) => r.values.ourRating !== null) ? 'לא שיחק ליגה או פלייאוף' : 'אין עדיין';
          return `<li class="ixr-cell is-empty${c.key === 'ourRating' ? ' ixr-cell--wide' : ''}">${label}<span class="ixr-cell__v">0</span><span class="ixr-sr">${esc(none)}</span></li>`;
        }
        const v = own.values[c.key];
        const isRecord = v === records[c.key];
        if (isRecord) held.push(c.title);
        const m = own.match;
        return `<li class="ixr-cell${isRecord ? ' is-record' : ''}${c.key === 'ourRating' ? ' ixr-cell--wide' : ''}"><a href="#match-${esc(m.id)}" data-open-match="${esc(m.id)}" aria-label="${esc(`${c.title}: ${valueText(c, v)} ${c.unit(v)}, מול ${m.opponent.name}, ${dateText(m.timestamp)}${isRecord ? ', שיא הקבוצה' : ''}`)}" title="${esc(`מול ${m.opponent.name} · ${dateText(m.timestamp)}`)}">${label}<span class="ixr-cell__v ixr-num">${esc(valueText(c, v))}</span></a></li>`;
      }).join('');
      const games = list.length;
      const ratedRows = list.filter((r) => r.values.ourRating !== null);
      const rated = ratedRows.length;
      const ours = ourByTag.get(tag);
      const avg = ours ? HB.toRating(ours.index) : null;
      chips.push(`<button type="button" class="ixr-pchip" data-ixr-player="${idx}" aria-pressed="${idx === 0}">${avatar(tag, 'ixr-av ixr-av--xs')}<span><bdi>${esc(name(tag))}</bdi>${held.length ? `<small class="ixr-pchip__n">${fmt(held.length)} ${plural(held.length, 'שיא', 'שיאים')}</small>` : ''}</span></button>`);
      return `<article class="ixr-pcard" data-ixr-pcard="${idx}" aria-labelledby="ixr-p-${idx}"${idx === 0 ? '' : ' hidden'}>
        <header class="ixr-pcard__head">
          ${avatar(tag, 'ixr-av ixr-av--sm')}
          <div class="ixr-pcard__who">
            <h3 class="ixr-pcard__name" id="ixr-p-${idx}">${playerLink(tag)}</h3>
            <p class="ixr-pcard__meta">${fmt(games)} ${plural(games, 'משחק שמור', 'משחקים שמורים')}${rated !== games ? `, ${fmt(rated)} מהם בליגה ופלייאוף` : ''}</p>
          </div>
          ${avg !== null ? `<span class="ixr-prate" title="הדירוג שלנו: ממוצע ב-${fmt(ours.games)} משחקי ליגה ופלייאוף"><b class="ixr-num">${avg.toFixed(1)}</b><span>הדירוג שלנו<small>ממוצע, מתוך 10</small></span></span>` : ''}
          ${held.length ? `<span class="ixr-badge" title="${esc(held.join(', '))}"><b class="ixr-num">${fmt(held.length)}</b> ${plural(held.length, 'שיא קבוצה', 'שיאי קבוצה')}</span>` : ''}
        </header>
        <ul class="ixr-cells">${cells}</ul>
      </article>`;
    }).join('');
    return `<section class="ixr-block" aria-labelledby="ixr-players-h">
      <h2 class="ixr-sr" id="ixr-players-h">השיא של כל שחקן</h2>
      <p class="ixr-block__sub">המשחק הכי טוב של כל שחקן בכל נתון. המספר הוא כמות במשחק אחד (בדירוג: מתוך 10). מסומן בירוק: שיא הקבוצה. לחיצה על מספר פותחת את המשחק.</p>
      <div class="ixr-pchips" role="group" aria-label="בחירת שחקן">${chips.join('')}</div>
      <div class="ixr-pone">${cardsHtml}</div>
    </section>`;
  }

  /* ---------- page ---------- */
  function render() {
    const cats = CATS.filter((c) => ranked(c).length);
    const typeParts = (HB.MATCH_TYPES || []).filter((t) => counts[t.key]).map((t) => `${fmt(counts[t.key])} ${t.label}`).join(', ');
    /* no rating tiles among the records (owner, 2026-12-13): our rating stays in each player's card. EA's match score is not shown
       here at all (owner, 2026-12-14: only our rating). */
    const recordCards = cats.filter((c) => c.key !== 'ourRating').map((c, i) => recordCard(c, i)).join('');
    /* Three tabs instead of one long page (owner, 2026-12-14: no scrolling to the bottom to find each player's bests). */
    /* "מובילים" (category leaders and the goals-and-assists chart) moved here from the squad view (owner, 2026-12-14). */
    const TABS = [['records', 'שיאי משחק'], ['players', 'לפי שחקן'], ['team', 'שיאי קבוצה'], ['leaders', 'מובילים']];
    let tab = 'records';
    try { tab = TABS.some(([k]) => k === localStorage.getItem(TAB_KEY)) ? localStorage.getItem(TAB_KEY) : 'records'; } catch (e) { /* private mode */ }
    const panel = (k, html) => `<div class="ixr-panel" role="tabpanel" id="ixr-tp-${k}" aria-labelledby="ixr-tab-${k}"${k === tab ? '' : ' hidden'}>${html}</div>`;
    root.innerHTML = `<div class="ixr wrap">
      <p class="ixr-intro">מכל ${fmt(matches.length)} המשחקים השמורים (${esc(typeParts)}). שחקן שלא שיחק במשחק לא נספר. הדירוג שלנו נספר רק בליגה ובפלייאוף.</p>
      <div class="ixr-tabs" role="tablist" aria-label="איזה שיאים">${TABS.map(([k, label]) => `<button type="button" role="tab" class="ixr-tab" id="ixr-tab-${k}" data-ixr-tab="${k}" aria-controls="ixr-tp-${k}" aria-selected="${k === tab}" tabindex="${k === tab ? 0 : -1}">${label}</button>`).join('')}</div>
      ${panel('records', `<section class="ixr-block" aria-labelledby="ixr-tab-records"><p class="ixr-block__sub">השיא של משחק אחד בכל נתון, ומי מחזיק בו. לחיצה על משחק פותחת אותו.</p><div class="ixr-grid">${recordCards}</div></section>`)}
      ${panel('players', playerBests(0, cats))}
      ${panel('team', teamRecords(0))}
      ${panel('leaders', '<div id="ixr-leaders"></div>')}
    </div>`;
    const src = document.getElementById('records');
    const slot = root.querySelector('#ixr-leaders');
    if (src && slot) slot.appendChild(src);
  }

  const TAB_KEY = 'ixr-tab';
  function showTab(k, focus) {
    root.querySelectorAll('[data-ixr-tab]').forEach((b) => {
      const on = b.dataset.ixrTab === k;
      b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    root.querySelectorAll('.ixr-panel').forEach((p) => { p.hidden = p.id !== `ixr-tp-${k}`; });
    try { localStorage.setItem(TAB_KEY, k); } catch (e) { /* private mode */ }
    enter();
  }
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-ixr-tab]');
    if (t) { showTab(t.dataset.ixrTab); return; }
    const c = e.target.closest('[data-ixr-player]');
    if (c) {
      root.querySelectorAll('[data-ixr-player]').forEach((b) => b.setAttribute('aria-pressed', b === c));
      root.querySelectorAll('[data-ixr-pcard]').forEach((a) => { a.hidden = a.dataset.ixrPcard !== c.dataset.ixrPlayer; });
    }
  });
  root.addEventListener('keydown', (e) => {
    const t = e.target.closest('[data-ixr-tab]');
    if (!t || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const all = [...root.querySelectorAll('[data-ixr-tab]')];
    const i = all.indexOf(t);
    /* right-to-left: ArrowLeft moves to the next tab */
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + (e.key === 'ArrowLeft' ? 1 : -1) + all.length) % all.length;
    e.preventDefault();
    showTab(all[next].dataset.ixrTab, true);
  });

  /* ---------- motion: a short staggered rise each time the view opens ---------- */
  function enter() {
    const box = root.querySelector('.ixr');
    if (!box) return;
    box.classList.remove('ixr-enter');
    void box.offsetWidth; /* restart */
    box.classList.add('ixr-enter');
  }

  render();
  document.addEventListener('ix:view', (e) => { if (e.detail?.view === VIEW) enter(); });
})();
