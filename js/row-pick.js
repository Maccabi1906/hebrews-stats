/*
 * Tap a row in any player table to mark that player. The mark follows the player across every
 * table on the page (match box scores, the player table, the index ranking) and survives tab switches.
 */
(function () {
  'use strict';
  const picked = new Set();
  const ROW = 'tr[data-name]';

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

  function setupRowPick() {
    document.addEventListener('click', (e) => {
      const tr = e.target.closest(ROW);
      if (!tr || e.target.closest('button, a, input, select')) return;
      toggle(tr.dataset.name);
    });
    /* Tables are re-rendered on sort and tab changes; re-apply the marks to the new rows. */
    new MutationObserver((records) => {
      if (picked.size && records.some((r) => r.addedNodes.length)) apply();
    }).observe(document.getElementById('main'), { childList: true, subtree: true });
  }

  window.HB = Object.assign(window.HB, { setupRowPick });
})();
