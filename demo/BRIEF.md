# Futuristic redesign: DEMO brief (not the full site)

Repo: /home/user/hebrews-stats (static GitHub Pages site, Hebrew RTL, `lang="he" dir="rtl"`).
Read /home/user/hebrews-stats/CLAUDE.md for the owner's rules (Hebrew wording, "ניצול מצבים", FIFA names not gamertags, every number explained, no horizontal scroll on phone, ratings shown 1-10 only).
Design skills (Emil Kowalski): /tmp/ek/skills/skills/* and /tmp/ek/skills/ui-cheatsheet.md, performance-cheatsheet.md.

## Goal
A standalone demo page `demo/index.html` that shows the owner what a futuristic, "everything is documented in an advanced interface" version of the site feels like.
Feel: a club operations / scouting command center. Dark, precise, data-dense but calm. HUD panels, thin luminous strokes, monospaced tabular numbers, scan/telemetry accents, the player avatars as "dossier" portraits. Restraint over neon soup: Linear/Vercel quality, not a gaming-RGB cliché.
Club colors stay recognizable: kit gold #f7de0a, royal #2152d0, navy #0f2557. Win #16935a, loss #d23f37, draw #8a93a6.
Fonts available (CSP allows Google Fonts): Rubik (body), Karantina (display). You may add ONE more Google font with Hebrew support if needed (e.g. "Heebo" or a mono like "IBM Plex Mono" for digits only).
Do NOT touch files outside `demo/`. Do NOT touch js/summary scripts or scripts/. Read-only use of `data/*.js`, `js/util.js`, `js/model.js`, `js/performance.js`, `assets/`.
CSP of the real site: no inline scripts, no external scripts. Keep demo the same (scripts as files, `script-src 'self'`).
Mobile first: must look great at 390px wide with no horizontal scroll, and scale to desktop 1440px.

## Files and owners
- `demo/tokens.css` + `demo/components.css`: design-system agent.
- `demo/index.html` + `demo/demo.js`: data/layout agent.
- `demo/motion.js` + `demo/motion.css`: motion agent.
index.html loads, in order: Google fonts, `tokens.css`, `components.css`, `motion.css`; then `../data/hebrews.js`, `../data/summaries.js`, `../data/opponents.js`, `../js/util.js`, `../js/model.js`, `../js/performance.js` (whatever demo.js truly needs from them), then `demo.js`, then `motion.js`.
Asset paths from demo/: `../assets/avatars/*.webp`, `../assets/coach.webp`, `../assets/crest.webp`.

## Shared markup contract (all three agents rely on these class names)
Page sections, in order:
1. `<header class="hud-hero">`: club command header. Inside: `.hud-hero__crest` (img), `.hud-hero__title` (club name), `.hud-hero__meta` (league, skill rating), `.hud-readouts` with several `.readout` (each: `.readout__label`, `.readout__value` [numbers], `.readout__unit` optional). Also `.form-strip` with `.form-pip.is-win|is-draw|is-loss` for last 10 games. A live status chip `.live-chip` ("מתעדכן כל 10 דקות", last update time).
2. `<section class="hud-section" id="matchday">`: latest match day. `.panel` containing `.match-row` items (each: `.match-row__score`, `.match-row__opp`, `.match-row__result.is-win|...`, `.match-row__coach` one-line coach headline if exists). Plus a `.panel` "מצטיין היום" with `.dossier` of the standout.
3. `<section class="hud-section" id="squad">`: squad as a grid `.dossier-grid` of `.dossier` cards, one per player WITH an avatar (all 7 avatars must appear) plus players without avatars get an initials monogram `.dossier__monogram`. Each `.dossier`: `.dossier__portrait` (img), `.dossier__name` (FIFA name), `.dossier__callname` (Hebrew call name), `.dossier__pos` (position), `.dossier__rating` (our 1-10 rating, labelled "הדירוג שלנו"), `.dossier__stats` with 3 `.stat` (`.stat__label`, `.stat__value`), `.dossier__id` (a file-number-style tag like "תיק 07"), and `.meter` bars (`.meter__fill` with inline `--v` 0..1) comparing to team average.
4. `<section class="hud-section" id="coach">`: coach terminal `.coach-terminal` with coach avatar, name "אבי נמני", latest coach headline/text excerpt; byline "נכתב על ידי Claude בדמות המאמן".
Generic: `.panel` (HUD panel with corner brackets), `.panel__head` (`.panel__title`, `.panel__tag`), `.chip`, `.num` (tabular numbers, `dir="ltr"` on score strings), `.reveal` (element that motion.js reveals on scroll), `[data-count]` on numbers that motion.js counts up to (value in attribute).
`prefers-reduced-motion: reduce` must disable all non-essential motion.
