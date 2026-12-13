/*
 * Tap a player's name in any player table to mark that player. The mark follows the player across every
 * table on the page (match box scores, the player table, the index ranking) and survives tab switches.
 */
(function () {
  'use strict';
  const picked = new Set();
  const ROW = 'tr[data-name], li.aw-item[data-name]';

  function apply(root = document) {
    root.querySelectorAll(ROW).forEach((tr) => {
      const on = picked.has(tr.dataset.name);
      tr.classList.toggle('is-picked', on);
      tr.setAttribute('aria-selected', String(on));
    });
  }

  function toggle(name) {
    if (picked.has(name)) picked.delete(name);
    else picked.add(name);
    apply();
  }

  const MOVE_TOLERANCE = 10; /* px: a finger that moved more than this was scrolling, not tapping */

  function setupRowPick() {
    let start = null;
    document.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; }, { passive: true });
    document.addEventListener('click', (e) => {
      /* Only the name cell marks a row, so taps and swipes over the numbers never do. */
      const cell = e.target.closest('tr[data-name] > th[scope="row"], li.aw-item[data-name] > th[scope="row"]');
      if (!cell || e.target.closest('button, a, input, select')) return;
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_TOLERANCE) return;
      toggle(cell.parentElement.dataset.name);
    });
    /* Tables are re-rendered on sort and tab changes; re-apply the marks to the new rows. */
    new MutationObserver((records) => {
      if (picked.size && records.some((r) => r.addedNodes.length)) apply();
    }).observe(document.getElementById('main'), { childList: true, subtree: true });
  }

  window.HB = Object.assign(window.HB, { setupRowPick });
})();
