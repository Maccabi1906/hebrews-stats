/*
 * Hebrews Intelligence: chapters in "דברי המאמן" (css/ix-coach.css). Adds a sticky jump bar with one
 * link per panel and marks the chapter being read. Render code (js/render-awards.js) is untouched.
 */
(function () {
  'use strict';
  function init() {
    const root = document.getElementById('coach');
    if (!root || root.querySelector('.ixc-jump')) return;
    const panels = Array.from(root.querySelectorAll(':scope > .panel'));
    panels.forEach((p, i) => { if (!p.id) p.id = `coach-ch-${i + 1}`; });
    const nav = document.createElement('nav');
    nav.className = 'ixc-jump';
    nav.setAttribute('aria-label', 'פרקים בדברי המאמן');
    const head = root.querySelector('.section-head');
    (head || root.firstChild).after(nav);
    const build = () => {
      const shown = panels.filter((p) => !p.hidden);
      nav.innerHTML = shown.map((p, i) => {
        const t = (p.querySelector('.cs-head h3') || {}).textContent || '';
        return `<a href="#${p.id}" data-ch="${p.id}"><b>${String(i + 1).padStart(2, '0')}</b>${t.replace(/[<>&]/g, '')}</a>`;
      }).join('');
    };
    build();
    /* the staff panel is shown only once there is a meeting: rebuild when it appears */
    new MutationObserver(build).observe(root, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    nav.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-ch]');
      if (!a) return;
      e.preventDefault(); /* keep the #coach route; just move to the chapter */
      const el = document.getElementById(a.dataset.ch);
      const y = el.getBoundingClientRect().top + window.scrollY - (nav.offsetHeight + 60);
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
    });
    let raf = 0;
    const mark = () => {
      raf = 0;
      if (!root.offsetParent) return; /* the coach view is hidden */
      const line = Math.max(nav.getBoundingClientRect().bottom + 80, window.innerHeight * 0.4);
      let cur = '';
      panels.forEach((p) => { if (!p.hidden && p.getBoundingClientRect().top <= line) cur = p.id; });
      if (!cur && panels[0]) cur = panels[0].id;
      nav.querySelectorAll('a').forEach((a) => {
        const on = a.dataset.ch === cur;
        if ((a.getAttribute('aria-current') === 'true') === on) return;
        a.setAttribute('aria-current', on ? 'true' : 'false');
        if (on && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: a.offsetLeft - nav.clientWidth / 2 + a.offsetWidth / 2 });
      });
    };
    window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(mark); }, { passive: true });
    document.addEventListener('ix:view', () => requestAnimationFrame(mark));
    mark();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
