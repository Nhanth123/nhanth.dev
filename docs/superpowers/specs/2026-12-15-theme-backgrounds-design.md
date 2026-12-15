# Theme Atmospheric Backgrounds — Short Design

## Intent & Why
Make switching between **White** (light) and **Black** (dark) via [ThemeToggle.astro](../../../src/components/ThemeToggle.astro) feel like stepping into two contrasting environments:
- **White (`data-theme="light"`):** A sunny beach atmosphere with sun beams over a warm `--beige-0` sand background.
- **Black (`data-theme="dark"`):** A starry night sky with flying meteorites.

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Define `--beige-0` (`#f5efe3`) in [global.css](../../../src/styles/global.css) and use `var(--beige-0)` as the light theme's `--surface-bg`.
  - Render an evocative sunny beach + sun-beam background in White mode and a twinkling starry sky + flying meteorites in Black mode across all pages.
  - Keep page content, blog prose, cards, header, and weather dropdown crisp and easy to read in both themes.
  - Pause/disable animations cleanly when `prefers-reduced-motion: reduce` is enabled or the browser tab is hidden.
- **Non-Goals:**
  - Interactive click/cursor physics on the background or audio effects.
  - Changing the existing theme toggle button behavior, storage key (`theme`), or FOUC-prevention script in [BaseHead.astro](../../../src/components/BaseHead.astro).
- **Anti-Goals:**
  - Distracting, overly busy animation behind blog text that hurts legibility.
  - Running a continuous `requestAnimationFrame` loop while in White (light) mode or in a backgrounded tab.

## Constraints
- Astro 7 static site (`nhanth.dev`) with Tailwind CSS v4 and scoped Astro styles; zero new npm dependencies.
- Theme state lives on `document.documentElement.dataset.theme` (`'light' | 'dark'`) and supports `astro:after-swap` re-initialization.
- Must work cleanly on desktop and mobile viewports without horizontal overflow or capturing pointer events.

## Approaches Considered
1. **Pure CSS + SVG scenes:** Zero JS animation loop and lightweight, but meteorites repeat a handful of fixed CSS keyframe tracks.
2. **Hybrid: CSS/SVG Beach + Lightweight Canvas Night Sky *(Selected)*:** Keeps the White beach scene zero-JS, crisp, and smooth via CSS/SVG, while using a lightweight `<canvas>` exclusively in Black mode for a rich starfield and organically randomized meteorites (varied angles, speeds, and glowing trails).
3. **Full `<canvas>` for both themes:** Most dynamic water/ray simulation, but runs a continuous animation loop in both themes with higher CPU/battery cost.

**Why Approach 2:** Delivers natural, non-repetitive meteorites in night mode while keeping light mode zero-overhead and crisp at every screen density.

## Design Decisions
- **Color tokens ([global.css](../../../src/styles/global.css)):**
  - Add `--beige-0: #f5efe3;` in `:root, html[data-theme='light']` and set `--surface-bg: var(--beige-0);`.
  - Replace the top gray `linear-gradient` on `body` with solid `var(--surface-bg)` so the beige sand and animated scenes show cleanly.
  - Tune light/dark `--surface-card`, `--surface-border`, and `--header-bg` to warm sand-tinted / midnight-tinted translucent surfaces (with subtle backdrop blur on cards/header) so the scene peeks around content without sacrificing text contrast.
- **Shared component (`src/components/ThemeBackground.astro`):**
  - Rendered as a fixed, full-viewport, `pointer-events: none`, `aria-hidden="true"` layer (`z-index: 0`), mounted site-wide alongside `<header>` in [Header.astro](../../../src/components/Header.astro) (with `main` and `.site-footer` layered at `position: relative; z-index: 1`, and `header` staying at `z-index: 20`).
  - **Beach scene (visible in `light`):** Warm glowing sun in the upper-right, softly rotating/shimmering diagonal sun beams, subtle sky-to-sand radial warmth, and layered SVG shoreline waves gently rolling along the bottom edge over `--beige-0`.
  - **Night scene (visible in `dark`):** Deep midnight sky gradient backdrop + full-viewport `<canvas>` drawing multi-depth twinkling stars and randomized diagonal meteorites with glowing heads and fading trails.
  - **Lifecycle & performance:** Observe `html[data-theme]` via `MutationObserver` (plus `visibilitychange`, `resize`, and `prefers-reduced-motion`). Start `requestAnimationFrame` only when `data-theme="dark"`, tab is visible, and reduced motion is off; draw a single static starfield frame when reduced motion is preferred; cancel the loop immediately when switching to `light` or hiding the tab.
  - Cross-fade smoothly (`opacity` transition) between the two scenes when clicking **Black** / **White**.

## Left to the Builder
- Exact SVG wave paths, sunbeam opacity/timing curves, star count/size distribution, and meteorite spawn frequency tuned for visual balance and readability across desktop and mobile.
