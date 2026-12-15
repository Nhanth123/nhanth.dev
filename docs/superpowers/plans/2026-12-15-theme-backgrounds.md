# Theme Atmospheric Backgrounds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a site-wide atmospheric background that renders a sunny beach with sun beams over `var(--beige-0)` in White (`light`) mode and a twinkling starry sky with randomized flying meteorites in Black (`dark`) mode.

**Architecture:** Use a hybrid rendering approach: pure CSS + SVG for the zero-JS sunny beach scene (sun orb, drifting diagonal sun beams, and bottom shoreline waves over `--beige-0`), paired with a lightweight TypeScript `<canvas>` simulation (`src/lib/night-sky.ts`) that runs only while `data-theme="dark"` and the tab is visible. Mount a single fixed `<ThemeBackground />` component alongside `<header>` in `src/components/Header.astro` so every page shares the atmosphere while keeping `header`, `main`, and `footer` layered cleanly above it.

**Tech Stack:** Astro 7, TypeScript, Tailwind CSS v4 / scoped CSS, HTML5 Canvas 2D, Node built-in test runner (`node --test`).

**Spec:** [docs/superpowers/specs/2026-12-15-theme-backgrounds-design.md](../specs/2026-12-15-theme-backgrounds-design.md)

## Global Constraints

- Zero new npm dependencies (`package.json` stays unchanged).
- Define `--beige-0: #f5efe3;` in `:root, html[data-theme='light']` and set `--surface-bg: var(--beige-0);`.
- Keep existing `ThemeToggle.astro` behavior, `localStorage` key (`theme`), `html[data-theme]` attribute (`'light' | 'dark'`), and `BaseHead.astro` FOUC script untouched.
- Background layer must be `position: fixed; inset: 0; z-index: 0; pointer-events: none;` with `aria-hidden="true"` and zero horizontal overflow on desktop and mobile.
- Never run `requestAnimationFrame` in `light` mode, in a hidden tab, or when `prefers-reduced-motion: reduce` is active.
- Build and type-check must pass via `npm.cmd run build` (`astro check && astro build`) with 0 errors.

## Review Focus

- **Tab backgrounded / huge `dt` spike:** When a tab resumes after being hidden, `stepNightSky` must clamp `dtSeconds` (max `0.1`) so meteorites do not burst or teleport. Covered by Task 1.
- **Zero-dimension viewport resize:** Resizing to `0x0` (e.g., hidden iframe/minimized window) must produce empty stars and no `NaN`/`Infinity` coordinates. Covered by Task 1.
- **`prefers-reduced-motion: reduce`:** Dark mode must draw one static starfield frame with 0 meteorites and schedule 0 animation frames; light mode CSS animations must pause. Covered by Tasks 1 and 3.
- **Rapid Light ↔ Dark toggling & `astro:after-swap`:** Switching themes or navigating must cancel active animation frames immediately and clean up prior observers/listeners so duplicate loops never accumulate. Covered by Tasks 1 and 3.
- **Content & dropdown legibility over `--beige-0` and beach/night scenes:** `body` must drop the old `--gray-gradient`, `main` and `.site-footer` must stack above `z-index: 0`, and translucent cards/header must keep readable contrast. Covered by Tasks 2 and 3.

---

### Task 1: Night Sky Simulation & Canvas Controller

**Files:**
- Create: `src/lib/night-sky.ts`
- Test: `tests/night-sky.test.mjs`

