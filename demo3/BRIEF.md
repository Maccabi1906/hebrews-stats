# Demo 3: "Hebrews Intelligence" main dashboard

The owner's own design direction (verbatim summary of his message): not a regular sports site but a **Sports Intelligence Platform + Futuristic Data Dashboard**: a club's tech control room. Live data, interactive charts, trends, ratings, performance analysis, subtle motion that reacts to data.
Learn from: Flightradar24 (a live system monitoring activity, info panels open on selection, overview + detail), Cloudflare Radar (lots of data without clutter, period comparisons, trends), PostHog (widgets, filters, drill into any number), DefiLlama (dark, dense, serious), Grafana (real-time, anomalies/alerts, status). Stadium analytics motion UI, NBA player dashboard, F1 telemetry.
Visual: graphite / near-black background; **cyan and lime green** as accents; glowing chart lines but not overdone; sharp technical typography; subtle translucency on some panels only (not glassmorphism everywhere); smooth animations that emphasise data change.
Structure he sketched: header "HEBREWS / INTELLIGENCE" + "SYSTEM ONLINE"; KPI row (win rate with change, wins, goals, form); PERFORMANCE TREND chart of the last 10 matches; AI COACH INSIGHT card (title + insight + tag like "TACTICAL ATTENTION"); PLAYER PERFORMANCE ranking.
Motion table: load = numbers and charts appear progressively; data change = chart animates, never jumps; player ranking = smooth position change; trends = line draws progressively; standout = subtle highlight; AI coach = conclusions appear in stages; navigation = smooth transitions between analysis views.
His recommendation: build a unified design language and one main dashboard screen first; apply to all screens only after approval. Don't break the working system.

## Hard rules
- REAL data only (his mock numbers were illustrative). Never invent a grade like "A+": every number must be computed and labelled in Hebrew (CLAUDE.md: every number explains itself, FIFA names, "הדירוג שלנו" 1-10, EA values labelled EA, "ניצול מצבים", friendlies excluded from our rating). Labels: Hebrew primary; short English mono micro-labels (e.g. "WIN RATE") are fine as decoration next to Hebrew.
- Coach insight text comes from the existing coach summaries (data/summaries.js), attributed "אבי נמני · נכתב על ידי Claude בדמות המאמן". Don't make up insights. Anomalies may be computed in code (e.g. outliers vs player's own average) and must be true.
- Hebrew RTL, `lang="he" dir="rtl"`. Phone 390px: no horizontal scroll, all widgets stack. Desktop 1440.
- CSP like /home/user/hebrews-stats/index.html (script-src 'self', no inline scripts). ECharts 5.6 vendored at demo3/vendor/echarts.min.js (classic script, `window.echarts`). Optionally use 3D accents from ../demo2/assets/crest.glb via ../demo2/vendor three.js only if cheap; not required.
- Only edit files in demo3/. Reuse the data logic from /home/user/hebrews-stats/demo/demo.js and /home/user/hebrews-stats/demo2/exhibits.js (both work with the real helpers in ../js/*.js: buildClub, buildMatches, buildSquad, competitive, playerPeriod, toRating, buildAwards, CALL_NAMES, AVATARS, avatarHtml etc.). Data scripts: ../data/hebrews.js, ../data/summaries.js, ../data/opponents.js, ../js/util.js, ../js/events.js, ../js/model.js, ../js/performance.js.
- Avatars: ../assets/avatars/*.webp (7 players), coach ../assets/coach.webp, crest ../assets/crest.webp.
- Fonts (Google): pick a sharp technical pair with Hebrew support, e.g. "Heebo" or "Rubik" for Hebrew + "JetBrains Mono" or "IBM Plex Mono" for digits/micro labels. Optional display: "Karantina".
- Emil Kowalski skills at /tmp/ek/skills/skills/* (emil-design-eng, animate, animation-performance, review-animations) are the motion/design standard. prefers-reduced-motion fully supported.

## Files and owners (parallel)
- `demo3/tokens.css`, `demo3/ui.css`, `demo3/index.html` (shell + static skeleton) — intel-system agent.
- `demo3/data.js` (classic; computes `window.INTEL` and dispatches `intel:data`) and `demo3/widgets.js` (renders every widget + ECharts) — intel-data agent.
- `demo3/motion.js` + `demo3/motion.css` — intel-motion agent.

## Shell / DOM contract
`<body>`: `.ix-app` grid: `.ix-rail` (left-edge in RTL = inline-end; icon nav: סקירה, משחקים, שחקנים, מאמן, טבלאות; only "סקירה" works in the demo, others show "בקרוב" tooltip), `.ix-top` (brand "HEBREWS / INTELLIGENCE", `.ix-status` with pulsing dot "SYSTEM ONLINE · מתעדכן כל 10 דקות", last EA sync time, a live clock), `.ix-main` grid of `.ix-widget` cards. Each widget: `<section class="ix-widget" data-widget="<id>">` with `.ix-widget__head` (`.ix-widget__title` Hebrew, `.ix-widget__code` mono English micro label, optional `.ix-widget__meta`), `.ix-widget__body`.
Widget ids (intel-system creates empty containers; intel-data fills bodies):
- `kpi` — 4-5 KPI tiles `.ix-kpi` (`.ix-kpi__label`, `.ix-kpi__value[data-value]`, `.ix-kpi__delta.is-up|is-down`, `.ix-kpi__sub`, small sparkline `.ix-kpi__spark` canvas/svg): win rate (league+playoff, change vs previous 10), wins, goals per match, ניצול מצבים, EA skill rating + league.
- `trend` — ECharts line/area: our team rating (average "הדירוג שלנו") and goals for/against across the last 10 competitive matches, with period toggle chips (`.ix-chip[data-period="10|20|all"]`).
- `feed` — Flightradar-style live feed: latest matches as rows `.ix-feed__row` (time, opponent, score, result, players count); selecting one opens `.ix-drawer` detail panel (scorers/ratings/coach headline) sliding from the edge.
- `insight` — AI coach card: headline, 2-3 staged conclusions (`.ix-insight__step`), tag chip (e.g. "לשמר" / "לתקן").
- `players` — ranking list `.ix-rank__row[data-tag]` with avatar, FIFA name, position, our rating with bar; sort toggles (`.ix-chip[data-sort="rating|goals|assists|form"]`) that re-order with FLIP animation.
- `alerts` — Grafana-style anomalies: computed, true outliers (e.g. a player's last match far above/below his own average), each `.ix-alert.is-good|is-warn`.
- `standout` — today's standout with avatar and subtle highlight.
Events: `intel:data` (data ready), `intel:rendered` (widgets rendered; motion.js starts), `intel:reorder` (before a ranking re-sort, detail {container}), `intel:select` (feed row selected).
