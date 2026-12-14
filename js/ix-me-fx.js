/*
 * "המקום שלי" (#me): the visual effects of the data room. Classic script, before js/ix-me.js, which calls IXMeFx.run
 * after each render. Drawing only: nothing here computes or changes a number. The count-up runs toward the text that
 * is already on the page and ends on exactly that text. No effect runs for a visitor who asked for reduced motion.
 */
(function () {
  'use strict';

  const calm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Count from zero to the number that is written, once, when the player card first appears. */
  function countUp(el, ms) {
    const final = el.textContent;
    const m = /^(\d+)(\.\d+)?(%?)$/.exec(final.trim());
    if (!m) return;
    const to = Number(m[1] + (m[2] || ''));
    const dec = m[2] ? m[2].length - 1 : 0;
    const t0 = performance.now();
    const step = (t) => {
      if (!el.isConnected) return;
      const k = Math.min(1, (t - t0) / ms);
      if (k >= 1) { el.textContent = final; return; }
      const e = 1 - (1 - k) ** 3;
      el.textContent = (to * e).toFixed(dec) + m[3];
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* The avatar frame leans a little toward the pointer (mouse only). */
  function tilt(root) {
    const hero = root.querySelector('.ixme-hero');
    const frame = root.querySelector('.ixme-pc__frame');
    if (!hero || !frame || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let raf = 0;
    hero.addEventListener('pointermove', (e) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = frame.getBoundingClientRect();
        const x = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / 300));
        const y = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / 300));
        frame.style.setProperty('--ry', `${(x * 10).toFixed(1)}deg`);
        frame.style.setProperty('--rx', `${(-y * 10).toFixed(1)}deg`);
      });
    });
    hero.addEventListener('pointerleave', () => { frame.style.setProperty('--ry', '0deg'); frame.style.setProperty('--rx', '0deg'); });
  }

  function run(root, boot) {
    if (!root || calm()) return;
    if (boot && !document.hidden) {
      root.querySelectorAll('.ixme-gauge .ixme-pc__r b').forEach((el) => countUp(el, 900));
      root.querySelectorAll('.ixme-card__stats b').forEach((el) => countUp(el, 700));
    }
    tilt(root);
  }

  /* Nothing moves while the browser tab is in the background. */
  document.addEventListener('visibilitychange', () => {
    const el = document.getElementById('ixme-root');
    if (el) el.classList.toggle('is-asleep', document.hidden);
  });

  window.IXMeFx = { run };
})();