**Interfaces:**
- Consumes: Standard DOM/Canvas2D types (`CanvasRenderingContext2D`).
- Produces (`src/lib/night-sky.ts`):
  - `export interface Star { x: number; y: number; radius: number; baseAlpha: number; twinkleSpeed: number; twinklePhase: number; tint: string; }`
  - `export interface Meteorite { x: number; y: number; vx: number; vy: number; length: number; width: number; alpha: number; life: number; maxLife: number; }`
  - `export interface NightSkyState { width: number; height: number; stars: Star[]; meteorites: Meteorite[]; nextMeteorIn: number; elapsed: number; }`
  - `export interface NightSkyControllerOptions { getTheme: () => 'light' | 'dark'; isDocumentHidden: () => boolean; prefersReducedMotion: () => boolean; getSize: () => { width: number; height: number }; getContext: () => CanvasRenderingContext2D | null; requestFrame?: (cb: (now: number) => void) => number; cancelFrame?: (id: number) => void; rng?: () => number; }`
  - `export interface NightSkyController { sync(): void; resize(width: number, height: number): void; destroy(): void; isRunning(): boolean; }`
  - `export function createNightSkyState(width: number, height: number, rng?: () => number): NightSkyState`
  - `export function spawnMeteorite(width: number, height: number, rng?: () => number): Meteorite`
  - `export function stepNightSky(state: NightSkyState, dtSeconds: number, rng?: () => number): void`
  - `export function resizeNightSky(state: NightSkyState, width: number, height: number, rng?: () => number): void`
  - `export function renderNightSky(ctx: CanvasRenderingContext2D, state: NightSkyState): void`
  - `export function createNightSkyController(options: NightSkyControllerOptions): NightSkyController`

- [ ] **Step 1: Write the failing unit tests in `tests/night-sky.test.mjs`**

