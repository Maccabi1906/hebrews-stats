/*
 * Keeps phones on the newest version: each deploy publishes version.txt, and the page compares it with the version
 * it was loaded with (the ?v= on this script). When they differ, the page reloads itself under a fresh URL, so a
 * cached copy can't come back. Checked on load and whenever the page comes back to the screen.
 */
(function () {
  'use strict';
  const src = document.currentScript && document.currentScript.src;
  const mine = src ? new URL(src).searchParams.get('v') : null;
  if (!mine) return; /* a local copy without a version: nothing to compare */

  async function check() {
    try {
      const res = await fetch(`version.txt?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const live = (await res.text()).trim();
      /* Reload once per new version, so a slow cache can never cause a loop. */
      if (!live || live === mine || sessionStorage.getItem('hb-reloaded-for') === live) return;
      sessionStorage.setItem('hb-reloaded-for', live);
      location.replace(`${location.pathname}?r=${encodeURIComponent(live)}${location.hash}`);
    } catch {
      /* offline or blocked: try again the next time the page comes back */
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) check(); /* iPhone restores pages from memory without loading them again */
  });
  check();
})();
