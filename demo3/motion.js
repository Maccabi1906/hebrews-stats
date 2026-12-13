/* Hebrews Intelligence: motion layer (demo 3).
   Vanilla, no libraries, CSP-safe (no inline styles injected as <style>, no eval).
   Content is fully visible without this file: nothing is hidden until html has .ix-motion,
   and every hidden state is entered from JS right before it animates out of it.
   Hooks: 'intel:rendered', 'intel:reorder' {container}, 'intel:select' {row?}, .ix-drawer.is-open,
   .ix-kpi__value[data-value], .ix-kpi__spark, .ix-insight__step, .ix-rank__row[data-tag],
   [data-widget], .ix-top, .ix-status. Motion standard: Emil Kowalski (animate / animation-performance). */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  if (!root || typeof Element === 'undefined' || !Element.prototype.animate) return; // no WAAPI: stay static
  root.classList.add('ix-motion');

  /* ---------- tokens (read from tokens.css when present) ---------- */
  function token(name, fallback) {
    var v = '';
    try { v = getComputedStyle(root).getPropertyValue(name).trim(); } catch (e) { /* ignore */ }
    return v || fallback;
  }
  var EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
  var EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
  var EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)';
  function readTokens() {
    EASE_OUT = token('--ix-ease-out', EASE_OUT);
    EASE_IN_OUT = token('--ix-ease-in-out', EASE_IN_OUT);
    EASE_DRAWER = token('--ix-ease-drawer', EASE_DRAWER);
  }

  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function reduced() { return !!(mqReduce && mqReduce.matches); }

  /* A real spring (duration 0.5s, bounce 0.15), sampled into CSS linear(). Used for FLIP re-order. */
  var SPRING = (function () {
    var fallback = { easing: EASE_IN_OUT, duration: 520 };
    try {
      if (!(window.CSS && CSS.supports && CSS.supports('animation-timing-function', 'linear(0, 1)'))) return fallback;
      var visual = 0.5, bounce = 0.15;
      var k = Math.pow((2 * Math.PI) / visual, 2);
      var zeta = 1 - bounce;
      var w0 = Math.sqrt(k);
      var wd = w0 * Math.sqrt(1 - zeta * zeta);
      var x = function (t) { return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + (zeta * w0 / wd) * Math.sin(wd * t)); };
      var end = 0.2;
      while (end < 2 && (Math.abs(1 - x(end)) > 0.002 || Math.abs(1 - x(end + 0.02)) > 0.002)) end += 0.02;
      var pts = [];
      var n = 40;
      for (var i = 0; i <= n; i++) pts.push((i === n ? 1 : x((end * i) / n)).toFixed(4));
      return { easing: 'linear(' + pts.join(', ') + ')', duration: Math.round(end * 1000) };
    } catch (e) { return fallback; }
  })();

  /* ---------- pause everything while the tab is hidden ---------- */
  var live = new Set(); // WAAPI animations we started
  function track(anim) {
    if (!anim) return anim;
    live.add(anim);
    var drop = function () { live.delete(anim); };
    anim.addEventListener('finish', drop);
    anim.addEventListener('cancel', drop);
    if (doc.hidden) { try { anim.pause(); } catch (e) { /* ignore */ } }
    return anim;
  }
  function animate(el, frames, opts) {
    try { return track(el.animate(frames, opts)); } catch (e) { return null; }
  }

  // Pausable timers: remaining time is kept while hidden.
  var timers = new Set();
  function later(fn, ms) {
    var t = { fn: fn, left: ms, start: 0, id: 0 };
    function arm() {
      t.start = performance.now();
      t.id = setTimeout(function () { timers.delete(t); fn(); }, Math.max(0, t.left));
    }
    t.pause = function () { clearTimeout(t.id); t.left -= performance.now() - t.start; };
    t.resume = arm;
    t.cancel = function () { clearTimeout(t.id); timers.delete(t); };
    timers.add(t);
    if (!doc.hidden) arm();
    return t;
  }
  function wait(ms) { return new Promise(function (res) { later(res, ms); }); }

  doc.addEventListener('visibilitychange', function () {
    var hidden = doc.hidden;
    root.classList.toggle('ixm-hidden', hidden);
    live.forEach(function (a) { try { hidden ? a.pause() : a.play(); } catch (e) { /* ignore */ } });
    timers.forEach(function (t) { hidden ? t.pause() : t.resume(); });
  });
  root.classList.toggle('ixm-hidden', !!doc.hidden);

  /* ---------- helpers ---------- */
  function $all(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function isChart(el) {
    return !!(el && (el.hasAttribute('_echarts_instance_') || el.querySelector('[_echarts_instance_]')));
  }
  // Non-uniform stagger, 30-80ms between items, tightening as the list grows (Emil: choreograph).
  function stagger(i) { return Math.round(300 * (1 - Math.pow(0.84, i))); }

  /* ---------- 1. widget entrance ---------- */
  function enterWidgets(widgets) {
    var r = reduced();
    widgets.forEach(function (w, i) {
      var body = w.querySelector(':scope > .ix-widget__body') || w.querySelector('.ix-widget__body') || w;
      var frames = r
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }];
      animate(body, frames, {
        duration: r ? 200 : 300 + Math.min(i, 6) * 25, // 300-450ms
        delay: r ? 0 : stagger(i),
        easing: EASE_OUT,
        fill: 'backwards'
      });
    });
  }

  function clearSkeletons() {
    $all('.is-loading').forEach(function (el) { el.classList.remove('is-loading'); });
    $all('[aria-busy="true"]').forEach(function (el) {
      if (el.closest('.ix-app, .ix-widget')) el.setAttribute('aria-busy', 'false');
    });
  }

  /* ---------- 2. KPI count-up / tween ---------- */
  var NUM_RE = /[-−]?\d[\d,]*(?:\.\d+)?/;
  var kpiState = new WeakMap(); // el -> { current, raf }
  var kpiMemory = {};           // key -> last value, survives re-renders

  function firstNumberNode(el) {
    var walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var n;
    while ((n = walker.nextNode())) if (NUM_RE.test(n.nodeValue)) return n;
    return null;
  }
  function parseNum(s) { return parseFloat(String(s).replace(/,/g, '').replace('−', '-')); }

  var KPI_NUM = '.ix-kpi [data-value], .ix-kpi__value[data-value]';
  function kpiKey(el) {
    var tile = el.closest('.ix-kpi');
    if (!tile) return el.getAttribute('data-kpi') || '';
    var label = tile.querySelector('.ix-kpi__label');
    var idx = $all('[data-value]', tile).indexOf(el);
    return (el.getAttribute('data-kpi') || tile.getAttribute('data-kpi') || (label ? label.textContent.trim() : '')) + '#' + idx;
  }

  /* Tween the first number inside el from `from` to its data-value. The text's own format
     (decimals, grouping, %, Hebrew suffix, child spans) is kept: only that number's digits change.
     If the text shows a scaled value (data-value 0.62, text "62%"), the same ratio is applied. */
  function tweenValue(el, from, duration) {
    var target = parseNum(el.getAttribute('data-value'));
    if (!isFinite(target)) return;
    var node = firstNumberNode(el);
    if (!node) return;
    var m = node.nodeValue.match(NUM_RE);
    var shown = parseNum(m[0]);
    var ratio = target !== 0 ? shown / target : 1;
    if (!isFinite(ratio)) ratio = 1;
    var dot = m[0].indexOf('.');
    var decimals = dot < 0 ? 0 : m[0].length - dot - 1;
    var dd = parseInt(el.getAttribute('data-decimals'), 10);
    if (isFinite(dd) && dd >= 0 && dd <= 4 && ratio === 1) decimals = dd;
    var grouped = m[0].indexOf(',') >= 0;
    var minus = m[0].charAt(0) === '−' ? '−' : '-';
    var before = node.nodeValue.slice(0, m.index);
    var after = node.nodeValue.slice(m.index + m[0].length);
    var finalText = node.nodeValue;

    var st = kpiState.get(el) || {};
    if (st.raf) cancelAnimationFrame(st.raf);
    kpiState.set(el, st);
    st.current = target;
    if (reduced() || doc.hidden || !isFinite(from) || from === target) { node.nodeValue = finalText; return; }

    function fmt(v) {
      var s = Math.abs(v).toFixed(decimals);
      if (grouped) {
        var parts = s.split('.');
        parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        s = parts.join('.');
      }
      return (v < 0 && parseFloat(s) !== 0 ? minus : '') + s;
    }
    var t0 = 0;
    function frame(now) {
      if (!t0) t0 = now;
      var p = Math.min(1, (now - t0) / duration);
      var e = 1 - Math.pow(1 - p, 4); // ease-out quart: fast start, gentle settle
      var v = from + (target - from) * e;
      st.current = v;
      if (!node.isConnected) return;
      if (p < 1) {
        node.nodeValue = before + fmt(v * ratio) + after;
        st.raf = requestAnimationFrame(frame);
      } else {
        node.nodeValue = finalText; // exact original text at rest
        st.raf = 0;
        st.current = target;
      }
    }
    node.nodeValue = before + fmt(from * ratio) + after;
    st.raf = requestAnimationFrame(frame);
  }

  function countUpKpis(first) {
    $all(KPI_NUM).forEach(function (el, i) {
      var key = kpiKey(el) || 'kpi' + i;
      var target = parseNum(el.getAttribute('data-value'));
      var prev = kpiMemory[key];
      kpiMemory[key] = target;
      if (kpiState.has(el)) return; // already handled (same node)
      if (first) {
        // Count up from zero, timed to land a little after the KPI card has entered.
        var delay = stagger(i);
        kpiState.set(el, { current: 0 });
        if (reduced() || doc.hidden) return;
        var node = firstNumberNode(el);
        if (node && isFinite(target)) {
          var m = node.nodeValue.match(NUM_RE);
          var keep = node.nodeValue;
          node.nodeValue = keep.slice(0, m.index) + m[0].replace(/\d/g, '0').replace(/^[-−]/, '') + keep.slice(m.index + m[0].length);
          later(function () { node.nodeValue = keep; tweenValue(el, 0, 900); }, delay + 120);
        }
      } else if (prev !== undefined && isFinite(prev) && prev !== target) {
        tweenValue(el, prev, 650); // re-render with new data: tween, never jump
      } else {
        kpiState.set(el, { current: target });
      }
    });
  }

  // data-value changed in place later on (same element): tween from what is on screen.
  var valueObserver = new MutationObserver(function (records) {
    records.forEach(function (rec) {
      var el = rec.target;
      if (!el.matches || !el.matches(KPI_NUM)) return;
      var st = kpiState.get(el);
      var from = st && isFinite(st.current) ? st.current : parseNum(rec.oldValue);
      var key = kpiKey(el);
      if (key) kpiMemory[key] = parseNum(el.getAttribute('data-value'));
      // Let the writer finish updating the text in this task, then tween.
      Promise.resolve().then(function () { tweenValue(el, from, 650); });
    });
  });

  /* ---------- 3. sparklines draw in ---------- */
  function drawSparks() {
    $all('.ix-kpi__spark, .ix-rank__spark').forEach(function (spark, i) {
      if (isChart(spark)) return; // ECharts animates itself
      var delay = stagger(i) + 160;
      var r = reduced();
      if (spark.tagName && spark.tagName.toLowerCase() === 'canvas') {
        animate(spark, r
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
          { duration: r ? 200 : 900, delay: delay, easing: EASE_OUT, fill: 'backwards' });
        return;
      }
      $all('path, polyline, line', spark).forEach(function (p) {
        var cs = getComputedStyle(p);
        var stroked = cs.stroke && cs.stroke !== 'none';
        var filled = cs.fill && cs.fill !== 'none' && cs.fill !== 'transparent';
        if (r) {
          animate(p, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: delay, fill: 'backwards' });
          return;
        }
        if (stroked && !filled && typeof p.getTotalLength === 'function') {
          var len = 0;
          try { len = p.getTotalLength(); } catch (e) { len = 0; }
          if (!len) return;
          // non-scaling strokes dash in screen pixels: use whichever length is longer, so the
          // line is fully hidden at the start and fully drawn at the end.
          var box = p.getBoundingClientRect();
          len = Math.ceil(Math.max(len, box.width + box.height) * 1.05);
          var dash = len + ' ' + len;
          animate(p, [
            { strokeDasharray: dash, strokeDashoffset: len },
            { strokeDasharray: dash, strokeDashoffset: 0 }
          ], { duration: 900, delay: delay, easing: EASE_OUT, fill: 'backwards' });
        } else {
          // Area under the line: fade after the stroke has mostly drawn.
          animate(p, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: delay + 450, easing: EASE_OUT, fill: 'backwards' });
        }
      });
      $all('rect', spark).forEach(function (q, j) { // form strip: results arrive oldest to newest
        animate(q, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: delay + (r ? 0 : j * 40), easing: EASE_OUT, fill: 'backwards' });
      });
      $all('circle', spark).forEach(function (c) {
        animate(c, r ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'none' }],
          { duration: 240, delay: delay + (r ? 0 : 820), easing: EASE_OUT, fill: 'backwards' });
      });
    });
  }

  /* ---------- 4. bars grow (ranking, any [data-bar]) ---------- */
  function growBars() {
    var r = reduced();
    $all('.ix-rank__fill, .ix-rank__bar > span, .ix-rank__bar > i, [data-bar-fill]').forEach(function (bar, i) {
      if (isChart(bar)) return;
      animate(bar, r
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ transform: 'scaleX(0.04)', opacity: 0.4 }, { transform: 'none', opacity: 1 }],
        { duration: r ? 200 : 600, delay: r ? 0 : 200 + Math.min(i, 10) * 35, easing: EASE_OUT, fill: 'backwards' });
    });
  }

  /* ---------- 5. AI coach: staged conclusions with an "analyzing" indicator ---------- */
  var seenSteps = new WeakSet();
  var stepsRun = 0;
  function makeTyping() {
    var t = doc.createElement('div');
    t.className = 'ixm-typing';
    t.setAttribute('aria-hidden', 'true');
    var label = doc.createElement('span');
    label.className = 'ixm-typing__label';
    label.textContent = 'המאמן מנתח';
    t.appendChild(label);
    var dots = doc.createElement('span');
    dots.className = 'ixm-typing__dots';
    for (var i = 0; i < 3; i++) dots.appendChild(doc.createElement('i'));
    t.appendChild(dots);
    return t;
  }
  function placeOver(typing, step) {
    var parent = step.parentElement;
    if (getComputedStyle(parent).position === 'static') parent.classList.add('ixm-anchor');
    var cs = getComputedStyle(step);
    typing.style.top = (step.offsetTop + (parseFloat(cs.paddingTop) || 0)) + 'px';
    typing.style.insetInlineStart = (parseFloat(cs.paddingInlineStart || cs.paddingRight) || 0) + 'px';
    if (typing.parentNode !== parent) parent.appendChild(typing);
  }
  function revealStep(step) {
    step.classList.remove('ixm-pending', 'is-pending');
    animate(step, reduced()
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
      { duration: reduced() ? 220 : 380, easing: EASE_OUT });
  }
  function stageInsight(startDelay) {
    var steps = $all('.ix-insight__step').filter(function (s) { return !seenSteps.has(s); });
    if (!steps.length) return;
    steps.forEach(function (s) { seenSteps.add(s); });
    if (doc.hidden && !stepsRun) { /* still stage: timers wait for the tab */ }
    var run = ++stepsRun;
    var r = reduced();
    steps.forEach(function (s) { s.classList.add('ixm-pending'); });
    // Safety net: whatever happens, nothing stays hidden.
    later(function () { steps.forEach(function (s) { s.classList.remove('ixm-pending', 'is-pending'); }); }, startDelay + 8000);

    var typing = r ? null : makeTyping();
    var chain = wait(startDelay);
    steps.forEach(function (step, i) {
      chain = chain.then(function () {
        if (run !== stepsRun || !step.isConnected) return;
        if (r) return wait(i ? 160 : 0).then(function () { revealStep(step); });
        placeOver(typing, step);
        animate(typing, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: EASE_OUT });
        return wait(i === 0 ? 700 : 420).then(function () {
          if (run !== stepsRun) return;
          revealStep(step);
          return wait(260);
        });
      });
    });
    chain.then(function () {
      if (typing && typing.parentNode) {
        var a = animate(typing, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: EASE_OUT, fill: 'forwards' });
        var done = function () { if (typing.parentNode) typing.parentNode.removeChild(typing); };
        if (a) a.addEventListener('finish', done); else done();
      }
    }).catch(function () { steps.forEach(function (s) { s.classList.remove('ixm-pending', 'is-pending'); }); });
  }

  /* ---------- 6. standout: one subtle highlight sweep ---------- */
  function sweepStandout(delay) {
    var w = doc.querySelector('[data-widget="standout"]');
    if (!w || reduced()) return;
    later(function () {
      if (!w.isConnected) return;
      var band = doc.createElement('span');
      band.className = 'ixm-sweep';
      band.setAttribute('aria-hidden', 'true');
      w.classList.add('ixm-sweep-host');
      w.appendChild(band);
      // RTL: sweep from the inline start (right) to the inline end (left).
      var rtl = getComputedStyle(w).direction === 'rtl';
      var a = animate(band, [
        { transform: 'translateX(' + (rtl ? '100%' : '-100%') + ')', opacity: 0 },
        { opacity: 1, offset: 0.25 },
        { opacity: 1, offset: 0.75 },
        { transform: 'translateX(' + (rtl ? '-100%' : '100%') + ')', opacity: 0 }
      ], { duration: 1400, easing: EASE_IN_OUT });
      var done = function () { band.remove(); w.classList.remove('ixm-sweep-host'); };
      if (a) { a.addEventListener('finish', done); a.addEventListener('cancel', done); } else done();
    }, delay);
  }

  /* ---------- 7. live status dot: pulses via ui.css (.ix-status__dot::after); paused below when hidden ---------- */

  /* ---------- 8. "data sync" shimmer on the top bar every ~60s ---------- */
  var syncLine = null;
  function ensureSyncLine() {
    var top = doc.querySelector('.ix-top');
    if (!top) return null;
    if (syncLine && syncLine.isConnected) return syncLine;
    if (getComputedStyle(top).position === 'static') top.classList.add('ixm-anchor');
    syncLine = doc.createElement('span');
    syncLine.className = 'ixm-sync';
    syncLine.setAttribute('aria-hidden', 'true');
    syncLine.appendChild(doc.createElement('i'));
    top.appendChild(syncLine);
    return syncLine;
  }
  function shimmer() {
    var line = ensureSyncLine();
    if (!line || doc.hidden) return;
    var band = line.firstChild;
    if (reduced()) {
      animate(line, [{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 1200, easing: 'ease' });
      return;
    }
    animate(line, [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: 1600, easing: 'linear' });
    var rtl = getComputedStyle(line).direction === 'rtl';
    animate(band, [
      { transform: 'translateX(' + (rtl ? '100%' : '-100%') + ')' },
      { transform: 'translateX(' + (rtl ? '-400%' : '400%') + ')' }
    ], { duration: 1600, easing: EASE_IN_OUT });
  }
  function scheduleShimmer() {
    later(function () { shimmer(); scheduleShimmer(); }, 60000);
  }

  /* ---------- 9. ranking re-order (FLIP) ---------- */
  function rowKey(row, i) { return row.getAttribute('data-tag') || row.getAttribute('data-id') || ('#' + i); }
  function onReorder(e) {
    var container = (e.detail && e.detail.container) || doc.querySelector('[data-widget="players"]');
    if (typeof container === 'string') container = doc.querySelector(container);
    if (!container) return;
    var rows = $all('.ix-rank__row', container);
    if (!rows.length) return;
    // First: record positions (and on-screen transforms mid-flight, so a fast re-sort retargets).
    var first = new Map();
    rows.forEach(function (row, i) {
      first.set(rowKey(row, i), row.getBoundingClientRect()); // includes any in-flight transform
    });
    rows.forEach(function (row) {
      if (row.getAnimations) row.getAnimations().forEach(function (a) { if (a.id === 'ixm-flip') a.cancel(); });
    });
    var done = false;
    var play = function () {
      if (done) return;
      done = true;
      mo.disconnect();
      var r = reduced();
      $all('.ix-rank__row', container).forEach(function (row, i) {
        var f = first.get(rowKey(row, i));
        if (!f) { // a row that was not there before
          animate(row, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: EASE_OUT });
          return;
        }
        var l = row.getBoundingClientRect();
        var dx = f.left - l.left, dy = f.top - l.top;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
        if (r) { // no movement: a short fade marks that the order changed
          animate(row, [{ opacity: 0.35 }, { opacity: 1 }], { duration: 220, easing: EASE_OUT });
          return;
        }
        var a = animate(row, [
          { transform: 'translate(' + dx + 'px,' + dy + 'px)' },
          { transform: 'none' }
        ], { duration: SPRING.duration, easing: SPRING.easing, delay: Math.min(i, 8) * 12 });
        if (a) {
          a.id = 'ixm-flip';
          row.classList.add('is-moving'); // ui.css lifts moving rows above their neighbours
          var settle = function () { row.classList.remove('is-moving'); };
          a.addEventListener('finish', settle);
          a.addEventListener('cancel', settle);
        }
      });
    };
    var mo = new MutationObserver(function () { requestAnimationFrame(play); });
    mo.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'data-rank'] });
    // If the re-sort happened through CSS order or never mutates, still check on the next frame.
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (!done) play(); }); });
    setTimeout(function () { mo.disconnect(); }, 1500);
  }

  /* ---------- 10. drawer ----------
     The slide itself is a CSS transition in ui.css (.ix-drawer / .ix-drawer.is-open, interruptible,
     exits the way it entered, reduced motion = fade). This keeps the scrim in step with it, closes on
     Escape / scrim / [data-drawer-close], lifts `inert` while open, moves focus in on open and back on close. */
  var lastSelectedRow = null;
  var returnTo = null;
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function scrimFor() { return doc.querySelector('.ix-drawer-scrim, .ix-scrim, .ix-drawer__backdrop, .ix-backdrop'); }
  function focusSoft(el) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }

  function onDrawerOpened(drawer) {
    returnTo = lastSelectedRow && lastSelectedRow.isConnected ? lastSelectedRow : doc.activeElement;
    var scrim = scrimFor();
    if (scrim) scrim.classList.add('is-open');
    drawer.removeAttribute('inert');
    drawer.setAttribute('aria-hidden', 'false');
    // Next frame: the panel is visible (visibility flips with .is-open), so focus can land.
    requestAnimationFrame(function () {
      if (!drawer.classList.contains('is-open')) return;
      var target = drawer.querySelector('.ix-drawer__close, [data-drawer-close]') || drawer.querySelector(FOCUSABLE);
      if (!target) { if (!drawer.hasAttribute('tabindex')) drawer.setAttribute('tabindex', '-1'); target = drawer; }
      focusSoft(target);
    });
  }
  function onDrawerClosed(drawer) {
    var scrim = scrimFor();
    if (scrim) scrim.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    drawer.setAttribute('inert', '');
    var back = returnTo;
    returnTo = null;
    if (back && back.isConnected && typeof back.focus === 'function' && !drawer.contains(back)) focusSoft(back);
    else if (drawer.contains(doc.activeElement)) doc.activeElement.blur();
  }
  function closeDrawer(drawer) {
    drawer = drawer || doc.querySelector('.ix-drawer.is-open');
    if (drawer && drawer.classList.contains('is-open')) drawer.classList.remove('is-open'); // observer finishes the job
  }
  var drawerObserver = new MutationObserver(function (records) {
    records.forEach(function (rec) {
      var d = rec.target;
      if (!d.classList || !d.classList.contains('ix-drawer')) return;
      var was = (' ' + (rec.oldValue || '') + ' ').indexOf(' is-open ') >= 0;
      var now = d.classList.contains('is-open');
      if (was === now) return;
      if (now) onDrawerOpened(d); else onDrawerClosed(d);
    });
  });
  // Deferred one task so widgets.js's own close handler (scrim, selected row) runs first; this only
  // closes when nothing else did.
  function closeSoon() { setTimeout(function () { closeDrawer(); }, 0); }
  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && doc.querySelector('.ix-drawer.is-open')) closeSoon();
  });
  doc.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-drawer-close], .ix-scrim, .ix-drawer-scrim, .ix-drawer__close')) closeSoon();
  });

  /* ---------- wiring ---------- */
  var rendered = 0;
  function onRendered() {
    readTokens();
    var first = rendered === 0;
    rendered++;
    try {
      clearSkeletons();
      if (first) {
        var widgets = $all('[data-widget]');
        if (!doc.hidden) enterWidgets(widgets);
        drawSparks();
        growBars();
        ensureSyncLine();
        scheduleShimmer();
        later(shimmer, 2600); // one sync pass shortly after load
        var insight = doc.querySelector('[data-widget="insight"]');
        var idx = widgets.indexOf(insight);
        stageInsight((idx < 0 ? 0 : stagger(idx)) + 250);
        sweepStandout(1300);
      } else {
        stageInsight(120);
      }
      countUpKpis(first);
      valueObserver.disconnect();
      valueObserver.observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['data-value'], attributeOldValue: true });
    } catch (err) {
      // Never leave content hidden because of motion.
      $all('.ixm-pending, .ix-insight__step.is-pending').forEach(function (s) { s.classList.remove('ixm-pending', 'is-pending'); });
      if (window.console) console.warn('motion.js:', err);
    }
  }

  function init() {
    drawerObserver.observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
    // Rendered before this script ran? Start now.
    if (window.INTEL_RENDERED || root.hasAttribute('data-intel-rendered')) onRendered();
  }

  // Capture on window catches the event whether it is dispatched on window, document or an element.
  window.addEventListener('intel:rendered', onRendered, true);
  window.addEventListener('intel:reorder', onReorder, true);
  window.addEventListener('intel:select', function (e) {
    var d = e.detail || {};
    lastSelectedRow = d.row || d.el || (e.target && e.target.nodeType === 1 ? e.target : null) || doc.activeElement;
  }, true);
  if (mqReduce && mqReduce.addEventListener) mqReduce.addEventListener('change', function () { root.classList.toggle('ixm-reduce', reduced()); });
  root.classList.toggle('ixm-reduce', reduced());

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();

  window.IntelMotion = { closeDrawer: closeDrawer, shimmer: shimmer, spring: SPRING };
})();
