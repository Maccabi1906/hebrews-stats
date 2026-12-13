/*
 * Hebrews Intelligence: the "3D moments" (classic script, loaded after js/ix-home.js).
 *
 * 1. Hologram: the avatar in the player profile (player-panel.js, #player=<tag>) is wrapped, after it renders,
 *    in a holographic frame (css/ix-moments.css: scanlines, cyan/lime rim, light sweep, float, pointer parallax).
 *    player-panel.js output is not changed: a MutationObserver on #player-panel-body wraps the <img class="pp-avatar">.
 * 2. Trophy: a small 3D trophy (js/ix-trophy3d.js, dynamic import) beside "מצטיין היום" in the awards view
 *    (#awards-cards .aw-day) and in the home dashboard standout widget. Inserted by observers, so re-renders keep it.
 *    The 3D loads only when its view is shown and the host is on screen, with WebGL, without reduced motion or Save-Data;
 *    otherwise a small static gold trophy (SVG) stays. Created on demand and disposed when the view changes ('ix:view').
 */
(function () {
  'use strict';

  const mq = (q) => (window.matchMedia ? window.matchMedia(q) : null);
  const mqReduce = mq('(prefers-reduced-motion: reduce)');
  const mqFine = mq('(hover: hover) and (pointer: fine)');
  const reduced = () => !!(mqReduce && mqReduce.matches);

  /* ================= 1. hologram ================= */
  const Holo = (function () {
    let frame = 0;
    let target = null;
    let px = 0; let py = 0;

    function wrap(img) {
      if (!img || img.closest('.ixm-holo')) return;
      const holo = document.createElement('span');
      holo.className = 'ixm-holo';
      holo.setAttribute('aria-hidden', 'true');
      const frameEl = document.createElement('span');
      frameEl.className = 'ixm-holo__frame';
      img.replaceWith(holo);
      frameEl.append(img);
      ['ixm-holo__tint', 'ixm-holo__scan', 'ixm-holo__sweep'].forEach((c) => {
        const s = document.createElement('span');
        s.className = c;
        frameEl.append(s);
      });
      const base = document.createElement('span');
      base.className = 'ixm-holo__base';
      holo.append(frameEl, base);
    }
    function scan(root) { root.querySelectorAll('img.pp-avatar').forEach(wrap); }

    function apply() {
      frame = 0;
      if (!target || !target.isConnected) return;
      target.style.setProperty('--ixm-rx', `${(-py * 10).toFixed(2)}deg`);
      target.style.setProperty('--ixm-ry', `${(px * 12).toFixed(2)}deg`);
    }
    function onMove(e) {
      if (reduced() || !(mqFine && mqFine.matches)) return;
      const holo = e.currentTarget.querySelector('.ixm-holo');
      if (!holo) return;
      const r = holo.getBoundingClientRect();
      const span = Math.max(window.innerWidth, 600) / 2;
      px = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / span));
      py = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / span));
      target = holo;
      if (!frame) frame = requestAnimationFrame(apply);
    }
    function onLeave(e) {
      const holo = e.currentTarget.querySelector('.ixm-holo');
      if (holo) { holo.style.removeProperty('--ixm-rx'); holo.style.removeProperty('--ixm-ry'); }
    }

    function init() {
      const body = document.getElementById('player-panel-body');
      if (!body) return;
      scan(body);
      new MutationObserver(() => scan(body)).observe(body, { childList: true, subtree: true });
      const dialog = document.getElementById('player-panel') || body;
      dialog.addEventListener('pointermove', onMove, { passive: true });
      dialog.addEventListener('pointerleave', onLeave, { passive: true });
    }
    return { init };
  })();

  /* ================= 2. trophy ================= */
  const TROPHY_SVG = `<svg class="ixm-trophy__svg" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <defs><linearGradient id="ixm-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbe7a1"/><stop offset=".5" stop-color="#e2b23f"/><stop offset="1" stop-color="#a8761c"/></linearGradient></defs>
    <path d="M20 8h24v12c0 7.2-5.4 13-12 13S20 27.2 20 20z" fill="url(#ixm-gold)"/>
    <path d="M20 12h-7a7 7 0 0 0 8 9M44 12h7a7 7 0 0 1-8 9" fill="none" stroke="url(#ixm-gold)" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M29 33h6v8h-6z" fill="#c9952c"/>
    <path d="M24 41h16l2 6H22z" fill="url(#ixm-gold)"/>
    <rect x="19" y="47" width="26" height="7" rx="1.5" fill="#8a5f17"/>
    <path d="M25 12c0 6 2 10 5 12" fill="none" stroke="#fff6d2" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/>
  </svg>`;

  const Trophy = (function () {
    let mod = null;
    let modState = 'idle'; /* idle | loading | ready | off */
    let ctl = null;        /* the one live instance */
    let pending = null;    /* host being mounted */
    let view = null;
    let onScreen = new WeakMap();
    let io = null;

    function allowed() {
      if (reduced()) return false;
      const conn = navigator.connection;
      if (conn && conn.saveData) return false;
      try {
        const c = document.createElement('canvas');
        return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
      } catch (e) { return false; }
    }

    function makeHost(extra) {
      const host = document.createElement('span');
      host.className = `ixm-trophy ${extra}`;
      host.setAttribute('aria-hidden', 'true');
      host.innerHTML = TROPHY_SVG;
      if (io) io.observe(host);
      return host;
    }

    /* Insert a host beside each "today's standout" card that has a winner; idempotent. */
    function ensureHosts() {
      const day = document.querySelector('#awards-cards .aw-card.aw-day');
      if (day && day.querySelector('.aw-main') && !day.querySelector(':scope > .ixm-trophy')) {
        day.classList.add('ixm-has-trophy');
        day.append(makeHost('ixm-trophy--awards'));
      }
      const st = document.querySelector('#ix-dashboard .ix-standout');
      if (st && !st.querySelector(':scope > .ixm-trophy')) {
        st.classList.add('ixm-has-trophy');
        const textCol = st.children[1];
        const host = makeHost('ixm-trophy--home');
        if (textCol) textCol.after(host); else st.append(host);
      }
    }

    function viewOf(host) {
      const v = host.closest('[data-ix-view]');
      return v ? v.getAttribute('data-ix-view') : null;
    }
    function currentHost() {
      if (!view) return null;
      const hosts = document.querySelectorAll('.ixm-trophy');
      for (const h of hosts) if (viewOf(h) === view && h.isConnected) return h;
      return null;
    }

    function drop() {
      if (ctl) {
        ctl.host.classList.remove('is-3d');
        ctl.dispose();
        ctl = null;
      }
    }

    function sync() {
      const host = currentHost();
      if (ctl && ctl.host !== host) drop();
      if (!host) return;
      if (modState === 'off') return;
      const visible = onScreen.get(host) !== false && !document.hidden;
      if (ctl) { ctl.setActive(visible); return; }
      if (!visible || pending === host) return;
      if (modState === 'idle') {
        if (!allowed()) { modState = 'off'; return; }
        modState = 'loading';
        import('./ix-trophy3d.js')
          .then((m) => { mod = m; modState = 'ready'; sync(); })
          .catch((err) => { modState = 'off'; if (window.console) console.info('ix-moments: 3D trophy skipped', err && err.message ? err.message : err); });
        return;
      }
      if (modState !== 'ready') return;
      pending = host;
      mod.mountTrophy(host, { maxDpr: 1.5 })
        .then((c) => {
          pending = null;
          if (host !== currentHost() || ctl) { c.dispose(); sync(); return; }
          ctl = c;
          host.classList.add('is-3d');
          sync();
        })
        .catch((err) => {
          pending = null;
          modState = 'off'; /* the static trophy stays */
          if (window.console) console.info('ix-moments: 3D trophy skipped', err && err.message ? err.message : err);
        });
    }

    function observe(id) {
      const el = document.getElementById(id);
      if (!el) return;
      let queued = false;
      new MutationObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; ensureHosts(); sync(); });
      }).observe(el, { childList: true, subtree: true });
    }

    function init() {
      if ('IntersectionObserver' in window) {
        io = new IntersectionObserver((entries) => {
          entries.forEach((e) => onScreen.set(e.target, e.isIntersecting));
          sync();
        }, { rootMargin: '60px' });
      }
      const shown = document.querySelector('.ix-view:not([hidden])');
      view = shown ? shown.getAttribute('data-ix-view') : null;
      ensureHosts();
      observe('awards-cards');
      observe('ix-dashboard');
      document.addEventListener('ix:view', (e) => {
        view = e.detail && e.detail.view;
        ensureHosts();
        requestAnimationFrame(sync);
      });
      document.addEventListener('visibilitychange', sync);
      sync();
    }
    return { init };
  })();

  /* ================= 3. squad hologram transition =================
   * Opening a player from the squad cards (#squad [data-player]) materialises the profile dialog as a hologram:
   * a cyan line that unfolds, a scan band, a short flicker and the content rising in (css/ix-moments.css, .ixm-holo-open).
   * Only from the squad (owner's request); other ways into the profile keep the regular opening. Off with reduced motion. */
  const HoloOpen = (function () {
    let timer = 0;
    function init() {
      const dialog = document.getElementById('player-panel');
      if (!dialog) return;
      const clear = () => { clearTimeout(timer); dialog.classList.remove('ixm-holo-open'); };
      document.addEventListener('click', (e) => {
        if (reduced() || dialog.open) return;
        if (!e.target.closest || !e.target.closest('#squad [data-player]')) return;
        clear();
        void dialog.offsetWidth; /* restart the animation if it ran before */
        dialog.classList.add('ixm-holo-open');
        timer = setTimeout(clear, 1600);
      }, true);
      dialog.addEventListener('close', clear);
    }
    return { init };
  })();

  function init() {
    try { Holo.init(); } catch (err) { if (window.console) console.warn('ix-moments: hologram failed', err); }
    try { HoloOpen.init(); } catch (err) { if (window.console) console.warn('ix-moments: holo open failed', err); }
    try { Trophy.init(); } catch (err) { if (window.console) console.warn('ix-moments: trophy failed', err); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
