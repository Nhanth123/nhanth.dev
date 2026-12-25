# Blog Comments (Utterances Mirror) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mirror `taniarascia.com`'s Utterances blog comment section on `nhanth.dev`, backed by GitHub Issues in `Nhanth123/nhanth.dev` with live White/Black theme synchronization.

**Architecture:** Extract Utterances script injection and theme-sync lifecycle into a small, DOM-injectable TypeScript module (`src/lib/utterances.ts`) matching the repo's `src/lib/night-sky.ts` pattern. Render the comment section from a native Astro component (`src/components/Comments.astro`) wired into `src/layouts/BlogPost.astro` outside `.prose`, with an optional `comments_off` flag in `src/content.config.ts` and Tania-inspired `--utterances-filter` tokens in `src/styles/global.css`.

**Tech Stack:** Astro 7, TypeScript, scoped CSS / CSS custom properties, Utterances (`https://utteranc.es/client.js`), Node built-in test runner (`node --test`).

**Spec:** [docs/superpowers/specs/2026-12-25-blog-comments-design.md](../specs/2026-12-25-blog-comments-design.md)

## Global Constraints

- Zero new npm dependencies (`package.json` stays unchanged); do not register `@astrojs/react`.
- Comments use Utterances (`https://utteranc.es/client.js`) pointed at `repo="Nhanth123/nhanth.dev"`, `issue-term="pathname"`, `label="comment"`, `crossorigin="anonymous"`, `async`.
- Theme state continues to live on `document.documentElement.dataset.theme` (`'light' | 'dark'`) without changing `ThemeToggle.astro` or `BaseHead.astro`.
- Comments appear only on blog post pages (`BlogPost.astro`) when `comments_off` is not `true` — never on `/`, `/about`, `/blog`, or `/404`.
- Build, type-check, and all tests must pass via `npm run build` (`astro check && astro build`) and `node --test tests/*.test.mjs`.

## Review Focus

- **Theme toggled before `iframe.utterances-frame` finishes loading:** Syncing while no iframe exists must not throw, and once `iframe.utterances-frame` mounts and fires `load`, the controller must post the latest `set-theme` message so the iframe never stays stuck in the old theme. Covered by Task 1.
- **Duplicate mount on `astro:after-swap` or repeated initialization:** Re-running initialization on an already-populated container must not append a second Utterances `<script>`, and `destroy()` must disconnect observers/listeners cleanly. Covered by Tasks 1 and 2.
- **Missing, empty, or unexpected `data-theme` value:** `resolveUtterancesTheme` must return `'github-dark'` only for `'dark'` and fall back deterministically to `'github-light'` for any other input. Covered by Task 1.
- **`.prose :global(iframe)` style bleed onto `iframe.utterances-frame`:** `<Comments />` must render outside `<div class="prose">` in a matching `720px` column so `.prose :global(iframe)` card shadows/margins never apply to Utterances. Covered by Task 2.
- **`comments_off: true` opt-out and non-blog page isolation:** Setting `comments_off: true` must hide both the top `#comments` jump link and `<section id="comments">` (no broken anchor), and non-blog pages must not include Utterances markup. Covered by Task 2.

---

### Task 1: Utterances Client Module & Theme-Sync Controller

**Files:**
- Create: `src/lib/utterances.ts`
- Test: `tests/utterances.test.mjs`

