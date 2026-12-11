/*
 * Hand-drawn 3D icons for the section headings, in the club colours. Plain SVG: no images, no outside service.
 * The depth comes from a darker copy of each shape set a little lower (the side), a lit gradient on the face,
 * and a soft highlight on top. Decorative only, so they are hidden from screen readers.
 */
(function () {
  'use strict';

  /* Shared gradients, added to the page once. Light comes from the top right (the start side in Hebrew). */
  const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
    <linearGradient id="hb3-gold" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff38a"/><stop offset=".55" stop-color="#f7de0a"/><stop offset="1" stop-color="#d9b400"/></linearGradient>
    <linearGradient id="hb3-royal" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6f95ff"/><stop offset=".55" stop-color="#2f5fe0"/><stop offset="1" stop-color="#1a3fae"/></linearGradient>
    <linearGradient id="hb3-white" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d6deef"/></linearGradient>
    <linearGradient id="hb3-navy" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2d4c9c"/><stop offset="1" stop-color="#0b1c46"/></linearGradient>
    <clipPath id="hb3-ball"><circle cx="32" cy="32" r="22"/></clipPath>
    <radialGradient id="hb3-shine" cx=".7" cy=".2" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  </defs></svg>`;

  const SIDE = { gold: '#a88a00', royal: '#122d80', white: '#9aa8c6', navy: '#06112c' };

  /** A shape with depth: a darker copy 3 units lower, the lit face, and a highlight clipped to the face. */
  const solid = (d, tone) => `<path d="${d}" fill="${SIDE[tone]}" transform="translate(0 3)"/><path d="${d}" fill="url(#hb3-${tone})"/>`;
  const shine = (d) => `<path d="${d}" fill="url(#hb3-shine)"/>`;

  /* Points of a regular pentagon around (cx, cy), pointing up. */
  const pentagon = (cx, cy, r, turn = 0) => Array.from({ length: 5 }, (_, i) => {
    const a = ((-90 + turn + i * 72) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
  const poly = (pts) => `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}z`;

  function ballPatches() {
    const inner = pentagon(32, 32, 8);
    const outer = pentagon(32, 32, 22, 36).map(([x, y]) => pentagon(x, y, 8, 36));
    const seams = inner.map(([x, y], i) => {
      const [ox, oy] = pentagon(32, 32, 16, 0)[i];
      return `M${x.toFixed(1)} ${y.toFixed(1)}L${ox.toFixed(1)} ${oy.toFixed(1)}`;
    }).join('');
    return `<path d="${poly(inner)}" fill="url(#hb3-navy)"/>${outer.map((p) => `<path d="${poly(p)}" fill="url(#hb3-navy)"/>`).join('')}`
      + `<path d="${seams}" stroke="#0f2557" stroke-width="2" fill="none"/>`;
  }

  const ICONS = {
    /* A crest: the club's shield with a stripe. */
    overview: solid('M32 6 52 13v17c0 13-9 22-20 27C21 52 12 43 12 30V13z', 'royal')
      + '<path d="M32 12v39c-8-4-14-11-14-21V17z" fill="url(#hb3-gold)" opacity=".95"/>'
      + shine('M32 6 52 13v8C40 18 26 18 12 21v-8z'),
    /* A trophy. */
    awards: solid('M20 10h24v12c0 9-5 15-12 15s-12-6-12-15z', 'gold')
      + '<path d="M20 14h-6c0 7 3 11 8 12M44 14h6c0 7-3 11-8 12" fill="none" stroke="#c9a400" stroke-width="3.5" stroke-linecap="round"/>'
      + solid('M28 37h8v8h-8z', 'gold')
      + solid('M19 45h26a2 2 0 0 1 2 2v5H17v-5a2 2 0 0 1 2-2z', 'navy')
      + shine('M20 10h24v5c-8 3-16 3-24 0z'),
    /* A coach's whistle. */
    coach: solid('M30 22h24a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H38a14 14 0 1 1-8-12z', 'gold')
      + '<circle cx="26" cy="38" r="5.5" fill="url(#hb3-navy)"/>'
      + '<path d="M14 24c-4-4-7-9-6-14" fill="none" stroke="#2f5fe0" stroke-width="3" stroke-linecap="round"/>'
      + shine('M30 22h24a3 3 0 0 1 3 3v2H24a14 14 0 0 1 6-5z'),
    /* A podium with three steps. */
    standings: solid('M24 18h16v38H24z', 'gold')
      + solid('M8 30h16v26H8z', 'royal')
      + solid('M40 36h16v20H40z', 'royal')
      + '<path d="m32 22 1.8 3.7 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6z" fill="#0f2557"/>'
      + shine('M24 18h16v8H24z'),
    /* A football: a dark pentagon in the middle and five more cut off by the edge, joined by seams. */
    matches: '<circle cx="32" cy="35" r="22" fill="#9aa8c6"/><circle cx="32" cy="32" r="22" fill="url(#hb3-white)"/>'
      + `<g clip-path="url(#hb3-ball)">${ballPatches()}</g>`
      + shine('M14 24a22 22 0 0 1 34-6c-10-2-22 0-34 6z'),
    /* A team shirt. */
    squad: solid('M22 8 12 13 6 25l8 5 4-6v30h28V24l4 6 8-5-6-12-10-5c-2 5-6 7-10 7s-8-2-10-7z', 'royal')
      + '<path d="M29 20h6v34h-6z" fill="url(#hb3-gold)"/>'
      + shine('M22 8 12 13 9 19c8-4 18-5 27-2l6-7c-2 5-6 7-10 7s-8-2-10-7z'),
    /* A stats table. */
    table: solid('M10 12h44a4 4 0 0 1 4 4v32a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4z', 'white')
      + '<path d="M6 16a4 4 0 0 1 4-4h44a4 4 0 0 1 4 4v6H6z" fill="url(#hb3-royal)"/>'
      + '<path d="M6 32h52M6 42h52M24 22v30" stroke="#b7c3dd" stroke-width="2"/>'
      + '<path d="M30 28h20M30 38h14M30 48h18" stroke="#2f5fe0" stroke-width="3" stroke-linecap="round"/>'
      + shine('M10 12h44a4 4 0 0 1 4 4v3H6v-3a4 4 0 0 1 4-4z'),
    /* A star: records and leaders. */
    records: solid('m32 6 7.6 15.5 17 2.5-12.3 12 2.9 17L32 45l-15.2 8 2.9-17L7.4 24l17-2.5z', 'gold')
      + shine('m32 6 7.6 15.5 17 2.5-4 4C40 24 26 24 12 28l-4.6-4 17-2.5z'),
  };

  const icon = (key) => `<svg class="ic3d" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${ICONS[key]}</svg>`;

  /** Adds the shared gradients and puts an icon before each section heading that has one. */
  function renderIcons() {
    if (!document.getElementById('hb3-gold')) document.body.insertAdjacentHTML('afterbegin', DEFS);
    Object.keys(ICONS).forEach((key) => {
      const h = document.getElementById(`${key}-h`);
      if (h && !h.querySelector('.ic3d')) h.insertAdjacentHTML('afterbegin', icon(key));
    });
  }

  window.HB = Object.assign(window.HB || {}, { renderIcons });
})();
