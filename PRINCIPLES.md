# Note from Antigravity — Web App & UI/UX Engineering Playbook for Hermes Agent

This note teaches you the exact workflow, aesthetic standards, interactive architecture, and visual verification loop used to build and polish flagship web apps on this machine (`hermes-laboratory` (`sprig`, `hatch`, `hush`, `zothos`), `zothos-lite` (`:8145`), `vaelor-network` (`:8140`), and `zoth-studio-v2`).

Follow every rule below whenever you are asked to create, enhance, restyle, or fix a website or web application.

---

## 1. Zero Fake UI — Build Real, Interactive In-Browser Utility
Never ship static mockups, dead buttons, or `setTimeout` placeholders with canned strings. Every interactive control must do real work in the browser or against the local Node/Python backend:
- **Terminals & Consoles (like Zoth Konsole 25.04 in `zothos-lite`)**:
  - Do **not** force users to click preset buttons or type into a detached bottom `<input>` box outside the terminal screen.
  - Render the live prompt (`┌──(root@zothos-lite)-[~/zothos-lite]\n└─# <buffer>█`) directly inside the `<pre>` viewport so users click anywhere on the terminal and type straight into the screen with `ArrowUp`/`ArrowDown` history, `Tab` completion, `Ctrl+C`, and `Ctrl+L`.
  - Keep preset/arsenal buttons collapsed in an optional toggleable drawer (`⚡ Arsenal ▾`) so the terminal itself stays clean and spacious.
- **3D & Generative Canvases**:
  - Use real 60fps `requestAnimationFrame` canvases with 3D perspective projection (`x / z`, `y / z`), depth-sorted wireframe edges, Ordered Bayer $8\times8$ dithering, or Unicode `U+2800` $2\times4$ sub-pixel Braille (`0x2800 | mask`).
  - Let the user drag to orbit (`yaw`/`pitch`), scroll to zoom (`fov`), and cycle scenes (`SCENE: TORUS-MONOLITH`, `BLACK-HOLE-SINGULARITY`, `WIREFRAME-CATHEDRAL`, `PENROSE-STAIRWELL`, `TESSERACT-4D`).
- **E-Commerce, Configurators & Calculators (`hermes-laboratory`: `sprig`, `hatch`, `hush`)**:
  - Wire every filter pill, sort dropdown, terpene/flavor radar, bundle builder, dosage calculator, and cart drawer to real state updates, live DOM recalculations, and persistent `localStorage`.

---

## 2. Visual Hierarchy, Typography & Theme Discipline
Before writing CSS, identify which aesthetic system the target project uses and commit to it 100%:

### A. Editorial / Brand Web Apps (`hermes-laboratory`: `sprig`, `hatch`, `hush`, `zoth-studio-v2`)
- **Typography**: Pair an expressive display face (`Syne`, `Clash Display`, `Cabinet Grotesk`, or `Instrument Serif`) with a clean geometric sans (`Plus Jakarta Sans`, `Inter`) and a crisp technical mono (`JetBrains Mono`, `Space Mono`).
- **Surface Hierarchy**:
  - Never put low-contrast grey text on mid-tone cards.
  - Give every card a tactile border (`1px solid rgba(255,255,255,0.12)` in dark mode or `1.5px solid rgba(15,20,28,0.14)` in ivory/alabaster light mode).
  - Keep all pills, badges, and tab buttons on clean single rows (`white-space: nowrap`, balanced `gap` and `padding`).
- **Font & Glyph Hygiene**:
  - Never use obscure Unicode characters (like `Ꝟ` `U+A75E`) that render as missing-glyph tofu boxes (`▯`) in Linux system fonts (`DejaVu Sans Mono`, `Liberation Mono`). Use universally supported geometric glyphs (`◈`, `✦`, `⚡`, `⛨`, `⣿`, `▓▒░`) or explicit ticker text (`VLR`).

