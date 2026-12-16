/* Shared helpers. Classic script (not a module) so index.html works from file://. */
(function () {
  'use strict';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const fmt = (n, digits = 0) =>
    Number(n).toLocaleString('he-IL', { minimumFractionDigits: digits, maximumFractionDigits: digits });

  const pct = (part, whole, digits = 0) => (whole > 0 ? fmt((part / whole) * 100, digits) + '%' : '—');

  const per = (part, whole, digits = 2) => (whole > 0 ? fmt(part / whole, digits) : '—');

  const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));

  /* EA stores kit colours as 24-bit integers. */
  const intToHex = (v) => '#' + num(v).toString(16).padStart(6, '0');

  const CREST_BASE =
    'https://eafc24.content.easports.com/fifa/fltOnlineAssets/24B23FDE-7835-41C2-87A2-F453DFDB2E82/2024/fcweb/crests/256x256/l';
  const crestUrl = (assetId) => CREST_BASE + encodeURIComponent(assetId) + '.png';

  const DATE_FMT = new Intl.DateTimeFormat('he-IL', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem',
  });
  const formatDate = (unixSeconds) => DATE_FMT.format(new Date(unixSeconds * 1000));

  /* Hebrew relative time with the singular/dual forms Intl gets wrong ("לפני שעה (1)"). */
  const HE_UNITS = [
    { secs: 31557600, one: 'שנה', two: 'שנתיים', many: 'שנים' },
    { secs: 2629800, one: 'חודש', two: 'חודשיים', many: 'חודשים' },
    { secs: 604800, one: 'שבוע', two: 'שבועיים', many: 'שבועות' },
    { secs: 86400, one: 'יום', two: 'יומיים', many: 'ימים' },
    { secs: 3600, one: 'שעה', two: 'שעתיים', many: 'שעות' },
    { secs: 60, one: 'דקה', two: 'שתי דקות', many: 'דקות' },
  ];
  const timeAgo = (unixSeconds) => {
    const diff = Math.max(0, Date.now() / 1000 - unixSeconds);
    const unit = HE_UNITS.find((u) => diff >= u.secs);
    if (!unit) return 'עכשיו';
    const n = Math.floor(diff / unit.secs);
    if (n === 1) return unit.one === 'יום' ? 'אתמול' : `לפני ${unit.one}`;
    if (n === 2) return `לפני ${unit.two}`;
    return `לפני ${n} ${unit.many}`;
  };

  /* W-D-L as three labelled numbers, so the order never depends on text direction. */
  const recordHtml = (w, d, l) =>
    `<span class="wdl"><span class="wdl-w">${fmt(w)}<small>נ׳</small></span><span class="wdl-d">${fmt(d)}<small>ת׳</small></span><span class="wdl-l">${fmt(l)}<small>ה׳</small></span></span>`;

  const POSITIONS = {
    goalkeeper: 'שוער', defender: 'מגן', midfielder: 'קשר', forward: 'חלוץ',
  };
  const posLabel = (p) => POSITIONS[String(p).toLowerCase()] || p || '—';

  /* EA nation ids for the nations present in this squad; unknown ids fall back to the number. */
  const NATIONS = { 14: 'אנגליה', 18: 'צרפת', 21: 'גרמניה', 26: 'ישראל', 27: 'איטליה', 45: 'ספרד', 54: 'ברזיל' };
  const nationLabel = (id) => NATIONS[num(id)] || `מדינה ${esc(id)}`;

  const RESULT_LABEL = { W: 'ניצחון', D: 'תיקו', L: 'הפסד' };
  const RESULT_SHORT = { W: 'נ', D: 'ת', L: 'ה' };

  /* Score text that stays "ours–theirs" left-to-right inside Hebrew text. */
  const scoreText = (gf, ga) => `\u2066${gf}–${ga}\u2069`;

  /* Colour lines on the version 9 scale (window.HB.RATING_LINES, js/performance.js: chipHigh 8.8, good 8); util.js loads first, so they are read when used. */
  const ratingClass = (r) => { const L = (window.HB && window.HB.RATING_LINES) || { chipHigh: 8.8, good: 8 }; return r >= L.chipHigh ? 'r-high' : r >= L.good ? 'r-mid' : 'r-low'; };

  const $ = (sel, root = document) => root.querySelector(sel);

    /** Replays a short fade on an element whose content just changed after a pick (skipped under reduced motion by CSS). */
  function freshen(el) {
    if (!el) return;
    el.classList.remove('fade-in');
    void el.offsetWidth; /* restart the animation */
    el.classList.add('fade-in');
  }

  /* FIFA names (the name in the game) for our players, so every table and text shows the same name. */
  const displayNames = new Map();
  function setDisplayNames(squad) {
    squad.forEach((p) => displayNames.set(p.tag, p.proName || p.tag));
  }
  const displayName = (tag) => displayNames.get(tag) || tag;

  /* EA's API numbers leagues 1-6 where the game shows Elite and Division 1-5: 1 is Elite, 2 is Division 1 ... 6 is Division 5. */
  const gameDivision = (api) => { const n = Number(api) || 0; return n <= 0 ? 0 : n === 1 ? 'elite' : n - 1; };
  const divisionLabel = (api) => { const g = gameDivision(api); return g === 'elite' ? 'אליטה' : g ? `ליגה ${g}` : '—'; };

  /*
   * The names the coach calls our players by, keyed by gamertag. The one place for them: the coach's texts use these,
   * the tables keep the in-game names. A player without an entry is called by his in-game name, never by an invented one.
   */
  const CALL_NAMES = { MaccabiTLV1906_: 'נדב', shlomiii1500: 'שלומי', Noam_k_: 'נועם', Nana_Classic: 'שולמן', GARZEN1312: 'נתנאל', MaTzLeMa: 'יובל', agatzi: 'אגצי', Biton1996: 'ביטון' };
  /* The coach: a character, written by Claude. */
  const COACH = { name: 'אבי נמני', avatar: 'assets/coach.webp' };
  /* Who is talking, above every coach text, and the note under it that says it is written by Claude. */
  const coachByline = () => `<p class="coach-by"><img src="${COACH.avatar}" width="96" height="96" alt="" loading="lazy"><span><b>${COACH.name}</b> המאמן</span></p>`;
  /* The assistant coach: a character too, written by Claude. The picture is an invented person made from a description. */
  const ASSISTANT = { name: 'יואב זיו', avatar: 'assets/assistant.webp' };
  const staffByline = () => `<div class="staff-by">${coachByline()}<p class="coach-by"><img src="${ASSISTANT.avatar}" width="96" height="96" alt="" loading="lazy"><span><b>${ASSISTANT.name}</b> עוזר המאמן</span></p></div>`;
  const staffNote = (model, source) => `נכתב על ידי Claude (${esc(model || '')}) בדמות המאמן ${COACH.name} ובדמות עוזר המאמן ${ASSISTANT.name}, ${source}.`;
  /* Every saved match was re-rated with rating version 8 on 2026-12-14, and again with version 9 (EA's score in the rating)
     on 2026-12-16; the coach's older texts were not rewritten (owner's choice). A text written before that says so,
     because a rating it mentions can differ from today's. */
  const RATING_TEXTS_FROM = Date.parse('2026-12-16T04:00:00Z');
  const oldRatingNote = (generatedAt) => { const t = Date.parse(generatedAt || ''); return Number.isFinite(t) && t < RATING_TEXTS_FROM ? ' הטקסט נכתב לפני עדכון שיטת הדירוג, ולכן דירוג שמוזכר בו יכול להיות שונה מהדירוג שמוצג היום.' : ''; };
  const coachNote = (model, source = 'מתוך הנתונים בלבד', generatedAt = '') => `נכתב על ידי Claude (${esc(model || '')}) בדמות המאמן ${COACH.name}, ${source}.${oldRatingNote(generatedAt)}`;

  /* Animated football-star avatars made from the players' own photos (Higgsfield). Keyed by gamertag. */
  const AVATARS = { MaccabiTLV1906_: 'punisher', Noam_k_: 'radical', GARZEN1312: 'garzen', MaTzLeMa: 'matzlema', shlomiii1500: 'bigcohen', agatzi: 'agatzi', Nana_Classic: 'ssiner' };
  const avatarHtml = (tag, cls = 'avatar') => (AVATARS[tag]
    ? `<img class="${cls}" src="assets/avatars/${AVATARS[tag]}.webp" width="256" height="256" alt="" loading="lazy">`
    : '');

  window.HB = Object.assign(window.HB || {}, {
    avatarHtml,
    CALL_NAMES, COACH, coachByline, coachNote, oldRatingNote, ASSISTANT, staffByline, staffNote,
    gameDivision,
    divisionLabel,
    setDisplayNames,
    displayName,
    freshen,
    esc, num, fmt, pct, per, signed, intToHex, crestUrl, formatDate, timeAgo,
    posLabel, nationLabel, scoreText, recordHtml, RESULT_LABEL, RESULT_SHORT, ratingClass, $,
  });
})();
