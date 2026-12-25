# Blog Comments (Utterances Mirror) — Short Design

## Intent & Why
Mirror `taniarascia.com`'s blog comment section on `nhanth.dev` so readers can discuss posts by signing in with their GitHub account, backed directly by GitHub Issues in `Nhanth123/nhanth.dev` with zero backend or database maintenance.

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Embed [Utterances](https://utteranc.es/) (`https://utteranc.es/client.js`) on blog posts pointed at `Nhanth123/nhanth.dev`, mapped per post by `pathname`, requiring GitHub sign-in to comment.
  - Mirror `taniarascia.com`'s UX: a `Comments` jump link (`#comments`) beside the post date, a bordered `<section id="comments">` below the article, and an optional `comments_off` frontmatter flag in [content.config.ts](../../../src/content.config.ts) to hide comments on specific posts.
  - Keep the Utterances iframe live-synced with `nhanth.dev`'s White (`github-light`) and Black (`github-dark`) themes on initial load, after theme toggles in [ThemeToggle.astro](../../../src/components/ThemeToggle.astro), and across Astro swaps (`astro:after-swap`).
  - Blend the comments widget cleanly against both the `--beige-0` beach background and dark night-sky background without inheriting `.prose :global(iframe)` styling.
- **Non-Goals:**
  - Anonymous or non-GitHub commenting, custom comment APIs/databases, or nested reply threads.
  - Enabling `@astrojs/react` just to mount the Utterances script.
  - Adding comments to non-blog pages (`/`, `/about`, `/projects`, `/404`).
- **Anti-Goals:**
  - Injecting duplicate Utterances scripts/iframes on re-initialization or `astro:after-swap`.
  - Leaving the iframe stuck on the wrong theme after toggling White/Black, or rendering a harsh unblended box with inherited `.prose` drop-shadows.

## Constraints
- Astro 7 static site (`nhanth.dev`) with scoped Astro styles and zero new npm dependencies.
- Theme state lives on `document.documentElement.dataset.theme` (`'light' | 'dark'`).
- **GitHub prerequisite (owner setup):** `Nhanth123/nhanth.dev` must be public with Issues enabled and the [Utterances GitHub App](https://github.com/apps/utterances) installed.

## Approaches Considered
1. **Utterances on GitHub Issues *(Selected)*:** Native Astro component mounting `utteranc.es/client.js` against `Nhanth123/nhanth.dev` (`issue-term="pathname"`). Direct 1:1 mirror of `taniarascia.com` with minimal GitHub setup (just install the Utterances app).
2. **Giscus on GitHub Discussions:** Similar GitHub-authenticated widget with threaded replies and emoji reactions that keeps the Issues tab separate, but diverges from Tania's exact widget and requires enabling Discussions, creating a category, installing the Giscus app, and wiring repo/category IDs.

**Why Approach 1:** Matches `taniarascia.com` verbatim with the least setup friction and aligns with the user's choice.

## Design Decisions
- **User-decided:** Readers must sign in with GitHub to comment; comments live as GitHub Issues in `Nhanth123/nhanth.dev` via Utterances.
- **Builder-proposed calls (confirm or adjust):**
  - **Issue label (`label="comment"`):** Tag Utterances-created issues with `comment` so blog discussions stay easy to filter from repo code issues in `Nhanth123/nhanth.dev`.
  - **Shared component (`src/components/Comments.astro`):**
    - Renders `<section id="comments" class="comments" aria-labelledby="comments-heading">` with `<h2 id="comments-heading">Comments</h2>` and `<div id="append-comments-here"></div>`.
    - Client script reads `document.documentElement.dataset.theme` (`'dark'` -> `'github-dark'`, otherwise `'github-light'`), mounts `https://utteranc.es/client.js` (`repo="Nhanth123/nhanth.dev"`, `issue-term="pathname"`, `label="comment"`, `theme`, `crossorigin="anonymous"`, `async`) once per container, and tears down/re-binds cleanly on `astro:after-swap`.
    - Watches `html[data-theme]` via `MutationObserver` (matching [ThemeBackground.astro](../../../src/components/ThemeBackground.astro)) and posts `{ type: 'set-theme', theme }` to `iframe.utterances-frame` at origin `https://utteranc.es` (also syncing when the iframe finishes loading in case the theme changed mid-load).
  - **Blog layout & schema ([BlogPost.astro](../../../src/layouts/BlogPost.astro), [content.config.ts](../../../src/content.config.ts)):**
    - Add optional `comments_off: z.boolean().optional()` to the `blog` content schema (comments enabled by default).
    - When `!comments_off`, render a `· Comments` anchor (`href="#comments"`) inline with the post date in `.date`, and mount `<Comments />` below `.prose` in a matching `720px` column so `.prose :global(iframe)` styles never affect the Utterances iframe.
  - **Visual blending:** Mirror Tania's `.comments` top divider and `scroll-margin-top: 2.5rem`, plus light/dark CSS filter tuning (`--utterances-filter`) and subtle surface integration so the iframe harmonizes with `--beige-0` (White) and `#040712` (Black).

## Left to the Builder
- Exact CSS filter values, spacing, and mobile padding tuned for readability over both themes, plus automated tests in `tests/` covering markup, schema, theme-sync logic, and built post output.
