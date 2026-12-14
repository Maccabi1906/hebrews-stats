/*
 * "התקנה כאפליקציה" (owner, 2026-12-14: a button that gives the players a quick entry to the site from the phone's
 * home screen, like an app). iPhone has no one-tap install from a page, so there the button opens three short steps
 * (share, "הוסף למסך הבית", "הוסף"). Where the browser offers its own install prompt (Chrome on Android and desktop)
 * the button opens it directly. The buttons stay hidden when the site already runs from the home screen, and on a
 * desktop browser that cannot install. Nothing is stored and nothing leaves the browser.
 */
(function () {
  'use strict';
  const buttons = () => [...document.querySelectorAll('[data-ix-install]')];
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const installed = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let prompt = null;
  /* The top-bar button leaves once it was used (less clutter); the one in the phone's "עוד" sheet stays. */
  const USED = 'hb-install-used';
  const used = () => { try { return localStorage.getItem(USED) === '1'; } catch { return false; } };

  const ICON = {
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 15V3.5M8 7l4-3.5L16 7"/><path d="M7.5 10.5H6a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-1.5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.5v7M8.5 12h7"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>',
    home: '<img src="assets/app/icon-192.png" width="28" height="28" alt="">',
  };
  const STEPS = isIOS ? [
    [ICON.share, 'לוחצים על כפתור השיתוף', 'ב-Safari הוא בתחתית המסך. ב-Chrome הוא למעלה, ליד שורת הכתובת.'],
    [ICON.plus, 'בוחרים "הוסף למסך הבית"', 'גוללים מעט למטה ברשימה. באייפון באנגלית: Add to Home Screen.'],
    [ICON.home, 'לוחצים "הוסף"', 'הסמל של The Hebrews מופיע במסך הבית, והאתר נפתח ממנו במסך מלא.'],
  ] : [
    [ICON.dots, 'פותחים את תפריט הדפדפן', 'שלוש הנקודות בפינת המסך.'],
    [ICON.plus, 'בוחרים "הוספה למסך הבית"', 'בחלק מהדפדפנים זה נקרא "התקנת האפליקציה".'],
    [ICON.home, 'מאשרים', 'הסמל של The Hebrews מופיע במסך הבית, והאתר נפתח ממנו במסך מלא.'],
  ];

  let dialog = null;
  function steps() {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'ixa';
      dialog.setAttribute('aria-labelledby', 'ixa-h');
      dialog.innerHTML = `<div class="ixa__head"><img src="assets/app/icon-192.png" width="52" height="52" alt="">
          <div><h2 id="ixa-h">התקנה כאפליקציה</h2><p>כניסה מהירה לאתר ממסך הבית, בשלושה צעדים.</p></div></div>
        <ol class="ixa__steps">${STEPS.map(([ic, t, x], i) => `<li><span class="ixa__n" aria-hidden="true">${i + 1}</span><span class="ixa__ic">${ic}</span><div><b>${t}</b><small>${x}</small></div></li>`).join('')}</ol>
        <p class="ixa__note">${isIOS ? 'אם האפשרות לא מופיעה, פותחים את האתר ב-Safari ומנסים שוב. ' : ''}בכניסה הראשונה מהסמל האתר ישאל שוב מי אתה, פעם אחת.</p>
        <button type="button" class="ixa__ok">הבנתי</button>`;
      dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('.ixa__ok')) dialog.close(); });
      document.body.appendChild(dialog);
    }
    if (!dialog.open) dialog.showModal();
  }

  function refresh() {
    const show = !installed() && (isIOS || isAndroid || !!prompt);
    buttons().forEach((b) => { b.hidden = !show || (b.classList.contains('ix-install') && used()); const li = b.closest('[data-ix-install-row]'); if (li) li.hidden = !show; });
  }

  async function onClick() {
    const sheet = document.getElementById('ix-sheet');
    if (sheet?.open) sheet.close();
    try { localStorage.setItem(USED, '1'); } catch { /* private mode: the button simply stays */ }
    if (prompt) {
      const p = prompt; prompt = null;
      try { p.prompt(); await p.userChoice; } catch { /* the browser refused: fall back to the steps */ steps(); }
      refresh();
      return;
    }
    steps();
    refresh();
  }

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; refresh(); });
  window.addEventListener('appinstalled', () => { prompt = null; buttons().forEach((b) => { b.hidden = true; const li = b.closest('[data-ix-install-row]'); if (li) li.hidden = true; }); });
  const start = () => { buttons().forEach((b) => b.addEventListener('click', onClick)); refresh(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
