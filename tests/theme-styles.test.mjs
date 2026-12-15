import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const globalCss = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
const footerAstro = readFileSync(new URL('../src/components/Footer.astro', import.meta.url), 'utf8');
const weatherRowAstro = readFileSync(new URL('../src/components/WeatherRow.astro', import.meta.url), 'utf8');

function relativeLuminance(r, g, b) {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function contrastRatio(rgb1, rgb2) {
  const l1 = relativeLuminance(...rgb1);
  const l2 = relativeLuminance(...rgb2);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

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
  assert.match(footerBlock, /background:\s*var\(--header-bg\)\s*;/);
});

test('light-mode --gray achieves at least WCAG AA 4.5:1 contrast on --beige-0', () => {
  const lightBlock = globalCss.match(/:root,\s*html\[data-theme='light'\]\s*\{[^}]*\}/)?.[0] ?? '';
  const match = lightBlock.match(/--gray:\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*;/);
  assert.ok(match, 'light --gray rgb triplet must exist');
  const grayRgb = [Number(match[1]), Number(match[2]), Number(match[3])];
  const beigeRgb = [0xf5, 0xef, 0xe3];
  const ratio = contrastRatio(grayRgb, beigeRgb);
  assert.ok(ratio >= 4.5, `expected contrast >= 4.5 on --beige-0, got ${ratio.toFixed(2)}`);
});

test('dark-mode weather dropdown uses an opaque or frosted high-opacity surface', () => {
  const darkMenuBlock =
    weatherRowAstro.match(/:global\(html\[data-theme='dark'\]\)\s*\.weather-menu\s*\{[^}]*\}/)?.[0] ?? '';
  assert.ok(darkMenuBlock.length > 0, 'dark .weather-menu rule must exist');
  assert.doesNotMatch(darkMenuBlock, /background:\s*var\(--surface-card\)/);
  assert.match(darkMenuBlock, /background:\s*(rgba\([^)]*0\.9\d?\)|#[0-9a-f]{6})/i);
});
