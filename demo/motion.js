/*
 * Demo motion layer: scroll reveal with a short stagger, count-up numbers, growing meters, one ambient telemetry
 * sweep in the hero (played once). CSP-safe (no eval, no inline handlers).
 * Content is only hidden after this script adds `motion-ready` to <html>; if anything throws before that, the page
 * stays fully visible. Works with content that demo.js renders later: it rescans on 'demo:rendered' and on DOM changes.
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var canObserve = 'IntersectionObserver' in window;

  function reduced() { return !!(reduceQuery && reduceQuery.matches); }

  /* Stagger within one batch of elements entering together: quick and slightly decelerating, capped. */
  var STAGGER = [0, 50, 90, 125, 155, 180, 200, 220];
  function staggerDelay(i) { return STAGGER[Math.min(i, STAGGER.length - 1)]; }

  var COUNT_MS = 700;
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };

  var revealIO = null;
  var countIO = null;
  var heroIO = null;

  /* ---------- 1 + 3. Reveal (.reveal) and meters (.meter) ---------- */
  function reveal(el, delay) {
    if (el.classList.contains('is-revealed')) return;
    if (delay && !reduced()) {
      if (el.classList.contains('meter')) el.style.setProperty('--meter-delay', delay + 'ms');
      else el.style.setProperty('--reveal-delay', delay + 'ms');
    }
    el.classList.add('is-revealed');
    /* meters inside a revealed card grow just after the card arrives */
    var meters = el.querySelectorAll ? el.querySelectorAll('.meter') : [];
    for (var i = 0; i < meters.length; i++) {
      if (!meters[i].classList.contains('is-revealed')) {
        if (!reduced()) meters[i].style.setProperty('--meter-delay', (delay + 120 + i * 60) + 'ms');
        meters[i].classList.add('is-revealed');
        if (revealIO) revealIO.unobserve(meters[i]);
      }
    }
    /* drop the delay once it has played, so later hover/press transitions start at once */
    if (delay) {
      window.setTimeout(function () {
        el.style.removeProperty('--reveal-delay');
      }, delay + 400);
    }
  }

  function onReveal(entries) {
    var entering = [];
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].isIntersecting) entering.push(entries[i].target);
    }
    entering.sort(function (a, b) {
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
    for (var j = 0; j < entering.length; j++) {
      revealIO.unobserve(entering[j]);
      reveal(entering[j], staggerDelay(j));
    }
  }

  /* ---------- 2. Count-up ([data-count]) ---------- */
  function decimalsOf(el, raw) {
    if (el.hasAttribute('data-decimals')) return parseInt(el.getAttribute('data-decimals'), 10) || 0;
    var dot = raw.indexOf('.');
    return dot === -1 ? 0 : raw.length - dot - 1;
  }

  function startCount(el) {
    if (el.getAttribute('data-counted')) return;
    el.setAttribute('data-counted', '1');
    var raw = String(el.getAttribute('data-count')).trim();
    var target = parseFloat(raw);
    if (!isFinite(target) || reduced()) return; /* reduced motion: the final number is already there */
    var decimals = decimalsOf(el, raw);
    var finalText = el.textContent;
    var grouped = finalText.indexOf(',') !== -1; /* "1,885" */
    var fmt = function (v) {
      return grouped
        ? v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
        : v.toFixed(decimals);
    };
    var formattedTarget = fmt(target);
    /* keep any surrounding text ("7.4", "+3", "62%") and only animate the number inside it */
    var at = finalText.indexOf(formattedTarget);
    var before = at === -1 ? '' : finalText.slice(0, at);
    var after = at === -1 ? '' : finalText.slice(at + formattedTarget.length);
    if (at === -1 && finalText.trim() !== '' && finalText.trim() !== raw) return; /* unknown format: leave as is */

    var delay = 0;
    var host = el.closest ? el.closest('.reveal') : null;
    if (host) delay = parseInt(host.style.getPropertyValue('--reveal-delay'), 10) || 0;

    var start = null;
    function frame(now) {
      if (start === null) start = now + delay;
      var t = Math.max(0, Math.min(1, (now - start) / COUNT_MS));
      if (t >= 1) {
        el.textContent = at === -1 ? formattedTarget : finalText;
        return;
      }
      el.textContent = before + fmt(target * easeOut(t)) + after;
      window.requestAnimationFrame(frame);
    }
    el.textContent = before + fmt(0) + after;
    window.requestAnimationFrame(frame);
  }

  function onCount(entries) {
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].isIntersecting) {
        countIO.unobserve(entries[i].target);
        startCount(entries[i].target);
      }
    }
  }

  /* ---------- 4. Hero telemetry sweep ---------- */
  function setupHero() {
    var hero = document.querySelector('.hud-hero');
    if (!hero || hero.querySelector('.motion-scan') || reduced()) return;
    if (window.getComputedStyle(hero).position === 'static') hero.style.position = 'relative';
    var scan = document.createElement('span');
    scan.className = 'motion-scan';
    scan.setAttribute('aria-hidden', 'true');
    var beam = document.createElement('span');
    beam.className = 'motion-scan__beam';
    scan.appendChild(beam);
    hero.insertBefore(scan, hero.firstChild);
    if (canObserve) {
      if (heroIO) heroIO.disconnect();
      heroIO = new IntersectionObserver(function (entries) {
        scan.classList.toggle('is-offscreen', !entries[0].isIntersecting);
      });
      heroIO.observe(hero);
    }
  }

  function onVisibility() {
    root.classList.toggle('motion-hidden', document.hidden);
  }

  /* ---------- Scan the document (initially and after every render) ---------- */
  function each(selector, fn) {
    var list = document.querySelectorAll(selector);
    for (var i = 0; i < list.length; i++) fn(list[i]);
  }

  function scan() {
    each('.reveal:not(.is-revealed), .meter:not(.is-revealed)', function (el) {
      if (el.getAttribute('data-motion-seen')) return;
      el.setAttribute('data-motion-seen', '1');
      if (revealIO) revealIO.observe(el);
      else el.classList.add('is-revealed');
    });
    each('[data-count]:not([data-counted])', function (el) {
      if (el.getAttribute('data-motion-seen')) return;
      el.setAttribute('data-motion-seen', '1');
      if (countIO) countIO.observe(el);
    });
    setupHero();
  }

  var scanQueued = false;
  function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    window.requestAnimationFrame(function () {
      scanQueued = false;
      scan();
    });
  }

  function init() {
    if (root.classList.contains('motion-ready')) return;
    try {
      if (canObserve) {
        revealIO = new IntersectionObserver(onReveal, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
        countIO = new IntersectionObserver(onCount, { threshold: 0.6 });
      }
      document.addEventListener('visibilitychange', onVisibility);
      onVisibility();
      /* only now may CSS hide .reveal: every element that gets hidden is already being observed */
      scan();
      root.classList.add('motion-ready');
      if (reduced()) root.classList.add('motion-reduce');

      document.addEventListener('demo:rendered', queueScan);
      if ('MutationObserver' in window && document.body) {
        new MutationObserver(function (records) {
          for (var i = 0; i < records.length; i++) {
            var t = records[i].target;
            /* skip the count-up's own text writes and the spans this script injects */
            if (!records[i].addedNodes.length || (t.hasAttribute && t.hasAttribute('data-count'))) continue;
            var n = records[i].addedNodes[0];
            if (n.className && typeof n.className === 'string' && n.className.indexOf('motion-') === 0) continue;
            queueScan();
            return;
          }
        }).observe(document.body, { childList: true, subtree: true });
      }
    } catch (err) {
      /* fail open: never leave content hidden */
      root.classList.remove('motion-ready');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
