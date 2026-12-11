/* Hand-rolled SVG charts. Every interactive mark carries data-tip; app.js wires one shared tooltip. */
(function () {
  'use strict';
  const { esc, fmt, formatDate } = window.HB;

  const svg = (w, h, body, label) =>
    `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">${body}</svg>`;

  /* Rounded only at the data end (away from the baseline). */
  function barPath(x, y, w, h, up, r = 4) {
    const rr = Math.min(r, w / 2, Math.abs(h));
    if (h <= 0) return '';
    return up
      ? `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
      : `M${x},${y}V${y + h - rr}Q${x},${y + h} ${x + rr},${y + h}H${x + w - rr}Q${x + w},${y + h} ${x + w},${y + h - rr}V${y}Z`;
  }

  const shortName = (name, max = 11) => (name.length > max ? name.slice(0, max - 1) + '…' : name);

  /**
   * One column per match: our goals rise above the line, the opponent's drop below it.
   * Under each column: opponent crest, name, score chip (coloured by result) and date. Oldest on the right (RTL).
   */
  function goalsChart(matches) {
    const list = [...matches].sort((a, b) => a.timestamp - b.timestamp);
    if (!list.length) return '<p class="empty">אין משחקים שמורים עדיין. הריצו את fetch-data.sh.</p>';
    const { crestUrl, RESULT_LABEL } = window.HB;
    const W = 760, padX = 30, top = 26, plot = 210, footer = 118;
    const H = top + plot + footer;
    const mid = top + plot / 2;
    const max = Math.max(4, ...list.map((m) => Math.max(m.gf, m.ga)));
    const scale = (plot / 2 - 18) / max;
    const slot = (W - padX * 2) / list.length;
    const bw = Math.min(30, slot * 0.5);
    const ticks = [2, 4, 6, 8, 10].filter((g) => g <= max);
    const grid = ticks.map((g) => `<line class="grid" x1="${padX}" x2="${W - padX}" y1="${mid - g * scale}" y2="${mid - g * scale}"/>
        <line class="grid" x1="${padX}" x2="${W - padX}" y1="${mid + g * scale}" y2="${mid + g * scale}"/>
        <text class="tick" x="${W - padX + 8}" y="${mid - g * scale + 4}">${g}</text>
        <text class="tick" x="${W - padX + 8}" y="${mid + g * scale + 4}">${g}</text>`).join('');
    const cols = list.map((m, i) => {
      const cx = W - padX - slot * (i + 0.5);
      const x = cx - bw / 2;
      const fy = top + plot + 10;
      const tip = `${formatDate(m.timestamp)} · The Hebrews ${window.HB.scoreText(m.gf, m.ga)} ${m.opponent.name} · ${RESULT_LABEL[m.result]}`;
      const crest = m.opponent.crest
        ? `<image href="${esc(crestUrl(m.opponent.crest))}" x="${cx - 14}" y="${fy}" width="28" height="28"/>`
        : `<circle class="crest-ph" cx="${cx}" cy="${fy + 14}" r="12"/>`;
      return `<g class="mark mark-link" data-tip="${esc(tip)}" data-open-match="${esc(m.id)}" role="link" aria-label="${esc(tip)}" tabindex="0">
        <rect class="hit" x="${cx - slot / 2}" y="4" width="${slot}" height="${H - 8}"/>
        <path class="bar-gf" d="${barPath(x, mid - 1 - m.gf * scale, bw, m.gf * scale, true)}"/>
        <path class="bar-ga" d="${barPath(x, mid + 1, bw, m.ga * scale, false)}"/>
        <text class="val" x="${cx}" y="${mid - m.gf * scale - 7}">${m.gf}</text>
        <text class="val val-ga" x="${cx}" y="${mid + m.ga * scale + 17}">${m.ga}</text>
        ${crest}
        <text class="opp-name" x="${cx}" y="${fy + 44}" direction="ltr">${esc(shortName(m.opponent.name))}</text>
        <rect class="chip chip-${m.result}" x="${cx - 22}" y="${fy + 52}" width="44" height="22" rx="11"/>
        <text class="chip-text" x="${cx}" y="${fy + 67}" direction="ltr">${m.gf}–${m.ga}</text>
        <text class="opp-date" x="${cx}" y="${fy + 92}">${esc(formatDate(m.timestamp).split(',')[0])}</text>
      </g>`;
    }).join('');
    const axis = `<line class="axis" x1="${padX}" x2="${W - padX}" y1="${mid}" y2="${mid}"/>
      <text class="axis-label" x="${padX}" y="${top - 8}" text-anchor="start">↑ כבשנו</text>
      <text class="axis-label" x="${padX}" y="${top + plot - 2}" text-anchor="start">↓ ספגנו</text>`;
    return svg(W, H, grid + axis + cols, 'שערים שכבשנו וספגנו בכל משחק');
  }

  /** Horizontal stacked bars, goals then assists, one row per player. */
  function goalsAssistsChart(squad) {
    const rows = [...squad].sort((a, b) => b.goals + b.assists - (a.goals + a.assists));
    const W = 720, rowH = 34, labelW = 150, padR = 56;
    const H = rows.length * rowH + 8;
    const max = Math.max(1, ...rows.map((r) => r.goals + r.assists));
    const span = W - labelW - padR;
    const body = rows.map((r, i) => {
      const y = i * rowH + 6;
      const gw = (r.goals / max) * span;
      const aw = (r.assists / max) * span;
      const xRight = W - labelW;
      const tip = `${r.proName}: ${fmt(r.goals)} שערים, ${fmt(r.assists)} בישולים ב-${fmt(r.games)} משחקים`;
      return `<g class="mark" data-tip="${esc(tip)}" tabindex="0">
        <rect class="hit" x="0" y="${y - 3}" width="${W}" height="${rowH}"/>
        <text class="row-label" x="${W}" y="${y + 17}">${esc(r.proName)}</text>
        <rect class="bar-goals" x="${xRight - gw}" y="${y + 4}" width="${Math.max(gw - 1, 0)}" height="18" rx="2"/>
        <rect class="bar-assists" x="${xRight - gw - aw}" y="${y + 4}" width="${Math.max(aw - 1, 0)}" height="18" rx="3"/>
        <text class="val val-end" x="${xRight - gw - aw - 8}" y="${y + 18}">${fmt(r.goals + r.assists)}</text>
      </g>`;
    }).join('');
    return svg(W, H, body, 'שערים ובישולים לכל שחקן');
  }

  /** Small rating sparkline, oldest on the right. */
  function sparkline(ratings) {
    if (!ratings || ratings.length < 2) return '';
    const W = 120, H = 34, pad = 4;
    const lo = 5, hi = 10;
    const pts = ratings.map((p, i) => {
      const x = W - pad - (i / (ratings.length - 1)) * (W - pad * 2);
      const y = H - pad - ((Math.min(hi, Math.max(lo, p.r)) - lo) / (hi - lo)) * (H - pad * 2);
      return [x, y, p.r];
    });
    const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
    const last = pts[pts.length - 1];
    const label = `ציונים: ${ratings.map((p) => p.r.toFixed(1)).join(', ')}`;
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">
      <line class="spark-ref" x1="${pad}" x2="${W - pad}" y1="${H - pad - ((7 - lo) / (hi - lo)) * (H - pad * 2)}" y2="${H - pad - ((7 - lo) / (hi - lo)) * (H - pad * 2)}"/>
      <path class="spark-line" d="${line}"/>
      <circle class="spark-dot" cx="${last[0]}" cy="${last[1]}" r="4"/>
    </svg>`;
  }

  /** Radar on 0..1 values. axes: [{label, value, display}] */
  function radar(axes, label) {
    const S = 180, c = S / 2, R = 62;
    const angle = (i) => (Math.PI * 2 * i) / axes.length - Math.PI / 2;
    const pt = (i, v) => [c + Math.cos(angle(i)) * R * v, c + Math.sin(angle(i)) * R * v];
    const rings = [0.5, 1].map((v) => `<polygon class="radar-ring" points="${axes.map((_, i) => pt(i, v).join(',')).join(' ')}"/>`).join('');
    const spokes = axes.map((_, i) => `<line class="radar-spoke" x1="${c}" y1="${c}" x2="${pt(i, 1)[0]}" y2="${pt(i, 1)[1]}"/>`).join('');
    const shape = `<polygon class="radar-shape" points="${axes.map((a, i) => pt(i, Math.max(0.04, a.value)).join(',')).join(' ')}"/>`;
    const labels = axes.map((a, i) => {
      const [x, y] = pt(i, 1.32);
      return `<text class="radar-label" x="${x}" y="${y}">${esc(a.label)}</text>`;
    }).join('');
    return `<svg class="radar" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" role="img" aria-label="${esc(label)}">${rings}${spokes}${shape}${labels}</svg>`;
  }

  /** Single W/D/L bar with a 2px gap between segments. */
  function recordBar(w, d, l) {
    const total = w + d + l || 1;
    const seg = (cls, n, name) =>
      n ? `<span class="rb-seg ${cls}" style="flex-grow:${n}" data-tip="${esc(`${name}: ${fmt(n)} (${fmt((n / total) * 100, 1)}%)`)}" tabindex="0"></span>` : '';
    return `<div class="record-bar" role="img" aria-label="${fmt(w)} ניצחונות, ${fmt(d)} תיקו, ${fmt(l)} הפסדים">
      ${seg('rb-w', w, 'ניצחונות')}${seg('rb-d', d, 'תיקו')}${seg('rb-l', l, 'הפסדים')}</div>`;
  }

  window.HB = Object.assign(window.HB, { goalsChart, goalsAssistsChart, sparkline, radar, recordBar });
})();