**Interfaces:**
- Consumes: Standard DOM APIs (`HTMLElement`, `HTMLScriptElement`, `HTMLIFrameElement`, `MutationObserver`) injected or passed via options for testability.
- Produces (`src/lib/utterances.ts`):
  - `export const UTTERANCES_ORIGIN = 'https://utteranc.es'`
  - `export const UTTERANCES_SCRIPT_SRC = 'https://utteranc.es/client.js'`
  - `export const DEFAULT_UTTERANCES_REPO = 'Nhanth123/nhanth.dev'`
  - `export const DEFAULT_UTTERANCES_ISSUE_TERM = 'pathname'`
  - `export const DEFAULT_UTTERANCES_LABEL = 'comment'`
  - `export type UtterancesTheme = 'github-light' | 'github-dark'`
  - `export interface UtterancesConfig { repo: string; issueTerm: string; label?: string; }`
  - `export interface UtterancesScriptAttributes { src: string; repo: string; 'issue-term': string; theme: UtterancesTheme; crossorigin: 'anonymous'; label?: string; }`
  - `export interface UtterancesControllerOptions<TScript extends ScriptElementLike = ScriptElementLike> { container: ElementLike<TScript>; config: UtterancesConfig; getTheme: () => string | null | undefined; createScriptElement: () => TScript; observeTheme: (onChange: () => void) => () => void; observeIframeMount?: (container: ElementLike<TScript>, onIframeFound: (iframe: IframeElementLike) => void) => () => void; }`
  - `export interface UtterancesController { syncTheme(): void; destroy(): void; }`
  - `export function resolveUtterancesTheme(siteTheme: string | null | undefined): UtterancesTheme`
  - `export function buildUtterancesScriptAttributes(config: UtterancesConfig, siteTheme: string | null | undefined): UtterancesScriptAttributes`
  - `export function mountUtterances<TScript extends ScriptElementLike>(container: ElementLike<TScript>, config: UtterancesConfig, siteTheme: string | null | undefined, createScriptElement: () => TScript): boolean`
  - `export function syncUtterancesTheme(container: Pick<ElementLike, 'querySelector'>, siteTheme: string | null | undefined): boolean`
  - `export function createUtterancesController<TScript extends ScriptElementLike>(options: UtterancesControllerOptions<TScript>): UtterancesController`

- [ ] **Step 1: Write the failing unit tests in `tests/utterances.test.mjs`**

