---
name: htmc-c-rules
description: C and htmc rules for main.c in this site generator. Use whenever writing, changing or reviewing C code in main.c: adding a component or page function, calling htmc macros (htmc, attr, own, htmc_fmt, htmc_strlit, htmc_ccode, meta/link/img void tags), handling heap strings and ownership, error handling with die/die_msg, base paths (page_base, home_url), page_shell, inlining js/css/config files, or the jobs/social/site data arrays. Also explains which file in the repo does what.
---

# htmc and C rules for `main.c`

The hard rules (one C file, zero warnings, ASan after every C change, the core
ownership rules, no fixed-size buffers, system headers before `htmc.h`, never
modify `deps/`) are in `CLAUDE.md`. This skill holds the details.

## Ownership details

- Parameters typed `char *` (not `const`) are taken over the same way as
  `own()`ed strings (see `page_shell(title, base, head_extra, body)`).
  `const char *` means borrowed.
- Heap strings used outside htmc (paths, titles) are freed explicitly with
  `free()` after use (see `page_article()`).

## Error handling

- Check `malloc`/`fopen`/`fclose`/`fwrite` results. On fatal build errors,
  `die()` is acceptable (it calls `perror`); for errors in the site's own data,
  where errno means nothing, use `die_msg(fmt, ...)`. Never pass data as its
  format. Page writers return `-1` and `main()` aggregates status.

## htmc pitfalls

- System headers go before `htmc.h` because htmc defines function-like macros
  named after HTML tags (`link`, `select`, `time`, `data`, `label`, `table`,
  `a`, `b`, `i`, `p`, `s`, `u`, `q`, `div`, `header`, `footer`, `title`,
  `code`, `small`, ...). They break headers included after it.
- Don't name functions, or call anything, with a tag name followed by `(`.
  That's why the closing section is `final_words()` and not `footer()`, and
  why parameters use names like `entry` and `page_title`.
  `main` has no macro: use `attr(main, ...)(...)` for `<main>`.
- htmc takes `char *`. Passing `const char *` warns. Pass const data through
  `htmc_fmt("%s", value)` or inside a format.
- Static attributes: `htmc_strlit(class="flex p-2" id="x")` stringizes the
  tokens, so the quotes are kept. Its contents must tokenize: no unbalanced
  `'` outside a quoted value.
- Never put `%` from data into a format string. Class names like `w-[90%]`
  are fine inside `htmc_strlit`, but inside `htmc_fmt` they must be passed as
  `%s` arguments.
- Elements with no children need an explicit empty string: `attr(div, ...)("")`.
- **Known htmc bug (void tags):** `htmc_make_tag_with_attrs()` (used by
  `meta`, `link`, `img`, `input`, …) grows its buffer only when
  `size + attr_len + 1 >= cap`, then writes `" " + attr + ">\0"`. When the
  attributes end exactly two bytes short of the capacity, it writes one byte
  past the buffer (ASan: heap-buffer-overflow in `htm.c`). Existing calls
  happen to miss that length; new `meta()`/`link()` calls for `share_meta()`
  hit it. For void tags whose attribute lengths depend on data, format the
  tag with `format_string()` (see `share_meta()`). Don't patch `deps/htmc/`.
  ASan in both build modes catches it.
- Loops: `htmc_ccode(for (...) htmc_yield(own(component(...)));)`. Don't nest
  two `htmc_ccode` blocks in one `htmc()`.
- Text and attribute data are inserted **without escaping**. Keep data
  trusted, or escape `& < > "` before inserting.
- Article bodies are inserted verbatim (except for the heading transform):
  see the `articles-and-translations` skill.

## Code structure and style