```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNightSkyState,
  spawnMeteorite,
  stepNightSky,
  resizeNightSky,
  renderNightSky,
  createNightSkyController,
} from '../src/lib/night-sky.ts';

function seededRng(seed = 12345) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function createMockContext() {
  const calls = [];
  return {
    calls,
    clearRect: (...a) => calls.push(['clearRect', ...a]),
    beginPath: () => calls.push(['beginPath']),
    arc: (...a) => calls.push(['arc', ...a]),
    fill: () => calls.push(['fill']),
    moveTo: (...a) => calls.push(['moveTo', ...a]),
    lineTo: (...a) => calls.push(['lineTo', ...a]),
    stroke: () => calls.push(['stroke']),
    save: () => calls.push(['save']),
    restore: () => calls.push(['restore']),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    set fillStyle(_) {},
    set strokeStyle(_) {},
    set lineWidth(_) {},
    set lineCap(_) {},
    set globalAlpha(_) {},
  };
}

test('createNightSkyState creates bounded stars and handles 0x0 viewport safely', () => {
  const empty = createNightSkyState(0, 0, seededRng());
  assert.equal(empty.stars.length, 0);
  assert.equal(empty.meteorites.length, 0);

  const state = createNightSkyState(1280, 720, seededRng());
  assert.ok(state.stars.length >= 60 && state.stars.length <= 220);
  for (const star of state.stars) {
    assert.ok(Number.isFinite(star.x) && star.x >= 0 && star.x <= 1280);
    assert.ok(Number.isFinite(star.y) && star.y >= 0 && star.y <= 720);
    assert.ok(star.radius > 0 && star.baseAlpha > 0 && star.baseAlpha <= 1);
  }
});

test('spawnMeteorite produces a downward diagonal trajectory with positive speed and lifetime', () => {
  const m = spawnMeteorite(1280, 720, seededRng(99));
  assert.ok(m.vy > 0, 'meteorite should fall downward');
  assert.ok(Math.abs(m.vx) > 0, 'meteorite should travel diagonally');
  assert.ok(m.length > 40 && m.maxLife > 0.3);
});

test('stepNightSky clamps large dt spikes, spawns meteorites, and expires finished ones', () => {
  const rng = seededRng(7);
  const state = createNightSkyState(1280, 720, rng);
  state.nextMeteorIn = 0.05;

  // Simulate huge 30s tab-resume spike: must clamp to <= 0.1s and spawn at most 1 meteorite
  stepNightSky(state, 30, rng);
  assert.ok(state.elapsed <= 0.1 + 1e-6);
  assert.equal(state.meteorites.length, 1);

  const m = state.meteorites[0];
  const startX = m.x;
  const startY = m.y;
  stepNightSky(state, 0.05, rng);
  assert.notEqual(m.x, startX);
  assert.notEqual(m.y, startY);

  // Advance until initial meteorite expires
  state.nextMeteorIn = 999;
  for (let i = 0; i < 40; i++) stepNightSky(state, 0.1, rng);
  assert.equal(state.meteorites.length, 0);
});

test('resizeNightSky rebuilds stars for new bounds and clears on zero size', () => {
  const rng = seededRng(3);
  const state = createNightSkyState(800, 600, rng);
  resizeNightSky(state, 400, 300, rng);
  assert.equal(state.width, 400);
  assert.equal(state.height, 300);
  assert.ok(state.stars.every((s) => s.x <= 400 && s.y <= 300));

  resizeNightSky(state, 0, 300, rng);
  assert.equal(state.stars.length, 0);
  assert.equal(state.meteorites.length, 0);
});

test('controller starts RAF only in dark + visible + motion-allowed mode and cancels immediately otherwise', () => {
  let theme = 'light';
  let hidden = false;
  let reduced = false;
  let nextId = 1;
  const scheduled = new Map();
  const cancelled = [];
  const ctx = createMockContext();

  const ctrl = createNightSkyController({
    getTheme: () => theme,
    isDocumentHidden: () => hidden,
    prefersReducedMotion: () => reduced,
    getSize: () => ({ width: 1000, height: 600 }),
    getContext: () => ctx,
    requestFrame: (cb) => {
      const id = nextId++;
      scheduled.set(id, cb);
      return id;
    },
    cancelFrame: (id) => {
      cancelled.push(id);
      scheduled.delete(id);
    },
    rng: seededRng(42),
  });

  // Light mode: never starts RAF
  ctrl.sync();
  assert.equal(ctrl.isRunning(), false);
  assert.equal(scheduled.size, 0);

  // Dark + reduced motion: draws one static frame, 0 RAFs
  theme = 'dark';
  reduced = true;
  ctrl.sync();
  assert.equal(ctrl.isRunning(), false);
  assert.equal(scheduled.size, 0);
  assert.ok(ctx.calls.some(([name]) => name === 'arc'));

  // Dark + motion allowed: starts exactly one RAF loop
  reduced = false;
  ctrl.sync();
  ctrl.sync(); // idempotent: must not schedule duplicate loop
  assert.equal(ctrl.isRunning(), true);
  assert.equal(scheduled.size, 1);

  // Tab hidden: cancels RAF immediately
  hidden = true;
  ctrl.sync();
  assert.equal(ctrl.isRunning(), false);
  assert.equal(scheduled.size, 0);
  assert.equal(cancelled.length, 1);

  // Resume, then switch back to light: cancels RAF immediately
  hidden = false;
  ctrl.sync();
  assert.equal(ctrl.isRunning(), true);
  theme = 'light';
  ctrl.sync();
  assert.equal(ctrl.isRunning(), false);
  assert.equal(scheduled.size, 0);

  ctrl.destroy();
});

test('renderNightSky clears canvas and draws stars and active meteorite trails', () => {
  const rng = seededRng(11);
  const state = createNightSkyState(800, 600, rng);
  state.meteorites.push(spawnMeteorite(800, 600, rng));
  const ctx = createMockContext();
  renderNightSky(ctx, state);
  assert.ok(ctx.calls.some(([name]) => name === 'clearRect'));
  assert.ok(ctx.calls.some(([name]) => name === 'arc'));
  assert.ok(ctx.calls.some(([name]) => name === 'stroke'));
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/night-sky.test.mjs`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `../src/lib/night-sky.ts`.

- [ ] **Step 3: Implement `src/lib/night-sky.ts`**