```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UTTERANCES_ORIGIN,
  UTTERANCES_SCRIPT_SRC,
  DEFAULT_UTTERANCES_REPO,
  DEFAULT_UTTERANCES_ISSUE_TERM,
  DEFAULT_UTTERANCES_LABEL,
  resolveUtterancesTheme,
  buildUtterancesScriptAttributes,
  mountUtterances,
  syncUtterancesTheme,
  createUtterancesController,
} from '../src/lib/utterances.ts';

function createFakeScript() {
  const attrs = new Map();
  return {
    tagName: 'SCRIPT',
    async: false,
    src: '',
    attrs,
    setAttribute(key, value) {
      attrs.set(key, String(value));
    },
    getAttribute(key) {
      return attrs.get(key) ?? null;
    },
  };
}

function createFakeIframe() {
  const messages = [];
  const loadListeners = new Set();
  return {
    messages,
    contentWindow: {
      postMessage(payload, targetOrigin) {
        messages.push({ payload, targetOrigin });
      },
    },
    addEventListener(event, cb) {
      if (event === 'load') loadListeners.add(cb);
    },
    removeEventListener(event, cb) {
      if (event === 'load') loadListeners.delete(cb);
    },
    triggerLoad() {
      for (const cb of [...loadListeners]) cb();
    },
  };
}

function createFakeContainer() {
  const children = [];
  let iframe = null;
  return {
    children,
    get firstChild() {
      return children[0] ?? null;
    },
    appendChild(node) {
      children.push(node);
      return node;
    },
    querySelector(selector) {
      return selector === 'iframe.utterances-frame' ? iframe : null;
    },
    setIframe(nextIframe) {
      iframe = nextIframe;
    },
  };
}

test('resolveUtterancesTheme maps dark to github-dark and all other values to github-light', () => {
  assert.equal(resolveUtterancesTheme('dark'), 'github-dark');
  assert.equal(resolveUtterancesTheme('light'), 'github-light');
  assert.equal(resolveUtterancesTheme(undefined), 'github-light');
  assert.equal(resolveUtterancesTheme(null), 'github-light');
  assert.equal(resolveUtterancesTheme(''), 'github-light');
  assert.equal(resolveUtterancesTheme('sepia'), 'github-light');
});

test('buildUtterancesScriptAttributes builds pinned Utterances attributes and omits empty label', () => {
  const withLabel = buildUtterancesScriptAttributes(
    {
      repo: DEFAULT_UTTERANCES_REPO,
      issueTerm: DEFAULT_UTTERANCES_ISSUE_TERM,
      label: DEFAULT_UTTERANCES_LABEL,
    },
    'dark'
  );
  assert.deepEqual(withLabel, {
    src: UTTERANCES_SCRIPT_SRC,
    repo: 'Nhanth123/nhanth.dev',
    'issue-term': 'pathname',
    theme: 'github-dark',
    crossorigin: 'anonymous',
    label: 'comment',
  });

  const withoutLabel = buildUtterancesScriptAttributes(
    { repo: DEFAULT_UTTERANCES_REPO, issueTerm: DEFAULT_UTTERANCES_ISSUE_TERM, label: '  ' },
    'light'
  );
  assert.equal('label' in withoutLabel, false);
  assert.equal(withoutLabel.theme, 'github-light');
});

test('mountUtterances injects async client script once and skips duplicate mounts', () => {
  const container = createFakeContainer();
  const config = {
    repo: DEFAULT_UTTERANCES_REPO,
    issueTerm: DEFAULT_UTTERANCES_ISSUE_TERM,
    label: DEFAULT_UTTERANCES_LABEL,
  };

  const first = mountUtterances(container, config, 'light', createFakeScript);
  assert.equal(first, true);
  assert.equal(container.children.length, 1);

  const script = container.children[0];
  assert.equal(script.async, true);
  assert.equal(script.src, UTTERANCES_SCRIPT_SRC);
  assert.equal(script.getAttribute('repo'), 'Nhanth123/nhanth.dev');
  assert.equal(script.getAttribute('issue-term'), 'pathname');
  assert.equal(script.getAttribute('label'), 'comment');
  assert.equal(script.getAttribute('theme'), 'github-light');
  assert.equal(script.getAttribute('crossorigin'), 'anonymous');

  const second = mountUtterances(container, config, 'dark', createFakeScript);
  assert.equal(second, false);
  assert.equal(container.children.length, 1);
});

test('syncUtterancesTheme no-ops safely before iframe exists and posts set-theme when ready', () => {
  const container = createFakeContainer();
  assert.equal(syncUtterancesTheme(container, 'dark'), false);

  const iframe = createFakeIframe();
  container.setIframe(iframe);

  assert.equal(syncUtterancesTheme(container, 'dark'), true);
  assert.deepEqual(iframe.messages, [
    { payload: { type: 'set-theme', theme: 'github-dark' }, targetOrigin: UTTERANCES_ORIGIN },
  ]);
});

test('createUtterancesController syncs on theme change, re-syncs on late iframe load, and cleans up on destroy', () => {
  const container = createFakeContainer();
  let theme = 'light';
  let notifyThemeChange = null;
  let themeDisconnected = false;
  let notifyIframeMounted = null;
  let iframeObserverDisconnected = false;

  const controller = createUtterancesController({
    container,
    config: {
      repo: DEFAULT_UTTERANCES_REPO,
      issueTerm: DEFAULT_UTTERANCES_ISSUE_TERM,
      label: DEFAULT_UTTERANCES_LABEL,
    },
    getTheme: () => theme,
    createScriptElement: createFakeScript,
    observeTheme: (cb) => {
      notifyThemeChange = cb;
      return () => {
        themeDisconnected = true;
      };
    },
    observeIframeMount: (_container, cb) => {
      notifyIframeMounted = cb;
      return () => {
        iframeObserverDisconnected = true;
      };
    },
  });

  // Toggle theme before iframe has mounted/loaded
  theme = 'dark';
  notifyThemeChange();

  // Iframe mounts and finishes loading -> should immediately receive latest theme ('github-dark')
  const iframe = createFakeIframe();
  container.setIframe(iframe);
  notifyIframeMounted(iframe);
  iframe.triggerLoad();

  assert.deepEqual(iframe.messages, [
    { payload: { type: 'set-theme', theme: 'github-dark' }, targetOrigin: UTTERANCES_ORIGIN },
  ]);

  // Subsequent toggle updates iframe directly
  theme = 'light';
  notifyThemeChange();
  assert.equal(iframe.messages.length, 2);
  assert.deepEqual(iframe.messages[1], {
    payload: { type: 'set-theme', theme: 'github-light' },
    targetOrigin: UTTERANCES_ORIGIN,
  });

  // Destroy disconnects both observers and removes iframe load listener
  controller.destroy();
  assert.equal(themeDisconnected, true);
  assert.equal(iframeObserverDisconnected, true);

  iframe.triggerLoad();
  assert.equal(iframe.messages.length, 2);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/utterances.test.mjs`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `../src/lib/utterances.ts`.

