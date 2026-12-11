/* "מצטיינים": daily and weekly standouts by our performance index, the ranking behind them, and the Claude summary per 10 matches. */
(function () {
  'use strict';
  const { esc, fmt, $, PERF_GROUPS, PERF_WEIGHTS, PERF_BONUS } = window.HB;

  const MONTHS_FMT = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const dayLabel = (key) => MONTHS_FMT.format(new Date(`${key}T12:00:00Z`));
  const weekLabel = (key) => {
    const end = new Date(`${key}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 6);
    return `${dayLabel(key)} – ${MONTHS_FMT.format(end)}`;
  };
  const DEC = new Intl.NumberFormat('he-IL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const dec = (n) => DEC.format(n);
  const signed = (n) => (n === 0 ? '0' : `${n > 0 ? '+' : '−'}${dec(Math.abs(n))}`);
  const pctText = (v) => (v === null || v === undefined ? '—' : `${v}%`);

  function nameOf(squad, tag) {
    const p = squad.find((s) => s.tag === tag);
    return p ? p.proName : tag;
  }

  function playerBtn(squad, tag) {
    return `<button class="link-btn" type="button" data-player="${esc(tag)}"><bdi>${esc(nameOf(squad, tag))}</bdi></button>`;
  }

  function partsBar(parts) {
    return `<ul class="aw-parts">${PERF_GROUPS.map((g) => `<li class="${parts[g.key] < 0 ? 'neg' : ''}">
      <span>${g.label}</span><b><bdi>${signed(parts[g.key])}</bdi></b></li>`).join('')}</ul>`;
  }

  function winnerCard(kind, period, squad, summary) {
    if (!period || !period.winner) {
      return `<article class="aw-card aw-empty"><h3>${kind === 'day' ? 'מצטיין היום' : 'מצטיין השבוע'}</h3><p>עוד אין משחקים בתקופה הזו.</p></article>`;
    }
    const w = period.winner;
    const e = w.efficiency;
    const line = summary?.players?.find((p) => p.name === w.name);
    const when = kind === 'day' ? dayLabel(period.key) : weekLabel(period.key);
    return `<article class="aw-card aw-${kind}">
      <header>
        <h3>${kind === 'day' ? 'מצטיין היום' : 'מצטיין השבוע'}</h3>
        <p>${esc(when)}, ${fmt(period.matches)} משחקים</p>
      </header>
      <div class="aw-main">
        <div class="aw-name">${playerBtn(squad, w.name)}</div>
        <div class="aw-score" data-tip="מדד ביצוע ממוצע למשחק"><b>${dec(w.index)}</b><span>מדד ביצוע</span></div>
      </div>
      <dl class="aw-facts">
        <div><dt>שערים ובישולים</dt><dd>${fmt(w.totals.goals)} ש׳, ${fmt(w.totals.assists)} ב׳</dd></div>
        <div><dt>ניצול מצבים</dt><dd>${pctText(e.shotConversion)}</dd></div>
        <div><dt>דיוק מסירות</dt><dd>${pctText(e.passAccuracy)}</dd></div>
        <div><dt>איבודים למשחק</dt><dd>${e.lossesPerMatch === null ? '—' : dec(e.lossesPerMatch)}</dd></div>
      </dl>
      ${partsBar(w.parts)}
      ${line ? `<p class="aw-quote">${esc(line.strength)}</p>` : ''}
      <p class="aw-small">${fmt(w.games)} משחקים, ${fmt(w.wins)} ניצחונות. כדי להיבחר צריך לשחק לפחות ${fmt(period.minGames)} מהמשחקים.</p>
    </article>`;
  }

  function rankingTable(period, squad) {
    const head = ['שחקן', 'משחקים', 'מדד', ...PERF_GROUPS.map((g) => g.label), 'ניצול מצבים', 'דיוק מסירות', 'איבודים למשחק'];
    const rows = period.rows.map((r, i) => `<tr class="${r === period.winner ? 'is-top' : ''}" data-name="${esc(r.name)}">
      <th scope="row"><span class="aw-rank-n">${fmt(i + 1)}</span>${playerBtn(squad, r.name)}</th>
      <td>${fmt(r.games)}</td>
      <td><b>${dec(r.index)}</b></td>
      ${PERF_GROUPS.map((g) => `<td class="${r.parts[g.key] < 0 ? 'neg' : ''}"><bdi>${signed(r.parts[g.key])}</bdi></td>`).join('')}
      <td>${pctText(r.efficiency.shotConversion)}</td>
      <td>${pctText(r.efficiency.passAccuracy)}</td>
      <td>${r.efficiency.lossesPerMatch === null ? '—' : dec(r.efficiency.lossesPerMatch)}</td>
    </tr>`).join('');
    return `<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody>`;
  }

  function pointList(cls, title, items) {
    if (!items.length) return '';
    return `<div class="aw-points ${cls}"><h5>${title}</h5><ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
  }

  function summaryBlock(summary, squad, label, note) {
    if (!summary) {
      return `<p class="aw-nosum">${esc(label)}. ${note}</p>`;
    }
    return `<div class="aw-summary">
      <h3>${esc(summary.headline)}</h3>
      <p class="aw-team">${esc(summary.team)}</p>
      <div class="aw-players">${summary.players.map((p) => `<article class="aw-player">
        <h4>${playerBtn(squad, p.name)}</h4>
        <p class="aw-conclusion">${esc(p.conclusion ?? p.summary ?? '')}</p>
        ${p.keyStats?.length ? `<dl class="aw-stats">${p.keyStats.map((k) => `<div><dt>${esc(k.label)}</dt><dd><bdi>${esc(k.value)}</bdi></dd></div>`).join('')}</dl>` : ''}
        ${pointList('aw-plus', 'חוזקות', p.strengths ?? (p.strength ? [p.strength] : []))}
        ${pointList('aw-minus', 'ביקורת', p.critique ?? (p.improve ? [p.improve] : []))}
        ${pointList('aw-focus', 'להמשיך להתמקד', p.focus ?? [])}
      </article>`).join('')}</div>
      <p class="aw-small">נכתב על ידי Claude (${esc(summary.model)}) מתוך הנתונים בלבד.</p>
    </div>`;
  }

  function hallOfFame(awards, squad) {
    const item = (p, label) => (p.winner ? `<li><span>${esc(label)}</span>${playerBtn(squad, p.winner.name)}<b>${dec(p.winner.index)}</b></li>` : '');
    return `<div class="aw-hall">
      <div><h4>מצטייני היום</h4><ol>${awards.days.slice(0, 14).map((d) => item(d, dayLabel(d.key))).join('')}</ol></div>
      <div><h4>מצטייני השבוע</h4><ol>${awards.weeks.slice(0, 10).map((w) => item(w, weekLabel(w.key))).join('')}</ol></div>
    </div>`;
  }

  function formulaBlock() {
    const byGroup = PERF_GROUPS.filter((g) => g.key !== 'team').map((g) => {
      const items = PERF_WEIGHTS.filter(([, , grp]) => grp === g.key);
      return `<div><h4>${g.label}</h4><ul>${items.map(([key, pts]) => `<li><span>${esc(window.HB.statLabel(key))}</span><b><bdi>${signed(pts)}</bdi></b></li>`).join('')}</ul></div>`;
    }).join('');
    const b = PERF_BONUS;
    return `<details class="aw-formula">
      <summary>איך מחושב מדד הביצוע</summary>
      <p>כל פעולה שנספרה במשחק שווה נקודות, והמדד הוא הסכום למשחק (בתקופה: ממוצע למשחק). הציון של EA לא נכנס לחישוב.
      יום משחקים נגמר ב-06:00, כך שסשן שנמשך אחרי חצות נספר ליום שבו התחיל. שבוע מתחיל ביום ראשון.</p>
      <div class="aw-weights">${byGroup}
        <div><h4>תוצאה ושער נקי</h4><ul>
          <li><span>ניצחון</span><b><bdi>${signed(b.WIN_BONUS)}</bdi></b></li><li><span>תיקו</span><b><bdi>${signed(b.DRAW_BONUS)}</bdi></b></li>
          <li><span>שער נקי (הגנה ושוער)</span><b><bdi>${signed(b.CLEAN_SHEET_BONUS)}</bdi></b></li><li><span>גול שספג השוער</span><b><bdi>${signed(b.GK_CONCEDED)}</bdi></b></li>
        </ul></div>
      </div>
    </details>`;
  }

  function renderAwards(matches, squad) {
    const awards = window.HB.buildAwards(matches);
    const store = window.HEBREWS_SUMMARIES || { days: {}, weeks: {} };
    const day = awards.days[0];
    const week = awards.weeks[0];
    $('#awards-cards').innerHTML = winnerCard('day', day, squad) + winnerCard('week', week, squad);

    const blocks = window.HB.buildBlocks(matches);
    const blockSums = store.blocks || {};
    const blockNote = (b) => (b.complete
      ? 'הסיכום המילולי ייכתב בדקות הקרובות.'
      : `עוד ${fmt(window.HB.BLOCK_SIZE - (b.last - b.first + 1))} משחקים והסיכום של הבלוק הזה ייכתב.`);
    const periods = [
      ...blocks.map((b) => ({
        id: `b:${b.key}`, group: 'b', label: `משחקים ${b.first}–${b.last}${b.complete ? '' : ' (בתהליך)'}`,
        period: b, summary: blockSums[b.key], note: blockNote(b),
      })),
      ...awards.days.map((d) => ({ id: `d:${d.key}`, group: 'd', label: `יום ${dayLabel(d.key)}`, period: d, note: 'סיכום מילולי נכתב לכל 10 משחקים. בחרו בלוק משחקים מהרשימה.' })),
      ...awards.weeks.map((w) => ({ id: `w:${w.key}`, group: 'w', label: `שבוע ${weekLabel(w.key)}`, period: w, note: 'סיכום מילולי נכתב לכל 10 משחקים. בחרו בלוק משחקים מהרשימה.' })),
    ];
    const select = $('#awards-period');
    const opts = (g) => periods.filter((p) => p.group === g).map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join('');
    select.innerHTML = `<optgroup label="כל 10 משחקים">${opts('b')}</optgroup><optgroup label="ימים">${opts('d')}</optgroup><optgroup label="שבועות">${opts('w')}</optgroup>`;
    const show = (id) => {
      const p = periods.find((x) => x.id === id);
      if (!p) return;
      $('#awards-table').innerHTML = rankingTable(p.period, squad);
      $('#awards-summary').innerHTML = summaryBlock(p.summary, squad, p.label, p.note);
    };
    select.addEventListener('change', () => show(select.value));
    /* Open on the newest block that has a summary, else the newest block. */
    const first = periods.find((p) => p.group === 'b' && p.summary) || periods[0];
    if (first) {
      select.value = first.id;
      show(first.id);
    }
    else $('#awards-table').innerHTML = '<tbody><tr><td class="empty">אין עדיין משחקים שמורים.</td></tr></tbody>';

    $('#awards-hall').innerHTML = hallOfFame(awards, squad);
    $('#awards-formula').innerHTML = formulaBlock();
  }

  window.HB = Object.assign(window.HB, { renderAwards });
})();