Implement the exported types and functions listed in **Interfaces**:
- Star density scaled by viewport area: `clamp(Math.round((width * height) / 9000), 65, 200)` when `width > 0 && height > 0`, else `0`. Give stars subtle color tints (`'#ffffff'`, `'#dbeafe'`, `'#fef3c7'`, `'#e0e7ff'`), radii `0.5–1.9px`, base alpha `0.3–0.95`, and randomized twinkle phase/speed.
- `spawnMeteorite`: starts along the upper/right sky (`x` across `15%–105%` of width, `y` across `0%–45%` of height), travels down-left (or occasionally down-right) at `25°–42°` below horizontal with speed `520–920 px/s`, trail length `90–210 px`, width `1.2–2.2 px`, and lifetime `0.55–1.15 s`.
- `stepNightSky`: clamp `dtSeconds` to `[0, 0.1]`; increment `state.elapsed`; update active meteorites (`x += vx * dt`, `y += vy * dt`, `life += dt`, smooth ease-in/fade-out `alpha`) and filter out expired or off-screen meteorites; decrement `nextMeteorIn` and spawn a meteorite (cap at 3 simultaneous) with next delay randomized between `1.8s` and `4.8s`.
- `renderNightSky`: `clearRect(0, 0, width, height)`; draw each star with sinusoidal twinkling alpha (`baseAlpha * (0.55 + 0.45 * Math.sin(elapsed * twinkleSpeed + twinklePhase))`); draw each meteorite as a fading `createLinearGradient` streak from head `(x, y)` back along `-velocity` by `length`, plus a small glowing head dot.
- `createNightSkyController`: lazily initializes `NightSkyState` from `getSize()`; on `sync()`:
  - If `getTheme() !== 'dark'` or `isDocumentHidden()`, stop any active RAF loop.
  - Else if `prefersReducedMotion()`, stop any active RAF loop, clear `state.meteorites`, and call `renderNightSky` once so dark mode shows a calm static starry sky.
  - Else start a single RAF loop (if not already running) that tracks `lastTime`, steps `state`, and renders each frame.
  - `resize(width, height)` updates `state` and re-renders a static frame when in dark+reduced-motion mode. `destroy()` stops RAF and prevents further ticks.

- [ ] **Step 4: Run tests and type-check**

Run: `node --test tests/night-sky.test.mjs`
Expected: PASS (all 6 tests pass).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/night-sky.ts tests/night-sky.test.mjs
git commit -m "feat: add night sky starfield and meteorite simulation engine"
```

---

### Task 2: Light `--beige-0` Tokens, Body Background & Content Layering

**Files:**
- Modify: `src/styles/global.css:7-85`
- Modify: `src/components/Footer.astro:79-86`
- Test: `tests/theme-styles.test.mjs`

**Interfaces:**
- Consumes: Existing `html[data-theme='light']` and `html[data-theme='dark']` selectors set by `src/components/BaseHead.astro` and `src/components/ThemeToggle.astro`.
- Produces:
  - CSS custom properties `--beige-0: #f5efe3` and `--surface-bg: var(--beige-0)` in `:root, html[data-theme='light']`.
  - Clean solid `background-color: var(--surface-bg)` on `body` (no top gray `linear-gradient`).
  - `position: relative; z-index: 1;` on `main` and `.site-footer` so all page content sits above the fixed `z-index: 0` background layer.

- [ ] **Step 1: Write the failing style contract test in `tests/theme-styles.test.mjs`**

```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const globalCss = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
const footerAstro = readFileSync(new URL('../src/components/Footer.astro', import.meta.url), 'utf8');

test('light theme defines --beige-0 and sets --surface-bg to var(--beige-0)', () => {
  assert.match(globalCss, /--beige-0:\s*#f5efe3\s*;/i);
  assert.match(globalCss, /--surface-bg:\s*var\(--beige-0\)\s*;/);
});

test('body does not paint the old --gray-gradient over the themed background', () => {
  const bodyBlock = globalCss.match(/body\s*\{[^}]*\}/)?.[0] ?? '';
  assert.ok(bodyBlock.length > 0, 'body rule should exist');
  assert.doesNotMatch(bodyBlock, /--gray-gradient/);
  assert.match(bodyBlock, /background-color:\s*var\(--surface-bg\)/);
});

test('main and site-footer establish stacking above the z-index 0 background', () => {
  const mainBlock = globalCss.match(/\nmain\s*\{[^}]*\}/)?.[0] ?? '';
  assert.match(mainBlock, /position:\s*relative\s*;/);
  assert.match(mainBlock, /z-index:\s*1\s*;/);

  const footerBlock = footerAstro.match(/\.site-footer\s*\{[^}]*\}/)?.[0] ?? '';
  assert.match(footerBlock, /position:\s*relative\s*;/);
  assert.match(footerBlock, /z-index:\s*1\s*;/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/theme-styles.test.mjs`