- [ ] **Step 3: Implement `src/lib/utterances.ts`**

Create `src/lib/utterances.ts` exporting the constants, minimal structural DOM interfaces (`ScriptElementLike`, `IframeElementLike`, `ElementLike`), and functions listed in the Interfaces block:
- `resolveUtterancesTheme`: returns `'github-dark'` iff `siteTheme === 'dark'`, otherwise `'github-light'`.
- `buildUtterancesScriptAttributes`: returns `{ src: UTTERANCES_SCRIPT_SRC, repo: config.repo, 'issue-term': config.issueTerm, theme, crossorigin: 'anonymous' }`, adding `label` only when `config.label?.trim()` is non-empty.
- `mountUtterances`: returns `false` immediately if `container.firstChild` is non-null; otherwise creates a script element via `createScriptElement()`, sets `script.async = true`, `script.src = attrs.src`, sets each remaining attribute via `setAttribute`, appends to `container`, and returns `true`.
- `syncUtterancesTheme`: queries `container.querySelector('iframe.utterances-frame')`, narrows that it has a non-null `contentWindow.postMessage`, returns `false` if absent, otherwise posts `{ type: 'set-theme', theme: resolveUtterancesTheme(siteTheme) }` to `UTTERANCES_ORIGIN` and returns `true`.
- `createUtterancesController`: mounts Utterances once, registers `observeTheme(() => syncTheme())`, and if `observeIframeMount` is supplied, listens for the mounted iframe, attaches a `load` listener that calls `syncTheme()` once loaded (and cleans up the observer/listener on `destroy()`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/utterances.test.mjs`
Expected: PASS (all 5 tests green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/utterances.ts tests/utterances.test.mjs
git commit -m "feat: add utterances mount and theme-sync controller"
```

---

### Task 2: Comments Component, Theme Filter Tokens, and BlogPost Integration

**Files:**
- Modify: `src/styles/global.css:7-42`
- Modify: `src/content.config.ts:5-17`
- Create: `src/components/Comments.astro`
- Modify: `src/layouts/BlogPost.astro:1-169`
- Test: `tests/comments.test.mjs`

**Interfaces:**
- Consumes (`src/lib/utterances.ts`):
  - `DEFAULT_UTTERANCES_REPO`, `DEFAULT_UTTERANCES_ISSUE_TERM`, `DEFAULT_UTTERANCES_LABEL`, `createUtterancesController`
- Produces:
  - `src/styles/global.css`: `--utterances-filter` custom property in `:root, html[data-theme='light']` (`sepia(0.15) brightness(0.99)`) and `html[data-theme='dark']` (`brightness(1.15) saturate(0.85)`).
  - `src/content.config.ts`: optional `comments_off: z.boolean().optional()` field on the `blog` collection schema.
  - `src/components/Comments.astro`: props `{ repo?: string; issueTerm?: string; label?: string }` rendering `<section id="comments" class="comments" aria-labelledby="comments-heading">`, `<h2 id="comments-heading" class="comments-heading">Comments</h2>`, and `<div id="append-comments-here" class="comments-thread" data-repo={repo} data-issue-term={issueTerm} data-label={label}></div>`.
  - `src/layouts/BlogPost.astro`: accepts `comments_off` from `CollectionEntry<'blog'>['data']`; when `!comments_off`, renders a `· Comments` jump link (`href="#comments"`) inside `.date` and renders `<Comments />` below `<div class="prose">` inside `<article>`.

- [ ] **Step 1: Write the failing tests in `tests/comments.test.mjs`**

```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

const globalCss = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
const contentConfig = readFileSync(new URL('../src/content.config.ts', import.meta.url), 'utf8');
const blogPostAstro = readFileSync(new URL('../src/layouts/BlogPost.astro', import.meta.url), 'utf8');

test('global.css defines --utterances-filter for both light and dark themes', () => {
  const lightBlock = globalCss.match(/:root,\s*html\[data-theme='light'\]\s*\{[^}]*\}/)?.[0] ?? '';
  const darkBlock = globalCss.match(/html\[data-theme='dark'\]\s*\{[^}]*\}/)?.[0] ?? '';
  assert.match(lightBlock, /--utterances-filter:\s*sepia\(0\.15\)\s+brightness\(0\.99\)\s*;/);
  assert.match(darkBlock, /--utterances-filter:\s*brightness\(1\.15\)\s+saturate\(0\.85\)\s*;/);
});

test('content.config.ts supports optional comments_off boolean on blog posts', () => {
  assert.match(contentConfig, /comments_off:\s*z\.boolean\(\)\.optional\(\)/);
});

test('Comments.astro defines Utterances container, theme observer, swap lifecycle, and filter styles', () => {
  const compUrl = new URL('../src/components/Comments.astro', import.meta.url);
  assert.ok(existsSync(compUrl), 'Comments.astro must exist');
  const src = readFileSync(compUrl, 'utf8');
  assert.match(src, /id="comments"/);
  assert.match(src, /id="append-comments-here"/);
  assert.match(src, /createUtterancesController/);
  assert.match(src, /MutationObserver/);
  assert.match(src, /astro:after-swap/);
  assert.match(src, /scroll-margin-top:\s*2\.5rem/);
  assert.match(src, /filter:\s*var\(--utterances-filter\)/);
});

test('BlogPost.astro gates both jump link and Comments component on !comments_off and places Comments outside .prose', () => {
  assert.match(blogPostAstro, /comments_off/);
  assert.match(blogPostAstro, /!comments_off[\s\S]*href="#comments"/);
  assert.match(blogPostAstro, /!comments_off[\s\S]*<Comments\s*\/>/);

  const proseCloseIdx = blogPostAstro.indexOf('<slot />');
  const commentsTagIdx = blogPostAstro.indexOf('<Comments');
  assert.ok(proseCloseIdx > 0 && commentsTagIdx > proseCloseIdx, '<Comments /> should appear after <slot />');
  const between = blogPostAstro.slice(proseCloseIdx, commentsTagIdx);
  assert.match(between, /<\/div>/, '<Comments /> must sit outside the closing </div> of .prose');
});

test('built blog post pages render #comments outside .prose and non-blog pages exclude comments', () => {
  const blogDir = new URL('../dist/blog/', import.meta.url);
  assert.ok(existsSync(blogDir), 'dist/blog/ must exist after astro build');
  const postSlugs = readdirSync(blogDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  assert.ok(postSlugs.length > 0, 'at least one built blog post must exist');

  for (const slug of postSlugs) {
    const html = readFileSync(new URL(`../dist/blog/${slug}/index.html`, import.meta.url), 'utf8');
    assert.match(html, /href="#comments"/, `${slug} missing #comments jump link`);
    assert.match(html, /<section id="comments"/, `${slug} missing #comments section`);
    assert.match(html, /id="append-comments-here"/, `${slug} missing utterances mount container`);
    assert.match(html, /data-repo="Nhanth123\/nhanth\.dev"/, `${slug} missing Nhanth123/nhanth.dev repo`);
    assert.match(html, /data-issue-term="pathname"/, `${slug} missing pathname issue-term`);
    assert.match(html, /data-label="comment"/, `${slug} missing comment label`);

    // Ensure #comments is not nested inside .prose (avoids .prose :global(iframe) style bleed)
    const proseMatch = html.match(/<div class="prose"[^>]*>([\s\S]*?)<section id="comments"/);
    assert.ok(proseMatch, `${slug} expected .prose before #comments`);
    const opens = (proseMatch[1].match(/<div\b/g) ?? []).length;
    const closes = (proseMatch[1].match(/<\/div>/g) ?? []).length;
    assert.equal(closes, opens + 1, `${slug} .prose must close before #comments begins`);
  }

  const nonBlogPages = [
    '../dist/index.html',
    '../dist/about/index.html',
    '../dist/blog/index.html',
    '../dist/404.html',
  ];
  for (const rel of nonBlogPages) {
    const html = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotMatch(html, /id="append-comments-here"/, `${rel} should not render comments`);
    assert.doesNotMatch(html, /utteranc\.es/, `${rel} should not reference utteranc.es`);
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/comments.test.mjs`
Expected: FAIL on missing `--utterances-filter`, missing `comments_off`, missing `Comments.astro`, and missing comments markup in `BlogPost.astro` / `dist/`.

- [ ] **Step 3: Add `--utterances-filter` tokens in `src/styles/global.css` and `comments_off` in `src/content.config.ts`**

- In `src/styles/global.css`:
  - Add `--utterances-filter: sepia(0.15) brightness(0.99);` inside `:root, html[data-theme='light']`.
  - Add `--utterances-filter: brightness(1.15) saturate(0.85);` inside `html[data-theme='dark']`.
- In `src/content.config.ts`:
  - Add `comments_off: z.boolean().optional(),` to the `blog` collection schema.

- [ ] **Step 4: Create `src/components/Comments.astro`**

Implement `src/components/Comments.astro` matching the Interfaces block:
- Default props `repo = DEFAULT_UTTERANCES_REPO`, `issueTerm = DEFAULT_UTTERANCES_ISSUE_TERM`, `label = DEFAULT_UTTERANCES_LABEL`.
- Render `<section id="comments" class="comments" aria-labelledby="comments-heading">` with `<h2 id="comments-heading" class="comments-heading">Comments</h2>` and `<div id="append-comments-here" class="comments-thread" data-repo={repo} data-issue-term={issueTerm} data-label={label}></div>`.
- Client `<script>`:
  - Keep a module-level `cleanupComments: (() => void) | null = null` and call it before each `initComments()` run (matching `ThemeBackground.astro`).
  - Query `#append-comments-here`, read `dataset.repo`, `dataset.issueTerm`, `dataset.label`, and call `createUtterancesController(...)` with:
    - `getTheme: () => document.documentElement.dataset.theme`
    - `createScriptElement: () => document.createElement('script')`
    - `observeTheme`: `MutationObserver` watching `document.documentElement` (`attributes: true, attributeFilter: ['data-theme']`), returning `() => observer.disconnect()`.
    - `observeIframeMount`: checks if `iframe.utterances-frame` already exists; otherwise sets up a `MutationObserver` on `container` (`childList: true, subtree: true`) that invokes `onIframeFound(iframe)` and disconnects once found, returning `() => observer.disconnect()`.
  - Register `initComments()` and `document.addEventListener('astro:after-swap', initComments)`.
- Scoped `<style>`:
  - `.comments`: `width: 720px; max-width: calc(100% - 2em); margin: 1.5rem auto 0; padding: 1.75rem 1em 0; border-top: 1px solid var(--surface-border); scroll-margin-top: 2.5rem;`
  - `.comments-heading`: `font-size: 1.5rem; margin: 0 0 1rem; color: rgb(var(--black));`
  - `.comments :global(.utterances)`: `max-width: 100%; margin: 0;`
  - `.comments :global(iframe.utterances-frame)`: `filter: var(--utterances-filter);`

- [ ] **Step 5: Wire `Comments` and `#comments` jump link into `src/layouts/BlogPost.astro`**

- Import `Comments` from `'../components/Comments.astro'`.
- Destructure `comments_off` alongside existing frontmatter props in `Astro.props`.
- Inside `.date`, wrap `<FormattedDate date={pubDate} />` in `<div class="date-meta">` and when `!comments_off`, render `<span class="meta-separator" aria-hidden="true">&middot;</span><a class="comments-jump-link" href="#comments">Comments</a>` (styled subtly in `rgb(var(--gray))` with accent hover, matching `hero-caption` link styling).
- Render `{!comments_off && <Comments />}` directly after the closing `</div>` of `.prose` inside `<article>`.

- [ ] **Step 6: Build and run the full test suite**

Run: `npm run build && node --test tests/*.test.mjs`
Expected: `astro check` reports 0 errors, `astro build` succeeds, and all test files (`night-sky`, `theme-styles`, `theme-background`, `utterances`, `comments`) pass with 0 failures.

- [ ] **Step 7: Commit**

```bash
git add src/styles/global.css src/content.config.ts src/components/Comments.astro src/layouts/BlogPost.astro tests/comments.test.mjs
git commit -m "feat: mirror taniarascia.com utterances comments on blog posts"
```
