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
  const RUNNERS = 5;      /* runners-up listed under the record */
  const HOLDERS_SHOWN = 4; /* co-holders shown in full before "ועוד" */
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
    { key: 'beats', title: 'עקיפות שחקן', code: 'PLAYERS BEATEN', unit: (n) => plural(n, 'עקיפה', 'עקיפות') },
    { key: 'dribbles', title: 'דריבלים מוצלחים', code: 'DRIBBLES', unit: (n) => plural(n, 'דריבל', 'דריבלים') },
    { key: 'ourRating', title: 'הדירוג שלנו', code: 'OUR RATING', unit: () => 'מתוך 10', comp: true, decimal: true, note: 'הדירוג שלנו מ-1 עד 10, רק במשחקי ליגה ופלייאוף. משחקי ידידות לא מדורגים.' },
    { key: 'eaRating', title: 'ציון EA', code: 'EA MATCH RATING', unit: () => 'מתוך 10 (EA)', decimal: true, note: 'הציון ש-EA נותנת בסוף המשחק. הוא של EA ולא נכנס לדירוג שלנו.' },
  ];

  /* ---------- data ---------- */
  const matches = HB.buildMatches(window.HEBREWS_DATA); /* newest first, 0-second lines already out */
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
          ...Object.fromEntries(CATS.filter((c) => !c.comp && c.key !== 'eaRating').map((c) => [c.key, p[c.key] || 0])),
          ourRating: rated ? HB.toRating(HB.performanceIndex(p, m).score) : null,
          eaRating: p.rating || null,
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

  /* ---------- one record card ---------- */
  function recordCard(cat, i) {
    const list = ranked(cat);
    if (!list.length) return '';
    const best = list[0].value;
    const holders = list.filter((r) => r.value === best);
    const rest = list.slice(holders.length);
    const shared = holders.length > 1;

    const holderRows = holders.slice(0, HOLDERS_SHOWN).map((r) => `<li class="ixr-holder">
        ${avatar(r.tag, 'ixr-av')}
        <div class="ixr-holder__text">${playerLink(r.tag)}${matchLink(r.match)}</div>
      </li>`).join('');
    const moreHolders = holders.length > HOLDERS_SHOWN ? `<p class="ixr-more">ועוד ${fmt(holders.length - HOLDERS_SHOWN)} ${plural(holders.length - HOLDERS_SHOWN, 'הופעה', 'הופעות')} עם אותו שיא</p>` : '';

    /* Runners-up: shared ranks; a tie that runs past the cut-off is said. */
    const shown = rest.slice(0, RUNNERS);
    const cutValue = shown.length ? shown[shown.length - 1].value : null;
    const beyond = cutValue === null ? 0 : rest.slice(RUNNERS).filter((r) => r.value === cutValue).length;
    const rankOf = (r) => 1 + list.filter((x) => x.value > r.value).length;
    const runnerRows = shown.map((r) => `<li class="ixr-runner">
        <span class="ixr-runner__rank" aria-label="מקום ${rankOf(r)}">${rankOf(r)}</span>
        <div class="ixr-runner__who">${playerLink(r.tag)}${matchLine(r.match)}</div>
        <span class="ixr-runner__val"><b class="ixr-num">${esc(valueText(cat, r.value))}</b> <small>${esc(cat.unit(r.value))}</small></span>
      </li>`).join('');

    const scope = cat.comp ? `${fmt((counts.league || 0) + (counts.playoff || 0))} משחקי ליגה ופלייאוף` : `${fmt(matches.length)} משחקים`;
    return `<article class="ixr-card" style="--i:${i}" aria-labelledby="ixr-c-${esc(cat.key)}">
      <header class="ixr-card__head">
        <h3 class="ixr-card__title" id="ixr-c-${esc(cat.key)}">${esc(cat.title)}</h3>
        <span class="ixr-card__code" lang="en">${esc(cat.code)}</span>
      </header>
      <div class="ixr-card__body">
        <p class="ixr-value"><b class="ixr-num">${esc(valueText(cat, best))}</b><span class="ixr-value__unit">${esc(cat.unit(best))} במשחק אחד</span>${shared ? `<span class="ixr-shared">שיא משותף ל-${fmt(holders.length)} ${plural(holders.length, 'הופעה', 'הופעות')}</span>` : ''}</p>
        <ul class="ixr-holders">${holderRows}</ul>${moreHolders}
        ${cat.note ? `<p class="ixr-note">${esc(cat.note)}</p>` : ''}
        ${runnerRows ? `<p class="ixr-sub">הבאים בתור</p><ol class="ixr-runners">${runnerRows}</ol>` : ''}
        ${beyond ? `<p class="ixr-more">ועוד ${fmt(beyond)} ${plural(beyond, 'הופעה', 'הופעות')} עם ${esc(valueText(cat, cutValue))} ${esc(cat.unit(cutValue))}</p>` : ''}
      </div>
      <p class="ixr-card__foot">מתוך ${esc(scope)} שמורים</p>
    </article>`;
  }

  /* ---------- team records (match level) ---------- */
  function teamCard(title, code, list, valueHtml, i) {
    if (!list.length) return '';
    return `<article class="ixr-card ixr-card--team" style="--i:${i}" aria-label="${esc(title)}">
      <header class="ixr-card__head"><h3 class="ixr-card__title">${esc(title)}</h3><span class="ixr-card__code" lang="en">${esc(code)}</span></header>
      <div class="ixr-card__body">
        ${valueHtml}
        <ul class="ixr-holders">${list.map((m) => `<li class="ixr-holder ixr-holder--team">${matchLink(m)}</li>`).join('')}</ul>
      </div>
    </article>`;
  }
  function teamRecords(start) {
    if (!matches.length) return '';
    const oldest = (a, b) => a.timestamp - b.timestamp;
    const wins = matches.filter((m) => m.result === 'W');
    const margin = wins.length ? Math.max(...wins.map((m) => m.gf - m.ga)) : 0;
    const bigWins = wins.filter((m) => m.gf - m.ga === margin).sort(oldest);
    const most = Math.max(...matches.map((m) => m.gf));
    const mostGoals = most > 0 ? matches.filter((m) => m.gf === most).sort(oldest) : [];
    const cards = [
      teamCard('הניצחון הגדול', 'BIGGEST WIN', bigWins,
        `<p class="ixr-value"><b class="ixr-num">${fmt(margin)}</b><span class="ixr-value__unit">${plural(margin, 'שער הפרש', 'שערי הפרש')}</span>${bigWins.length > 1 ? `<span class="ixr-shared">${fmt(bigWins.length)} משחקים</span>` : ''}</p>`, start),
      teamCard('הכי הרבה שערים במשחק', 'MOST GOALS', mostGoals,
        `<p class="ixr-value"><b class="ixr-num">${fmt(most)}</b><span class="ixr-value__unit">${plural(most, 'שער שלנו', 'שערים שלנו')} במשחק אחד</span>${mostGoals.length > 1 ? `<span class="ixr-shared">${fmt(mostGoals.length)} משחקים</span>` : ''}</p>`, start + 1),
    ].join('');
    return cards ? `<section class="ixr-block" aria-labelledby="ixr-team-h">
        <h2 class="ixr-block__title" id="ixr-team-h">שיאי הקבוצה במשחק</h2>
        <div class="ixr-grid ixr-grid--team">${cards}</div>
      </section>` : '';
  }

  /* ---------- each player's own bests ---------- */
  const SHORT = { goals: 'שערים', assists: 'בישולים', secondAssists: 'בישולים שניים', throughBalls: 'כדורי עומק', interceptions: 'חטיפות', tacklesmade: 'תיקולים', possessionWon: 'זכיות בכדור', shotsOn: 'בעיטות למסגרת', passesmade: 'מסירות מוצלחות', beats: 'עקיפות שחקן', dribbles: 'דריבלים', ourRating: 'הדירוג שלנו', eaRating: 'ציון EA (של EA, לא בדירוג שלנו)' };
  function playerBests(start, cats) {
    const records = Object.fromEntries(cats.map((c) => [c.key, ranked(c)[0]?.value ?? null]));
    const byTag = new Map();
    rows.forEach((r) => byTag.set(r.tag, [...(byTag.get(r.tag) || []), r]));
    const players = [...byTag.entries()].sort((a, b) => b[1].length - a[1].length || name(a[0]).localeCompare(name(b[0])));
    const cardsHtml = players.map(([tag, list], idx) => {
      const held = [];
      const cells = cats.map((c) => {
        const own = list.filter((r) => typeof r.values[c.key] === 'number' && r.values[c.key] > 0)
          .sort((a, b) => b.values[c.key] - a.values[c.key] || a.match.timestamp - b.match.timestamp)[0];
        const label = `<span class="ixr-cell__k">${esc(SHORT[c.key])}</span>`;
        if (!own) {
          const none = c.comp && !list.some((r) => r.values.ourRating !== null) ? 'לא שיחק ליגה או פלייאוף' : 'אין עדיין';
          return `<li class="ixr-cell is-empty${c.key === 'eaRating' ? ' ixr-cell--wide' : ''}">${label}<span class="ixr-cell__v">0</span><span class="ixr-sr">${esc(none)}</span></li>`;
        }
        const v = own.values[c.key];
        const isRecord = v === records[c.key];
        if (isRecord) held.push(c.title);
        const m = own.match;
        return `<li class="ixr-cell${isRecord ? ' is-record' : ''}${c.key === 'eaRating' ? ' ixr-cell--wide' : ''}"><a href="#match-${esc(m.id)}" data-open-match="${esc(m.id)}" aria-label="${esc(`${c.title}: ${valueText(c, v)} ${c.unit(v)}, מול ${m.opponent.name}, ${dateText(m.timestamp)}${isRecord ? ', שיא הקבוצה' : ''}`)}" title="${esc(`מול ${m.opponent.name} · ${dateText(m.timestamp)}`)}">${label}<span class="ixr-cell__v ixr-num">${esc(valueText(c, v))}</span></a></li>`;
      }).join('');
      const games = list.length;
      const rated = list.filter((r) => r.values.ourRating !== null).length;
      return `<article class="ixr-pcard" style="--i:${start + idx}" aria-labelledby="ixr-p-${idx}">
        <header class="ixr-pcard__head">
          ${avatar(tag, 'ixr-av ixr-av--sm')}
          <div class="ixr-pcard__who">
            <h3 class="ixr-pcard__name" id="ixr-p-${idx}">${playerLink(tag)}</h3>
            <p class="ixr-pcard__meta">${fmt(games)} ${plural(games, 'משחק שמור', 'משחקים שמורים')}${rated !== games ? `, ${fmt(rated)} מהם בליגה ופלייאוף` : ''}</p>
          </div>
          ${held.length ? `<span class="ixr-badge" title="${esc(held.join(', '))}"><b class="ixr-num">${fmt(held.length)}</b> ${plural(held.length, 'שיא קבוצה', 'שיאי קבוצה')}</span>` : ''}
        </header>
        <ul class="ixr-cells">${cells}</ul>
      </article>`;
    }).join('');
    return `<section class="ixr-block" aria-labelledby="ixr-players-h">
      <h2 class="ixr-block__title" id="ixr-players-h">השיא של כל שחקן</h2>
      <p class="ixr-block__sub">המשחק הכי טוב של כל שחקן בכל נתון. המספר הוא כמות במשחק אחד (בדירוג ובציון EA: מתוך 10). מסומן בירוק: שיא הקבוצה. לחיצה על מספר פותחת את המשחק.</p>
      <div class="ixr-grid ixr-grid--players">${cardsHtml}</div>
    </section>`;
  }

  /* ---------- page ---------- */
  function render() {
    const cats = CATS.filter((c) => ranked(c).length);
    const typeParts = (HB.MATCH_TYPES || []).filter((t) => counts[t.key]).map((t) => `${fmt(counts[t.key])} ${t.label}`).join(', ');
    const recordCards = cats.map((c, i) => recordCard(c, i)).join('');
    root.innerHTML = `<div class="ixr wrap">
      <p class="ixr-intro">השיא של משחק אחד בכל נתון, מכל ${fmt(matches.length)} המשחקים השמורים (${esc(typeParts)}). שחקן שלא שיחק במשחק לא נספר. כל שיא מראה באיזה משחק נקבע ומאיזה סוג. הדירוג שלנו נספר רק בליגה ובפלייאוף.</p>
      <section class="ixr-block" aria-labelledby="ixr-records-h">
        <h2 class="ixr-block__title" id="ixr-records-h">שיאי משחק בודד</h2>
        <div class="ixr-grid">${recordCards}</div>
      </section>
      ${teamRecords(cats.length)}
      ${playerBests(cats.length + 2, cats)}
    </div>`;
  }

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