- **Big contents live in their own files, not in C strings.** A script,
  stylesheet or config file goes in `js/`, `css/` or `config/` and is read
  at build time (`inline_script()`, `inline_style(css)`,
  `read_file()`). C keeps only markup, short component-specific rules (a few
  lines, like the page-transition cover's CSS or a component's keyframes) and
  templates built from escaped data (`json_ld()`, `share_meta()`). A value
  that only C knows goes in as an `@NAME@` placeholder, filled by
  `replace_tokens(text, token, value)` (a plain search, not a format string),
  or as a `data-*` attribute that the script reads (`data-fade-ms` on the
  cover). Don't write a placeholder's literal name in a comment of that file:
  it would be replaced too.

  | Path | Purpose |
  | --- | --- |
  | `deps/htmc/` | HTML builder library (don't modify) |
  | `css/site.css` | Tailwind input: imports Tailwind, the config and prose CSS, lists the scanned sources; `build.sh` compiles it into `build/tailwind.css` (gitignored, with the downloaded CLI), which `tailwind_css()` inlines in every `<head>` |
  | `deps/js/highlight/` | highlight.js 11.9.0 from `@highlightjs/cdn-assets`: `core.min.js` (the ES module core; `highlight_core()` turns its final `export{NAME as default};` into `var hljs=NAME;`) and `languages/*.min.js`. `code_highlighting()` inlines it only on articles with a `<pre>`, with only the grammars their `language-NAME` classes map to in `code_languages[]`, plus the ones those embed (`code_grammars[].embeds`). An unknown language stops the build: vendor its grammar from the same package version and add it to both tables |
  | `deps/js/highlight-github-dark.min.css` | highlight.js theme, inlined with it |
  | `js/*.js` | component scripts, each inlined inside an IIFE |
  | `css/tailwind-config.css` | Tailwind v4 config (`@theme`, `@custom-variant dark`), imported by `css/site.css` |
  | `css/base.css` | plain rules Tailwind can't express (`base_styles()`): `@font-face` and scrollbar hiding; `@BASE@` becomes the page's base path |
  | `css/prose.css` | `.prose` defaults and `prose-*` variants, imported by `css/site.css` |
  | `config/nginx.conf` | template of `out/nginx.conf` (`write_nginx_conf()`, prod only); `@SITE_NAME@` becomes `site_name` |
  | `js/article-lang.js` | articles list (`articles_list()`): shows one card per translation group, in the visitor's language |
  | `js/hero-shader.js` | home hero glow (`hero_shader()`): WebGL1 shader on `#hero-shader` that redraws `#pink-overlay`'s radial gradients and slowly animates them; the CSS gradients stay on `#pink-overlay` as the fallback until a frame is drawn; WebGL starts after `load` and the motion eases in, so the swap is invisible |
  | `js/page-transition.js` | the page-transition cover's behaviour (`page_transition()`): lift after load (adds `done`, and `lifted`, which is never removed), fade-out on internal links (removes `done`), same-page anchors, bfcache; reads the fade duration from the cover's `data-fade-ms`, which C sets from `page_fade_ms` (also used by the cover's CSS transition) |
  | `articles/<slug>.html` | article bodies |
  | `assets/` | every font, image, icon and video the site uses (copied to `out/assets/`) |
  | `assets/images/og/home.png` | 1200×630 link-preview image (`share_image`) of pages without a cover; regenerate it at that size if the name or look changes |
  | `js/monolith-stars.js` | the Monolith star button (`monolith_star_button()`): fetches the repo's `stargazers_count` from the GitHub repos API into the reserved count box and registers the fetch with `page:wait`; on failure the count stays empty |
  | `js/gameproject2-slider.js` | the gameproject2 slider (`gameproject2_slider()`): moves `data-active` between slides, arrows and left/right keys wrap around, plays the shown slide's video only while the slider is on screen and pauses the rest, updates the screen-reader status; always inlined |
  | `assets/images/gameproject2/` | the gameproject2 slider's images: `screenshot-1.webp` … `screenshot-5.webp`, 1280×720 stills rendered by the game (5: the hysteria map's sunset path, shown right after the video; 1–4: canyon, hall, stairs, tower, in route order) |
  | `assets/images/hysteria/` | the Hysteria project's screenshots: `screenshot-1.webp` (main menu), `screenshot-2.webp` (the doors level), 1280×720, cropped from in-game captures |

- **One function per page** (`page_home`, `page_articles`, `page_404`,
  `page_article(const Article *)`), all called from `main()`, which also
  parses the mode and, in prod, calls `write_nginx_conf()`.
- `page_shell(page_title, base, lang, graph_node, head_extra, body)`: `lang`
  is the page's ISO 639-1 code for `<html lang>` (`"en"` for the non-article
  pages, `article->lang` on article pages); `graph_node` is an extra JSON-LD
  `@graph` node (taken over, `NULL` except on article pages); `head_extra`
  may be `NULL`.
- **One component per function.** A component emits its own markup, its own
  `<script>` (via `inline_script("js/NAME.js")`) and its own page-specific
  styles.
- **Base path:** every page gets its `base` from `page_base(depth)` (`0` for
  root pages, `1` for `out/article/`): `""` / `"../"` in dev, `"/"` in prod.
  Components that emit internal URLs or asset paths take `base`, and every such
  path must use it. Never hardcode `"../"` or a bare `assets/…`. The one
  exception is `js/skills.js`, which builds icon URLs as `assets/…` relative
  to the home page. That works in both modes because the home page is only
  served at a root-level URL (`/`, `/index.html`, `/index`).
- **Global scripts** (theme) live in
  `global_scripts()` only. Page-specific scripts belong to their component.
- Jobs for the home page's Experience section go in
  `jobs[]` (rendered by `experience_section()` / `job_card()`; a `url` makes
  the card an external link to the company; the duration is
  computed at runtime by `js/experience.js`, never hardcoded, and refreshes
  itself for a current job); social profiles
  go in `social_links[]` (shown in the hero row; web profiles get
  `rel="me"` and are the JSON-LD `sameAs`); site identity goes in the `site_*` / `author_*`
  constants plus `home_title`, `articles_description` and `share_image`
  (they feed the titles, meta descriptions, share tags and the JSON-LD).
- Readable C: short functions, `const char *` for borrowed inputs, minimal new
  macros (only `own()` exists beyond htmc), and comments that explain *why*.

Articles, translations and the articles list: `articles-and-translations`.
Dev/prod differences, `share_meta()`, JSON-LD and nginx: `build-modes-seo-nginx`.
