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
