/*
 * The hero's 3D ball: it floats and turns slowly in CSS; this adds a light parallax, following the pointer on a
 * desktop and the scroll everywhere. Values go into CSS variables, one update per frame. Nothing moves when the
 * reader asked for reduced motion.
 */
(function () {
  'use strict';
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Fits the ball into the free gap between the score tiles and the club name, whatever the screen width:
     centred in the gap and never wider than it, hidden when the gap is too narrow. Phones use the CSS corner. */
  function placeBall(hero) {
    const wrap = hero.querySelector('.hero-ball-wrap');
    const side = hero.querySelector('.hero-side');
    const title = document.getElementById('club-name');
    if (!wrap || !side || !title || window.matchMedia('(max-width: 760px)').matches) {
      wrap?.style.removeProperty('--hb-size');
      wrap?.style.removeProperty('--hb-left');
      return;
    }
    const inner = wrap.parentElement.getBoundingClientRect();
    const s = side.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(title); /* the text itself, not the full width of the heading box */
    const t = range.getBoundingClientRect();
    const gap = t.left - s.right;
    const size = Math.min(160, gap - 28);
    wrap.style.setProperty('--hb-size', `${Math.max(0, size)}px`);
    wrap.style.setProperty('--hb-left', `${s.right - inner.left + (gap - size) / 2}px`);
    wrap.style.opacity = size < 72 ? '0' : '';
  }

  function setupHeroMotion() {
    const hero = document.querySelector('.hero');
    if (!hero) return;
    placeBall(hero);
    window.addEventListener('resize', () => placeBall(hero), { passive: true });
    document.fonts?.ready.then(() => placeBall(hero));
    if (still) return; /* placed, but no parallax when the reader asked for less motion */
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