Expected: FAIL on all 3 tests (`--beige-0` missing, `--gray-gradient` present, `z-index: 1` missing).

- [ ] **Step 3: Update `src/styles/global.css` and `src/components/Footer.astro`**

In `src/styles/global.css`:
- In `:root, html[data-theme='light']`:
  - Add `--beige-0: #f5efe3;`
  - Set `--surface-bg: var(--beige-0);`
  - Set `--surface-card: rgba(255, 252, 245, 0.78);`
  - Set `--surface-border: rgba(196, 178, 148, 0.45);`
  - Set `--header-bg: rgba(245, 239, 227, 0.82);`
- In `html[data-theme='dark']`:
  - Set `--surface-bg: #040712;`
  - Set `--surface-card: rgba(14, 18, 30, 0.76);`
  - Set `--surface-border: rgba(148, 163, 184, 0.18);`
  - Set `--header-bg: rgba(7, 11, 22, 0.78);`
- In `body`: remove `background: linear-gradient(var(--gray-gradient)) no-repeat;` and `background-size: 100% 600px;`, keeping `background-color: var(--surface-bg);`.
- In `main`: add `position: relative; z-index: 1;`.

In `src/components/Footer.astro`:
- In `.site-footer`: add `position: relative; z-index: 1;`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/theme-styles.test.mjs`
Expected: PASS (all 3 tests pass).

- [ ] **Step 5: Commit**

```powershell
git add src/styles/global.css src/components/Footer.astro tests/theme-styles.test.mjs
git commit -m "style: use --beige-0 for light surface and layer content above background"
```

---

### Task 3: `ThemeBackground.astro` Component & Site-Wide Integration

**Files:**
- Create: `src/components/ThemeBackground.astro`
- Modify: `src/components/Header.astro:1-85`
- Modify: `src/pages/index.astro:203-360`
- Test: `tests/theme-background.test.mjs`

**Interfaces:**
- Consumes: `createNightSkyController` from `../lib/night-sky`, CSS tokens (`--beige-0`, `--surface-bg`) from `src/styles/global.css`, `html[data-theme]` toggled by `src/components/ThemeToggle.astro`.
- Produces:
  - `src/components/ThemeBackground.astro` rendering `#theme-bg` (`aria-hidden="true"`), `.bg-beach` (`.beach-sun`, `.beach-sunbeams`, `.beach-waves` SVG), and `.bg-night` (`#night-sky-canvas`).
  - Site-wide inclusion via `src/components/Header.astro` (rendered as a top-level sibling before `<header>`).

- [ ] **Step 1: Write the failing integration test in `tests/theme-background.test.mjs`**

