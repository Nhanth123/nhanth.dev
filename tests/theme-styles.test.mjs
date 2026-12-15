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
