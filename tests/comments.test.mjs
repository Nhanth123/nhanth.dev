import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

const globalCss = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
const contentConfig = readFileSync(new URL('../src/content.config.ts', import.meta.url), 'utf8');
const blogPostAstro = readFileSync(new URL('../src/layouts/BlogPost.astro', import.meta.url), 'utf8');

function hasCommentsOffFrontmatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return false;
  return /^\s*comments_off\s*:\s*true\s*$/m.test(match[1]);
}

function getCommentsOffBySlug() {
  const contentDir = new URL('../src/content/blog/', import.meta.url);
  const map = new Map();
  for (const entry of readdirSync(contentDir, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(md|mdx)$/i.test(entry.name)) continue;
    const slug = entry.name.replace(/\.(md|mdx)$/i, '').toLowerCase();
    const raw = readFileSync(new URL(entry.name, contentDir), 'utf8');
    map.set(slug, hasCommentsOffFrontmatter(raw));
  }
  return map;
}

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
  assert.match(blogPostAstro, /!comments_off\s*&&\s*\([\s\S]*?href="#comments"[\s\S]*?\)/);
  assert.match(blogPostAstro, /\{\s*!comments_off\s*&&\s*<Comments\s*\/>\s*\}/);

  const proseCloseIdx = blogPostAstro.indexOf('<slot />');
  const commentsTagIdx = blogPostAstro.indexOf('<Comments');
  assert.ok(proseCloseIdx > 0 && commentsTagIdx > proseCloseIdx, '<Comments /> should appear after <slot />');
  const between = blogPostAstro.slice(proseCloseIdx, commentsTagIdx);
  assert.match(between, /<\/div>/, '<Comments /> must sit outside the closing </div> of .prose');
});

test('hasCommentsOffFrontmatter reads only YAML frontmatter boolean', () => {
  assert.equal(hasCommentsOffFrontmatter('---\ntitle: "A"\ncomments_off: true\n---\nBody'), true);
  assert.equal(hasCommentsOffFrontmatter('---\ntitle: "A"\ncomments_off: false\n---\nBody'), false);
  assert.equal(hasCommentsOffFrontmatter('---\ntitle: "A"\n---\ncomments_off: true\n'), false);
  assert.equal(hasCommentsOffFrontmatter('No frontmatter\ncomments_off: true'), false);
});

test('built blog post pages respect comments_off and place #comments outside .prose; non-blog pages exclude comments', () => {
  const blogDir = new URL('../dist/blog/', import.meta.url);
  assert.ok(existsSync(blogDir), 'dist/blog/ must exist after astro build');
  const postSlugs = readdirSync(blogDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  assert.ok(postSlugs.length > 0, 'at least one built blog post must exist');

  const commentsOffBySlug = getCommentsOffBySlug();
  let enabledPostCount = 0;

  for (const slug of postSlugs) {
    assert.ok(commentsOffBySlug.has(slug), `${slug} must map to a source file in src/content/blog`);
    const html = readFileSync(new URL(`../dist/blog/${slug}/index.html`, import.meta.url), 'utf8');

    if (commentsOffBySlug.get(slug)) {
      assert.doesNotMatch(html, /href="#comments"/, `${slug} opted out and should not render #comments jump link`);
      assert.doesNotMatch(html, /id="append-comments-here"/, `${slug} opted out and should not render comments`);
      assert.doesNotMatch(html, /utteranc\.es/, `${slug} opted out and should not reference utteranc.es`);
      continue;
    }

    enabledPostCount += 1;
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

  assert.ok(enabledPostCount > 0, 'at least one built blog post must render comments');

  const nonBlogPages = [
    '../dist/index.html',
    '../dist/about/index.html',
    '../dist/projects/index.html',
    '../dist/blog/index.html',
    '../dist/404.html',
  ];
  for (const rel of nonBlogPages) {
    const html = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotMatch(html, /href="#comments"/, `${rel} should not render #comments jump link`);
    assert.doesNotMatch(html, /id="append-comments-here"/, `${rel} should not render comments`);
    assert.doesNotMatch(html, /utteranc\.es/, `${rel} should not reference utteranc.es`);
  }
});
