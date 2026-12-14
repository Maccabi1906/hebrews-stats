/*
 * "What's new" notice on entering the site (owner, 2026-12-14: a short popup for the players, like a version update
 * message, on what changed in the rating and why standouts changed). Shown once per visitor and closed with a click;
 * the key below is kept in the browser. A new notice = new KEY and new text.
 */
(function () {
  'use strict';
  const KEY = 'hb-whatsnew-rating-v8b';
  const TITLE = 'עדכון בשיטת הדירוג';
  const TAG = 'גרסת דירוג 8 · 14 בדצמבר';
  const ITEMS = [
    'הדירוג מתחשב עכשיו בתפקיד שלך ובכמה שניסית. מי שעוקף שחקנים, מוסר כדורי עומק ומבשל, נסלח על חלק מהאיבודים באמצע המגרש ובהתקפה. איבוד ליד השער שלנו עדיין עולה מחיר מלא.',
    'חלוץ שכבש או בישל, ועקף שחקנים או מסר טוב, כמעט לא נענש על איבודים באמצע ובהתקפה, כל עוד יש לו בערך כמו לחברים במשחק. רק כמות חריגה באמת מורידה.',
    'משחק מכריע מקבל ציון גבוה. קשר או מגן עם 2 שערים ובישולים יחד מקבל לפחות 7.5, ועם 3 לפחות 8.5. לחלוץ זה 3 ו-4.',
    'מי שמתקל וחוטף כמו הממוצע של הקבוצה במשחק, או יותר, לא נענש על יציאה מהעמדה.',
    'כל המשחקים השמורים חושבו מחדש לפי השיטה החדשה. לכן התחלפו שני מצטיינים: מצטיין 13 בדצמבר הוא The Punisher, ומצטיין השבוע של 6 בדצמבר הוא T. GARZEN.',
    'סיכומי המאמן שכבר נכתבו לא השתנו. מהמשחקים הבאים אבי כותב לפי השיטה החדשה.',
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