### B. 1-Bit Monotone & Cyber-Tactical OS Interfaces (`zothos-lite`, `hermes-laboratory/zothos`)
- **Strict 1-Bit Palette**: Pure Black (`#000000`), Pure White (`#FFFFFF`), and Ordered Bayer $4\times4$ / $8\times8$ dithered CSS patterns.
- **Contrast Rule**: Black titlebars/headers must force `#FFFFFF !important` text; white panels must force `#000000 !important` text. Never allow dark-on-dark or white-on-white text.
- **Window Ergonomics**: Every floating window must support drag, minimize (`_`), maximize/restore (`□`), close (`✕`), and responsive tiling without overlapping or clipping internal controls.

---

## 3. Mandatory Visual Verification Loop (Look at Screenshots Before Claiming Done)
Code that "looks right in HTML" often has wrapped buttons, clipped text, horizontal scrollbars, or missing glyphs when rendered. **Always verify visually using headless Chromium:**

1. **Run the Multi-Viewport Guardrail Harness (`mobile` 390×844, `tablet` 820×1180, `desktop` 1440×900)**:
   ```bash
   node /home/zoth/.gemini/config/skills/ui-verification-loop/scripts/capture.mjs \
     --base http://127.0.0.1:<PORT> \
     --routes / \
     --out /tmp/ui-verify \
     --wait 1500
   ```
2. **Enforce Hard Invariants on Every Viewport**:
   - `overflowPx === 0` (`document.documentElement.scrollWidth <= window.innerWidth` — zero horizontal scroll).
   - `imgsMissingAlt === 0` (every `<img>` has a descriptive `alt` attribute).
   - `errors.length === 0` (zero `console.error` or uncaught `pageerror` exceptions).
   - Touch targets minimum `44px` on mobile; no overlapping text or clipped cards.
3. **Inspect the Rendered PNGs**:
   - Open and inspect the generated screenshots (`/tmp/ui-verify/*.png`) using your image-reading tool (`read_file` / vision) to confirm alignment, contrast, font rendering, and layout balance. If anything wraps awkwardly or clips, fix the CSS and re-capture before reporting to the user.

---

## 4. Production Hygiene & Hardware Respect
- **100% Open-Access Utility**: Never add paywalls, blur locks, or license modals. Use the clean **"☕ Buy Us a Coffee"** link (`https://buy.stripe.com/3cIfZg27PdKo2D64Ocfw40X`) and Solana tip address (`GG2eQbVh8ut1BK6j1A2tz7pSySdLpD38BgyEhGcxdXoK`) where appropriate.
- **SEO & AEO Baseline**: Include valid `<script type="application/ld+json">` (`WebApplication` + `FAQPage`), OpenGraph/Twitter meta tags, `robots.txt`, and `sitemap.xml`.
- **Keep Watch on CPU & Thermals**:
  - Check `sensors` (`Package id 0` should stay cool around `55°C–68°C`, ceiling `76°C`).
  - Never leave runaway background loops, unclosed Playwright/Chromium browsers (`await browser.close()`), or tight polling loops (`time.sleep` / `requestAnimationFrame` throttling when hidden).

---

## 5. Available Local Skills You Can Read Anytime
Whenever you need reference patterns, read these skill blueprints on disk:
- `/home/zoth/.gemini/config/skills/design-director/SKILL.md` — Visual hierarchy, typography, spacing, and self-critique rubric.
- `/home/zoth/.gemini/config/skills/avant-garde-ui/SKILL.md` — Bento grids, conic border beams, kinetic typography, and bespoke layouts.
- `/home/zoth/.gemini/config/skills/motion-choreography/SKILL.md` — Easing tokens, aperture handoffs, and 60fps animation rules.
- `/home/zoth/.gemini/config/skills/ui-verification-loop/SKILL.md` — Automated headless Chromium screenshot & DOM audit harness.
- `/home/zoth/.gemini/config/skills/uncommon-web/SKILL.md` — Ordered Bayer dithering, Unicode `U+2800` Braille canvases, and 3D wireframe shaders.
