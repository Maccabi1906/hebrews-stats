/*
 * "What's new" notice on entering the site (owner, 2026-12-14: a short popup for the players, like a version update
 * message, on what changed in the rating and why standouts changed). Shown once per visitor and closed with a click;
 * the key below is kept in the browser. A new notice = new KEY and new text.
 */
(function () {
  'use strict';
  const KEY = 'hb-whatsnew-rating-v10';
  const TITLE = 'עדכון בשיטת הדירוג';
  const TAG = 'גרסת דירוג 10 · 16 בדצמבר';
  const ITEMS = [
    'הבסיס של הדירוג הוא עכשיו ציון EA של השחקן במשחק. EA רואה דברים שלא מגיעים אלינו, למשל משחק שבו אנחנו תלויים בבוטים.',
    'עליו מוסיפים או מורידים "מה רק אנחנו רואים": איבודים, חטיפות, כדורי עומק, בישולים שניים, מסירות לא נכונות וחוזק היריבה. שערים, בישולים ותוצאה כבר נמצאים בציון EA, ולכן לא נספרים פעמיים. בכל משחק כתוב מה הוסיף או הוריד, ולמה.',
    'כל הדירוגים עלו בערך בנקודה לעומת השבוע שעבר, וממוצע הקבוצה הוא בערך 8.2. הממוצע של כל שחקן כמעט לא זז מהגרסה של הבוקר.',
    'כל המשחקים השמורים חושבו מחדש. מצטייני היום והשבוע שהוכרזו נשארו כמו שהם.',
    'אבי ויואב מתייחסים לדירוג של כל שחקן, ונשענים על "מה רק אנחנו רואים" כדי להראות מה עוד אפשר לשפר.',
    'סיכומים שנכתבו לפני השינוי לא השתנו, ומתחתם כתוב שהם נכתבו לפני עדכון שיטת הדירוג.',
  ];

  function seen() { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } }
  function remember() { try { localStorage.setItem(KEY, '1'); } catch { /* private mode: shown again next time */ } }

  function show() {
    if (seen()) return;
    const wrap = document.createElement('div');
    wrap.className = 'ixw';
    wrap.innerHTML = `<div class="ixw__box" role="dialog" aria-modal="true" aria-labelledby="ixw-h" tabindex="-1">
      <p class="ixw__tag">${TAG}</p>
      <h2 id="ixw-h">${TITLE}</h2>
      <ul>${ITEMS.map((t) => `<li>${t.replace(/(The Punisher|T\. GARZEN)/g, '<bdi lang="en">$1</bdi>')}</li>`).join('')}</ul>
      <div class="ixw__foot"><a href="#awards" class="ixw__link">למצטיינים</a><button type="button" class="ixw__ok">הבנתי</button></div>
    </div>`;
    const close = () => {
      remember();
      wrap.classList.add('is-out');
      document.removeEventListener('keydown', onKey);
      setTimeout(() => wrap.remove(), 220);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap || e.target.closest('.ixw__ok') || e.target.closest('.ixw__link')) close();
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    requestAnimationFrame(() => { wrap.classList.add('is-in'); wrap.querySelector('.ixw__ok').focus({ preventScroll: true }); });
  }

  const start = () => setTimeout(show, 700);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
