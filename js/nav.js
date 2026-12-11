/*
 * The menu: marks the section on screen (and tells screen readers it is the current one), and on phones slides
 * out of the way while scrolling down and comes back on the first scroll up, so it takes no room while reading.
 */
(function () {
  'use strict';

  function setupNav() {
    const nav = document.querySelector('.nav');
    if (!nav) return;
    const links = new Map([...nav.querySelectorAll('a[href^="#"]')].map((a) => [a.getAttribute('href').slice(1), a]));

    /* Current section: the one crossing a band a little above the middle of the screen. */
    const mark = (id) => links.forEach((a, key) => {
      const on = key === id;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
    const spy = new IntersectionObserver((entries) => {
      entries.filter((e) => e.isIntersecting).forEach((e) => mark(e.target.id));
    }, { rootMargin: '-35% 0px -60% 0px' });
    links.forEach((_, id) => {
      const section = document.getElementById(id);
      if (section) spy.observe(section);
    });

    /* Phones: hide on the way down, show on the way up or near the top. */
    const phone = window.matchMedia('(max-width: 760px)');
    let last = window.scrollY;
    let pending = false;
    const update = () => {
      pending = false;
      const y = window.scrollY;
      if (!phone.matches || y < 160 || y < last - 4) nav.classList.remove('nav-hidden');
      else if (y > last + 4) nav.classList.add('nav-hidden');
      last = y;
    };
    window.addEventListener('scroll', () => {
      if (!pending) {
        pending = true;
        requestAnimationFrame(update);
      }
    }, { passive: true });
    nav.addEventListener('focusin', () => nav.classList.remove('nav-hidden'));
  }

  window.HB = Object.assign(window.HB || {}, { setupNav });
})();
