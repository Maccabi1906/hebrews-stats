/*
 * The hero's 3D ball: it floats and turns slowly in CSS; this adds a light parallax, following the pointer on a
 * desktop and the scroll everywhere. Values go into CSS variables, one update per frame. Nothing moves when the
 * reader asked for reduced motion.
 */
(function () {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  function setupHeroMotion() {
    const hero = document.querySelector('.hero');
    if (!hero) return;
    let pending = false;
    let px = 0, py = 0;
    const paint = () => {
      pending = false;
      const scroll = Math.min(window.scrollY, hero.offsetHeight);
      hero.style.setProperty('--hb-px', px.toFixed(3));
      hero.style.setProperty('--hb-py', py.toFixed(3));
      hero.style.setProperty('--hb-scroll', `${(scroll * 0.25).toFixed(1)}px`);
    };
    const request = () => {
      if (!pending) {
        pending = true;
        requestAnimationFrame(paint);
      }
    };
    if (window.matchMedia('(pointer: fine)').matches) {
      hero.addEventListener('pointermove', (e) => {
        const r = hero.getBoundingClientRect();
        px = (e.clientX - r.left) / r.width - 0.5;
        py = (e.clientY - r.top) / r.height - 0.5;
        request();
      });
      hero.addEventListener('pointerleave', () => { px = 0; py = 0; request(); });
    }
    window.addEventListener('scroll', request, { passive: true });
  }

  window.HB = Object.assign(window.HB || {}, { setupHeroMotion });
})();