```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const pages = [
  '../dist/index.html',
  '../dist/blog/index.html',
  '../dist/about/index.html',
  '../dist/404.html',
];

test('ThemeBackground component defines reduced-motion guard and fixed non-interactive container', () => {
  const compUrl = new URL('../src/components/ThemeBackground.astro', import.meta.url);
  assert.ok(existsSync(compUrl), 'ThemeBackground.astro must exist');
  const src = readFileSync(compUrl, 'utf8');
  assert.match(src, /pointer-events:\s*none/);
  assert.match(src, /prefers-reduced-motion:\s*reduce/);
  assert.match(src, /astro:after-swap/);
  assert.match(src, /MutationObserver/);
});

test('built pages all render #theme-bg with beach sun beams, waves, and night sky canvas', () => {
  for (const rel of pages) {
    const html = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.match(html, /id="theme-bg"[^>]*aria-hidden="true"/, `${rel} missing #theme-bg`);
    assert.match(html, /class="[^"]*beach-sun[^"]*"/, `${rel} missing beach sun`);
    assert.match(html, /class="[^"]*beach-sunbeams[^"]*"/, `${rel} missing sun beams`);
    assert.match(html, /class="[^"]*beach-waves[^"]*"/, `${rel} missing beach waves`);
    assert.match(html, /id="night-sky-canvas"/, `${rel} missing night sky canvas`);
  }
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/theme-background.test.mjs`
Expected: FAIL (`ThemeBackground.astro must exist` and `dist/*.html` missing `#theme-bg`).

- [ ] **Step 3: Create `src/components/ThemeBackground.astro`**

Build the component with:
- Root `<div id="theme-bg" class="theme-bg" aria-hidden="true">` styled `position: fixed; inset: 0; z-index: 0; pointer-events: none; overflow: hidden;`.
- `.bg-beach` layer (`position: absolute; inset: 0; transition: opacity 0.45s ease;`):
  - Visible in light mode (`opacity: 1`), hidden in `:global(html[data-theme='dark'])` (`opacity: 0`).
  - Subtle sunlit coastal warmth gradient over `--beige-0` (soft sky glow near top-right transitioning smoothly into warm sand).
  - `.beach-sun`: warm glowing radial sun orb anchored upper-right (`top: -70px; right: -40px;`) with a gentle pulsing halo.
  - `.beach-sunbeams`: 4–5 soft angled golden-white `.sunbeam` rays radiating diagonally down-left from the sun with gentle staggered shimmer/sway keyframes (`opacity` and tiny angle/scale drift) kept subtle so text remains effortless to read.
  - `.beach-waves`: bottom-pinned (`bottom: 0; left: 0; width: 100%;`) layered SVG shoreline waves in translucent seafoam/coastal aqua & warm wet-sand tints with slow horizontal drift animations (`translateX`), scaled down cleanly on small viewports.
  - `@media (prefers-reduced-motion: reduce)`: `animation: none` on `.beach-sun`, `.sunbeam`, and `.wave-layer`.
- `.bg-night` layer (`position: absolute; inset: 0; opacity: 0; transition: opacity 0.45s ease;`):
  - Visible (`opacity: 1`) when `:global(html[data-theme='dark'])`.
  - Deep midnight gradient background (`radial-gradient` + `linear-gradient` from `#081126` / `#050a18` to `#020308`).
  - `<canvas id="night-sky-canvas" class="night-canvas"></canvas>` filling `100% x 100%`.
- `<script>` using `createNightSkyController` from `../lib/night-sky`:
  - Module-level `cleanup` reference so re-running `initThemeBackground()` on `astro:after-swap` cleanly aborts prior listeners, disconnects the previous `MutationObserver`, and calls `controller.destroy()`.
  - Sizes the canvas using `Math.min(window.devicePixelRatio || 1, 2)` and `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` on init and `resize` (passing CSS pixel `width` and `height` to `controller.resize`).
  - Calls `controller.sync()` on init, `MutationObserver` (`attributes: true, attributeFilter: ['data-theme']` on `document.documentElement`), `document` `visibilitychange`, and `window.matchMedia('(prefers-reduced-motion: reduce)')` `change`.

- [ ] **Step 4: Mount `<ThemeBackground />` in `src/components/Header.astro` and add card backdrop blur in `src/pages/index.astro`**

In `src/components/Header.astro`:
- Import `ThemeBackground from "./ThemeBackground.astro";` and render `<ThemeBackground />` immediately before `<header>` (as a top-level sibling so it stays outside `<header>`'s `z-index: 20` stacking context).
- Add `backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);` on `header`.

In `src/pages/index.astro`:
- Add `backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);` to `.btn-secondary`, `.stack-pill`, `.post-card`, and `.project-card`.

- [ ] **Step 5: Build the site and run the full test suite**

Run: `npm.cmd run build`
Expected: `astro check` finishes with `0 errors` and `astro build` builds all 11 static pages into `dist/`.

Run: `node --test tests/night-sky.test.mjs tests/theme-styles.test.mjs tests/theme-background.test.mjs`
Expected: PASS (all tests pass).

- [ ] **Step 6: Commit**

```powershell
git add src/components/ThemeBackground.astro src/components/Header.astro src/pages/index.astro tests/theme-background.test.mjs
git commit -m "feat: add beach sunbeam and starry meteorite theme backgrounds"
```
