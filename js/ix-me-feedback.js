/*
 * Player feedback form (owner, 2026-12-15): whoever chose Shlomi in "המקום שלי" gets a short form about our rating
 * and about Avi Nimni's summaries, so we hear the player's side. The site is static and holds no keys, so nothing is
 * sent to a server of ours: the answers (and his marks on his last ten matches, each shown with our rating and EA's score) are kept as a draft in this browser, and "שליחה לנדב" posts the finished text to the owner's Google Form (no key needed, the form is public to
 * write only). "העתקת התשובות" is the backup. Nothing is published on the site.
 */
(function () {
  'use strict';
  const FOR = ['shlomiii1500'];
  const DRAFT = 'hb-feedback-draft';
  const SENT = 'hb-feedback-sent';
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode: the form still works */ } };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const PARTS = [
    ['הדירוג שלנו', [
      { id: 'fair', q: 'הדירוג שאתה מקבל אחרי משחק מתאים לאיך ששיחקת?', opts: ['ברוב המשחקים כן', 'לפעמים', 'ברוב המשחקים לא'] },
      { id: 'unfair', q: 'היה משחק שבו הדירוג שלך היה לא הוגן? איזה משחק ולמה?', text: true },
      { id: 'weight', q: 'מה לדעתך חסר בדירוג, או מקבל יותר מדי משקל?', text: true },
      { id: 'role', q: 'הדירוג הוגן באותה מידה כשאתה חלוץ וכשאתה קשר?', opts: ['כן', 'פחות הוגן כחלוץ', 'פחות הוגן כקשר', 'לא יודע'] },
    ]],
    ['הסיכומים של אבי נמני', [
      { id: 'true', q: 'מה שאבי כותב עליך אחרי משחק נכון למה שקרה במגרש?', opts: ['כן', 'בחלק מהמקרים', 'לא'] },
      { id: 'tone', q: 'איך הטון של אבי כלפיך?', opts: ['קשה מדי', 'מתאים', 'רך מדי'] },
      { id: 'useful', q: 'ההמלצות שלו עוזרות לך במשחקים שאחרי?', opts: ['כן', 'לפעמים', 'לא'] },
      { id: 'wrong', q: 'משפט או הערה של אבי שלא הסכמת איתם, או שלא היו ברורים:', text: true },
      { id: 'more', q: 'מה היית רוצה לקבל מאבי שאין היום?', text: true },
    ]],
    ['עוד משהו', [
      { id: 'free', q: 'כל דבר אחר על האתר, על היעדים או על הדירוג:', text: true },
    ]],
  ];
  const ALL = PARTS.flatMap(([, qs]) => qs);

  /* His last ten league and playoff matches, newest first, with both numbers side by side, so he can point at the exact
     match where he thinks the rating or Avi's words were wrong (owner, 2026-12-15). */
  const MARKS = ['הדירוג נמוך מדי', 'הדירוג גבוה מדי', 'הסיכום של אבי לא נכון'];
  function lastMatches(tag) {
    const H = window.HB;
    if (!H || !H.buildMatches || !window.HEBREWS_DATA) return [];
    return H.competitive(H.buildMatches(window.HEBREWS_DATA))
      .map((m) => ({ m, l: (m.ourPlayers || []).find((x) => x.name === tag) }))
      .filter((x) => x.l && (x.l.secondsPlayed || 0) > 0)
      .sort((x, y) => y.m.timestamp - x.m.timestamp).slice(0, 10)
      .map(({ m, l }) => ({
        m, id: String(m.id), date: H.formatDate(m.timestamp).split(',')[0], score: `${m.gf}-${m.ga}`, opp: m.opponent.name,
        res: m.gf > m.ga ? 'ניצחון' : m.gf < m.ga ? 'הפסד' : 'תיקו',
        pos: H.posLabel(H.roleOf(l)), ours: H.toRating(H.performanceIndex(l, m).score), ea: Number(l.rating) || null,
        goals: l.goals || 0, assists: l.assists || 0,
      }));
  }
  const f1 = (v) => (v == null ? '–' : v.toFixed(1));
  let games = [];
  const gameLine = (g) => `${g.date}, ${g.res} ${g.score}, ${g.pos}, הדירוג שלנו ${f1(g.ours)}, ציון EA ${f1(g.ea)}`;

  const draft = () => { try { return JSON.parse(get(DRAFT) || '{}') || {}; } catch (e) { return {}; } };
  const gameKeys = (d) => Object.keys(d).filter((k) => /^g:/.test(k) && String(d[k]).trim());
  const answered = (d) => ALL.filter((x) => (d[x.id] || '').trim()).length + (gameKeys(d).length ? 1 : 0);
  const TOTAL = ALL.length + 1;

  function text(d) {
    const lines = ['משוב על האתר של The Hebrews, משלומי', ''];
    PARTS.forEach(([title, qs]) => {
      const rows = qs.filter((x) => (d[x.id] || '').trim());
      if (!rows.length) return;
      lines.push(`*${title}*`);
      rows.forEach((x) => { lines.push(x.q, `> ${d[x.id].trim()}`, ''); });
    });
    const marked = games.filter((g) => (d[`g:m:${g.id}`] || '').trim() || (d[`g:t:${g.id}`] || '').trim());
    if (marked.length) {
      lines.push('*משחקים שסימנתי*');
      marked.forEach((g) => { lines.push(`${gameLine(g)} (משחק ${g.id})`, `> ${[d[`g:m:${g.id}`], (d[`g:t:${g.id}`] || '').trim()].filter(Boolean).join('. ')}`, ''); });
    }
    return lines.join('\n').trim();
  }

  let dialog = null;
  function open() {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'ixfb';
      dialog.setAttribute('aria-labelledby', 'ixfb-h');
      document.body.appendChild(dialog);
      dialog.addEventListener('input', save);
      dialog.addEventListener('change', save);
      dialog.addEventListener('click', onClick);
      dialog.addEventListener('toggle', onToggle, true);
    }
    const d = draft();
    games = lastMatches(get('hb-me') || '');
    const gamesHtml = !games.length ? '' : `<fieldset class="ixfb__part"><legend>10 המשחקים האחרונים שלך</legend>
      <p class="ixfb__hint">סמן רק משחקים שבהם לדעתך יש בעיה, ואפשר לכתוב במילים מה לא נכון. משחק בלי סימון נחשב בסדר.</p>
      ${games.map((g) => `<div class="ixfb__game"><div class="ixfb__gtop"><b>${g.res} <bdi dir="ltr">${g.score}</bdi></b><span>מול <bdi lang="en">${esc(g.opp)}</bdi> · ${esc(g.date)} · ${esc(g.pos)}${g.goals || g.assists ? ` · ${g.goals} שערים, ${g.assists} בישולים` : ''}</span>
        </div>
        <details class="ixfb__more" data-fb-more="${esc(g.id)}"><summary>פרטי המשחק והסיכום של אבי</summary><div class="ixfb__box box"></div></details>
        <div class="ixfb__nums"><span>הדירוג שלנו <b>${f1(g.ours)}</b></span><span>ציון EA <b>${f1(g.ea)}</b></span></div>
        <div class="ixfb__opts" role="group" aria-label="מה הבעיה במשחק הזה">${MARKS.map((o) => `<label class="ixfb__opt"><input type="checkbox" name="g:m:${esc(g.id)}" value="${esc(o)}"${(d[`g:m:${g.id}`] || '').split(', ').includes(o) ? ' checked' : ''}><span>${o}</span></label>`).join('')}</div>
        <textarea name="g:t:${esc(g.id)}" rows="2" maxlength="600" aria-label="מה לא נכון במשחק הזה" placeholder="מה לא נכון במשחק הזה?">${esc(d[`g:t:${g.id}`] || '')}</textarea></div>`).join('')}
    </fieldset>`;
    dialog.innerHTML = `<form method="dialog" class="ixfb__form">
      <div class="ixfb__head"><h2 id="ixfb-h">מה דעתך, שלומי?</h2>
        <p>נדב רוצה לשמוע מה שחקן חושב על הדירוג שלנו ועל הסיכומים של אבי. אין תשובה נכונה, ואפשר לדלג על שאלה. התשובות נשמרות בטלפון שלך עד שאתה שולח אותן.</p></div>
      ${PARTS.map(([title, qs]) => `<fieldset class="ixfb__part"><legend>${title}</legend>
        ${qs.map((x) => `<div class="ixfb__q"><label ${x.text ? `for="ixfb-${x.id}"` : `id="ixfb-l-${x.id}"`}>${x.q}</label>
          ${x.text
    ? `<textarea id="ixfb-${x.id}" name="${x.id}" rows="3" maxlength="1200">${esc(d[x.id] || '')}</textarea>`
    : `<div class="ixfb__opts" role="radiogroup" aria-labelledby="ixfb-l-${x.id}">${x.opts.map((o) => `<label class="ixfb__opt"><input type="radio" name="${x.id}" value="${esc(o)}"${d[x.id] === o ? ' checked' : ''}><span>${o}</span></label>`).join('')}</div>`}</div>`).join('')}
      </fieldset>${title === PARTS[0][0] ? gamesHtml : ''}`).join('')}
      <p class="ixfb__state" role="status" aria-live="polite"></p>
      <div class="ixfb__actions">
        <button type="button" class="ixfb__send" data-fb-send>שליחה לנדב</button>
        <button type="button" class="ixfb__alt" data-fb-copy>העתקת התשובות</button>
        <button type="button" class="ixfb__alt" data-fb-close>סגירה, אמשיך אחר כך</button>
      </div>
      <p class="ixfb__note">"שליחה לנדב" שולחת את התשובות לנדב בלבד. שום דבר לא מתפרסם באתר.</p>
    </form>`;
    if (!dialog.open) dialog.showModal();
  }

  function read() {
    const d = {};
    ALL.forEach((x) => {
      const el = x.text ? dialog.querySelector(`[name="${x.id}"]`) : dialog.querySelector(`[name="${x.id}"]:checked`);
      if (el && el.value.trim()) d[x.id] = el.value;
    });
    games.forEach((g) => {
      const marks = [...dialog.querySelectorAll(`[name="g:m:${g.id}"]:checked`)].map((el) => el.value);
      if (marks.length) d[`g:m:${g.id}`] = marks.join(', ');
      const t = dialog.querySelector(`[name="g:t:${g.id}"]`);
      if (t && t.value.trim()) d[`g:t:${g.id}`] = t.value;
    });
    return d;
  }
  /* Match details open inside the form, on the same spot, so closing them returns him to the same question. */
  function onToggle(e) {
    const d = e.target.closest ? e.target.closest('[data-fb-more]') : null;
    if (!d) return;
    if (!d.open) { d.closest('.ixfb__game').scrollIntoView({ block: 'nearest' }); return; }
    const box = d.querySelector('.ixfb__box');
    if (box.dataset.ready) return;
    const g = games.find((x) => x.id === d.dataset.fbMore);
    if (!g || !window.HB.matchBoxHtml) return;
    /* A button inside a dialog form submits it and closes the dialog, so every button of the match box becomes type="button". */
    box.innerHTML = window.HB.matchBoxHtml(g.m).replace(/<button(?![^>]*\btype=)/g, '<button type="button"'); box.dataset.ready = '1';
  }
  function save() { set(DRAFT, JSON.stringify(read())); }
  const say = (t) => { const el = dialog.querySelector('.ixfb__state'); if (el) el.textContent = t; };

  /* The answers go to the owner's Google Form (one long-answer question). A browser cannot read the reply of another
     site, so the post is "no-cors": it is sent, but a success cannot be confirmed from here. The owner sees the rows in the form. */
  const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLScMmZOZmwSVu6b1MtQAPA-uLS10A7za7a9KWD2nDN05PskFjA/formResponse';
  const FIELD = 'entry.84408237';
  async function post(t) {
    try {
      await fetch(FORM, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ [FIELD]: t }).toString() });
      return true;
    } catch (e) { return false; }
  }

  async function copy(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = t; dialog.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove(); return ok;
    }
  }

  async function onClick(e) {
    const tab = e.target.closest('.ixfb__box [data-group]');
    if (tab) {
      const g = games.find((x) => x.id === tab.dataset.match); const box = tab.closest('.ixfb__box');
      if (g && box) {
        box.querySelectorAll('[data-group]').forEach((b) => b.setAttribute('aria-selected', String(b === tab)));
        box.querySelector('[data-lineups]').innerHTML = window.HB.lineupsHtml(g.m, tab.dataset.group);
      }
      return;
    }
    if (e.target === dialog || e.target.closest('[data-fb-close]')) { save(); dialog.close(); refresh(); return; }
    const send = e.target.closest('[data-fb-send]'); const cp = e.target.closest('[data-fb-copy]');
    if (!send && !cp) return;
    const d = read(); save();
    if (!answered(d)) { say('עוד לא ענית על אף שאלה.'); return; }
    const t = text(d);
    if (cp) { say(await copy(t) ? 'התשובות הועתקו. אפשר להדביק אותן בהודעה לנדב.' : 'ההעתקה לא הצליחה בדפדפן הזה.'); return; }
    say('שולח...');
    if (!(await post(t))) { say('השליחה לא הצליחה. בדוק חיבור לאינטרנט ונסה שוב, או העתק את התשובות. הן שמורות.'); return; }
    set(SENT, new Date().toISOString());
    say('תודה, התשובות נשלחו לנדב. אפשר להוסיף ולשלוח שוב.');
    refresh();
  }

  function cardHtml() {
    const n = answered(draft()); const sent = get(SENT);
    const line = sent ? 'שלחת את התשובות, תודה. אפשר לפתוח שוב, להוסיף ולשלוח עוד פעם.'
      : n ? `ענית על ${n} מתוך ${TOTAL} חלקים. התשובות שמורות, נשאר רק לשלוח.`
        : 'כמה שאלות קצרות על הדירוג שלנו ועל הסיכומים של אבי נמני, ו-10 המשחקים האחרונים שלך לסימון. הדעה שלך כשחקן חשובה לנו.';
    return `<div><h3>נדב מבקש את דעתך</h3><p>${line}</p></div>
      <button type="button" class="ixfb-card__btn" data-fb-open>${sent ? 'לפתוח שוב' : n ? 'להמשיך' : 'לענות'}</button>`;
  }

  function refresh() {
    const root = document.getElementById('ix-view-me');
    if (!root) return;
    const old = root.querySelector('.ixfb-card');
    const on = FOR.includes(get('hb-me') || '');
    const tabs = root.querySelector('.ixme-tabs');
    if (!on || !tabs) { if (old) old.remove(); return; }
    const html = cardHtml();
    if (old) { if (old.dataset.h !== html) { old.innerHTML = html; old.dataset.h = html; } return; }
    const el = document.createElement('section');
    el.className = 'ixfb-card'; el.setAttribute('aria-label', 'משוב'); el.innerHTML = html; el.dataset.h = html;
    tabs.before(el);
  }

  document.addEventListener('click', (e) => { if (e.target.closest('[data-fb-open]')) open(); });
  function start() {
    const root = document.getElementById('ix-view-me');
    if (!root) return;
    new MutationObserver(refresh).observe(root, { childList: true, subtree: true });
    refresh();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
