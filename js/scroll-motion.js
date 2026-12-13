/*
 * Scroll motion, after the scroll-craft skill (github.com/nateherkai/scroll-craft, MIT), only the parts that fit a stats
 * page: no pinning, no scrubbed video, no generated art.
 *   reveal  each section below the fold rises in once, the first time it comes into view: opacity from 0 and a 14px rise
 *           over 620ms, its parts staggered 70ms in reading order. It never hides again on the way back up.
 *   count   real numbers in the hero and the overview tiles tick up once, when half of them is on screen: cubic ease-out
 *           over 1.4 seconds, so most of the distance goes by early and the last digits settle slowly.
 * Nothing moves when the reader asked for reduced motion, and nothing is hidden if this file doesn't run.
 */
(function () {
  'use strict';
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function setupReveal() {
    const sections = [...document.querySelectorAll('main > .section')];
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        const s = e.target;
        s.classList.add('sc-shown');
        /* Once the rise is over, drop the classes so nothing keeps a transform (sticky table headers, tooltips). */
        setTimeout(() => s.classList.remove('sc-pending', 'sc-shown'), 620 + 70 * 4 + 100);
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    sections.forEach((s) => {
      /* A section already on screen or above it (a shared #match- or #player= link) stays as it is. */
      if (s.getBoundingClientRect().top < window.innerHeight * 0.88) return;
      [...s.children].forEach((c, i) => c.style.setProperty('--sc-i', Math.min(i, 4)));
      s.classList.add('sc-pending');
      io.observe(s);
    });
  }

  const NUM = /^([+\-−]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(%?)$/;
  /** The number inside a hero or tile value, or null when it holds anything else (two numbers, a score, a word). */
  function counter(el) {
    const node = el.children.length === 0 ? el : (el.children.length === 1 && el.firstElementChild.tagName === 'BDI' && !el.firstElementChild.children.length ? el.firstElementChild : null);
    const final = node?.textContent.trim();
    const m = final?.match(NUM);
    if (!m) return null;
    const [, sign, whole, frac = '', unit] = m;
    const target = Number(whole.replace(/,/g, '') + frac);
    const decimals = frac ? frac.length - 1 : 0;
    const commas = whole.includes(',');
    const show = (v) => sign + (commas ? v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : v.toFixed(decimals)) + unit;
    return { el, node, final, target, show };
  }

  function setupCount() {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        tick(counters.get(e.target));
      });
    }, { threshold: 0.5 });
    const counters = new Map();
    document.querySelectorAll('#hero-sr, .tile-value').forEach((el) => {
      const c = counter(el);
      if (!c) return;
      counters.set(el, c);
      /* Start from zero right away, so the final value never shows first and then jumps back. */
      el.setAttribute('aria-label', c.final); /* screen readers hear the final value, not the ticking */
      el.classList.add('sc-counting');
      c.node.textContent = c.show(0);
      io.observe(el);
    });
  }

  function tick({ el, node, final, target, show }) {
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / 1400);
      node.textContent = t < 1 ? show(target * (1 - (1 - t) ** 3)) : final;
      if (t < 1) requestAnimationFrame(step);
      else { el.removeAttribute('aria-label'); el.classList.remove('sc-counting'); }
    };
    requestAnimationFrame(step);
  }

  function setupScrollMotion() {
    if (still || !('IntersectionObserver' in window)) return;
    setupReveal();
    setupCount();
  }

  window.HB = Object.assign(window.HB || {}, { setupScrollMotion });
})();
