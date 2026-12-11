/* "דברי המאמן": the coach's weekly report (Sunday to Thursday), newest week first, with a picker once there is more than one. */
(function () {
  'use strict';
  const { esc, fmt, $, formatDate } = window.HB;

  const DAY = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const weekLabel = (r) => `ראשון ${DAY.format(new Date(`${r.from}T12:00:00Z`))} עד חמישי ${DAY.format(new Date(`${r.to}T12:00:00Z`))}`;

  /* The few terms the coach uses, in one place, so no line needs decoding. */
  const GLOSSARY = [
    ['כדור עומק', 'מסירה אל מאחורי קו ההגנה של היריבה. הרבה כדורי עומק פירושם שאנחנו שוברים את ההגנה שלהם, ומעט פירושם שהם עושים לנו את זה.'],
    ['בישול', 'המסירה האחרונה לפני שער.'],
    ['בישול שני', 'המסירה שלפני הבישול.'],
    ['ניצול מצבים', 'כמה בעיטות הפכו לשער.'],
    ['איבוד בשליש ההתקפה', 'כדור שאיבדנו קרוב לשער של היריבה. הוא עוצר מתקפה ומחזיר אותה למשחק.'],
    ['איבוד בשליש ההגנה', 'כדור שאיבדנו קרוב לשער שלנו. הוא מסוכן הכי הרבה, כי היריבה כבר קרובה לשער.'],
    ['חטיפה', 'כדור שלקחנו מהיריבה באמצע מסירה שלה.'],
  ];
  const glossary = `<details class="aw-glossary"><summary>מילון קצר: מה כל מונח אומר</summary><dl>${GLOSSARY.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl></details>`;

  function renderCoach(squad) {
    const weeks = (window.HEBREWS_SUMMARIES || {}).weeks || {};
    const keys = Object.keys(weeks).sort().reverse();
    if (!keys.length) {
      $('#coach-report').innerHTML = '<p class="aw-nosum">הדוח השבועי הראשון של המאמן ייכתב ביום חמישי ב-18:00.</p>';
      return;
    }
    const select = $('#coach-week');
    select.innerHTML = keys.map((k) => `<option value="${k}">${esc(weekLabel(weeks[k]))}</option>`).join('');
    $('#coach-pick').hidden = keys.length < 2;
    const show = (key) => {
      const report = weeks[key];
      $('#coach-written').textContent = report.generatedAt ? `נכתב ב-${formatDate(Date.parse(report.generatedAt) / 1000)}, על ${fmt(report.games)} משחקים.` : '';
      $('#coach-report').innerHTML = glossary + window.HB.summaryBlock(report, squad, weekLabel(report), '');
    };
    select.addEventListener('change', () => show(select.value));
    show(keys[0]);
  }

  window.HB = Object.assign(window.HB, { renderCoach });
})();
