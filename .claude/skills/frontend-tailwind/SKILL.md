---
name: frontend-tailwind
description: Front-end rules for this site's markup, Tailwind v4 classes, CSS and component JavaScript. Use when adding or changing classes, text sizes, colours, dark mode, animations or keyframes, videos and images, js/*.js scripts, or any visible component - the page-transition cover and loading/flashing, theme switch, logo draw-on animation, navbar and mobile menu, skills tooltip and touch drawer, linkable headings and anchors on the home and article pages, the home hero WebGL shader, or the gameproject2 section and slider.
---

# Front-end rules

The hard rules that apply here (no CDN, self-contained assets, no layout shift
after the cover lifts, ask before visual changes) are in `CLAUDE.md`.

## Tailwind (v4.3.3, compiled at build time, not v3)

- `build.sh` compiles `css/site.css` with the standalone Tailwind CLI into
  `build/tailwind.css` (unminified: `--minify` rounds the `.prose` numbers
  and moves text by fractions of a pixel), and `tailwind_css()` inlines it in
  every page's `<head>`. Pages ship no Tailwind runtime. `css/site.css`
  imports Tailwind, `css/tailwind-config.css` and `css/prose.css`, defines
  the `prose-heading-link` variant, and lists the scanned sources
  (`main.c`, `js/`, `articles/`).
- The config is `css/tailwind-config.css`:
  `@custom-variant dark`, `@theme` breakpoints `xxs`/`xs`, fonts
  `sans`/`pixelify`, `animate-fade` and `animate-logo-draw` (see
  "Logo" below). `tailwind.config = {...}`
  does nothing in v4.
- **No plugins.** The typography plugin isn't used: `css/prose.css`
  re-implements the `.prose` defaults and the `prose-*:`
  variants. Add a variant there if a new `prose-xxx:` class is needed.
- v3→v4 differences to watch: `backdrop-blur-sm`(v3) = `backdrop-blur-xs`(v4),
  `rounded-sm`(v3) = `rounded-xs`(v4), `flex-shrink-*` → `shrink-*`,
  `outline-none` → `outline-hidden`, `!class` → `class!`, `leading-0` now sets
  line-height 0, and breakpoints are sorted by size.
- `<button>` defaults to `cursor: default` in v4. Every interactive element
  (`<a href>`, `<button>`, `role="button"`, anything with a click listener,
  including markup built in `js/*.js`) carries `cursor-pointer` on the element
  that receives the click. Article-body links get it via `prose-a:cursor-pointer`
  on the prose container, since the body files are inserted verbatim.
- Tailwind first: no static inline `style="..."`. Use utilities, arbitrary
  values (`bg-[image:radial-gradient(...)]`, `[scrollbar-width:none]`) and
  variants (`dark:`, `md:`, `data-[open]:`). Plain `<style>` is only for
  `@font-face` and scrollbar hiding (`css/base.css`), keyframes, the page-transition cover
  (which paints before Tailwind loads), and `<noscript>` fallbacks for state
  that Tailwind variants handle when JS runs (the articles list's
  `[data-hidden]`). Only values computed at runtime may be
  set through `element.style` in JS.
- Keyframes used by a single component live in that component's own plain
  `<style>` (e.g. `gameproject2-spin` in `gameproject2_section()`) and are
  applied with an arbitrary `animate-[name_4s_linear_infinite]` utility.
  Prefix the name with the component to avoid clashes. Shared animations go in
  `@theme` in `css/tailwind-config.css`. Every looping animation has a
  `motion-reduce:` fallback.
- Full-height scroll roots use `h-dvh` or `h-full`, never `h-screen`
  (100vh): the pages scroll inside the root, not the window, so mobile
  browser bars never collapse and a 100vh box ends under them (the home
  page's last link was hidden). The home page's last block also keeps
  `pb-[calc(1.5rem+env(safe-area-inset-bottom))]` (`3rem` from `md`) under
  the source-code link. The viewport meta has no `viewport-fit=cover`, so the
  `env()` term is 0 today.
- Videos reserve their size before loading (a fixed box or `aspect-video`),
  are `muted loop playsinline autoplay`, and never use `loading="lazy"`.
- **Text sizes:** every sized text element has a mobile size and a `md:`
  desktop size, one step apart on Tailwind's scale (`text-sm md:text-base`,
  `text-xl md:text-2xl`). Desktop never goes below `text-base`, mobile never
  below `text-sm`. Built-in `text-xs`…`text-9xl` only: no arbitrary sizes
  (`text-[0.8rem]`), no `@theme` font-size tokens. `.prose` headings stay in
  `em` so they follow the container's size.
  Exception: the presence widget's collapsed pill (`presence_widget()`) and
  its activity labels and track times (`js/presence.js`) are deliberately small,
  `text-xs md:text-sm`. The open card follows the rule
  (`text-sm md:text-base` for every line); its status dot (`size-2
  md:size-2.5`) and thumbnails (`size-16 md:size-19`) are sized to that text.
- For state toggled by JS, prefer data attributes plus variants
  (`data-[open]:flex`, `data-[hidden]:-translate-y-24`) over adding and
  removing classes.
- **Every class must appear whole in a scanned source**, also those added
  at runtime by `js/*.js` (`'bg-gray-400'`, never `'bg-' + shade`), or it
  gets no CSS. A class only in data (a C format argument, an article body)
  is found too, since `main.c` and `articles/` are scanned. After changing
  classes, rebuild with `build.sh` so `build/tailwind.css` follows.

## Scripts

- **Scripts never leak globals.** Every inlined script is wrapped in an IIFE.
  After changing JS, `window` must not gain new names.

## Theme switch

- Which theme: a choice saved by the toggle (`localStorage['dark-theme']`,
  `"true"`/`"false"`) wins; with none, the device's
  `prefers-color-scheme`, followed live while the page is open
  (`applyTheme()` in `js/theme.js`). `js/page-transition.js` applies the
  same rule for the cover's first paint.
- Light mode is dimmed to about 92% brightness (RGB scaled, hues kept):
  home background `#ba77df` with `#d99cd7`/`#d28bcf` gradients, the hero
  glow `#eb9dad`/`#da97a4` with a `#ffffffb8` highlight (CSS fallback and
  `THEMES.light` in `js/hero-shader.js` must match), article background
  `#dfddc3`, cover `#ebebeb`. Keep new light-mode surfaces in that range.
- `toggleTheme()` in `js/theme.js` flips `<html class="dark">`
  inside `document.startViewTransition()`, so the whole page cross-fades
  between the themes (400 ms, set on `::view-transition-group(root)` in
  `css/tailwind-config.css`; the old/new snapshots inherit it). Browsers
  without view transitions and reduced-motion users switch at once. Don't add
  per-element colour transitions for the theme: they'd fight the cross-fade
  and slow every hover.

## Loading, transitions and flashing

- `page_transition()` is a full-screen cover (markup and plain CSS in C, behaviour
  in `js/page-transition.js`): `#ebebeb`, or `#202020` in the dark
  theme. Its own script works out the theme (saved choice, else device
  preference) for the first paint, since `theme.js` applies it only at DOMContentLoaded,
  and re-syncs with `<html class="dark">` before each fade-out. It lifts (the page fades
  in) after `load`, once the CSS is applied, registered promises have
  settled, fonts are ready and running CSS transitions have finished, or after
  5 s at most. Then it scrolls to the URL's `#anchor` again (`toAnchor`) and
  waits two frames before fading. Clicking an internal link
  fades it back in and then navigates. The duration is `page_fade_ms`.
  - **Transitions:** in Tailwind v4 a bare `duration-*` (no `transition-*`
    property) means `transition-property: all`. When the old Tailwind runtime
    first applied its CSS, such elements animated from their unstyled values
    (the hero mail button and social links grew for 200 ms) and caused layout
    shifts after the lift. The CSS is now in the `<head>` from the start, but
    the cover still waits for running `CSSTransition`s (finite, unlike the
    looping animations) as a safeguard. Prefer an explicit `transition-opacity` /
    `transition-colors` next to a `duration-*` in new markup.
  - **Two frames:** a font that has just loaded is laid out in the frame
    *after* `fonts.ready` resolves, and rAF callbacks run before that frame's
    layout. One frame lifted the cover in the same frame as the swap (seen
    with the Pixelify nav links).
  - **`toAnchor`:** the browser scrolls to a URL's fragment while the page is
    still being laid out. Late layout (fonts, async data) then moves the target, so the
    cover scrolls there again (`scrollIntoView()`, which honours `scroll-mt`).
  - **Same page under another name:** the click handler treats `/` and
    `/index.html` as one page, and `/x` and `/x.html` (nginx `try_files`) too
    (`pageKey()`). A link with a hash to the current page never fades. When
    only the name differs (on `/`, a link to `/index.html#id`), it calls
    `location.assign(url.hash)` instead of reloading. `assign`, not
    `location.hash =`, so a repeated click on the same hash still scrolls.
- A component whose async data changes layout must register its first fetch:
  `document.dispatchEvent(new CustomEvent('page:wait', { detail: promise }))`.
  The promise must never reject (catch errors inside it).
- Don't add `loading="lazy"` to above-the-fold or grid images: they would pop
  in after the page fades in.

## Logo

- `logo_svg(svg_class, label)` emits the site logo as inline SVG (the paths
  of `logo_animation/logo-clean.svg`), used by the navbar (`w-14`) and the
  404 page (`w-48 md:w-64`, above the text). Both draw it on like animation
  01 "drawOn" of `logo_animation/`: every stroke has `pathLength="1"`, the
  group carries a `1px 2px` dash pattern (inherited by the strokes) and
  `animate-logo-draw` (`@theme`, 1.8 s) moves the offset from 1.01 to 0.
  Both are `motion-safe:` and the animation only applies under
  `[#page-transition.lifted~*_&]`, so it starts when the cover lifts.
  `js/page-transition.js` adds `lifted` with `done` and never removes it:
  keyed on `done`, following a link mid-draw dropped the animation and
  snapped the logo to finished while the page faded out. Reduced
  motion shows the finished logo. The box comes from the width class and the
  viewBox, so nothing shifts while it draws.
- `assets/images/svg/logo.svg` is no longer referenced by any page.

## Navbar

- The logo links to `home_url(base)`: `<base>index.html` in dev, `/` in prod.
  The link is `inline-flex min-h-11 min-w-11` (a 44 px tap target; the logo
  is only 22 px tall) with `-my-1.5`, so the nav box keeps its 56 px.
- The home hero (`hero_title()`): a visually hidden (`sr-only`) h1 "Samet
  Alpdeger: full-stack developer", the big tagline `<p>` "Reallocation of
  computer science." (`text-4xl leading-8`, `sm:text-5xl sm:leading-10`,
  `md:text-6xl md:leading-12`), and under it "full-stack developer" as a visible
  `aria-hidden` `<p>` (Pixelify, `text-lg md:text-xl`, 80% white on phones).
  Desktop: bottom-aligned in a `md:min-h-[10rem]` box pushed down by
  `md:mt-12` (margin, since padding inside the bottom-aligned min-height box
  wouldn't move the text), links `md:mt-20` below. Phones (below `md`): the
  title and `hero_links()` share a wrapper in `page_home()` that fills the
  first screen (`min-h-[calc(100svh-5rem)]`, the 5rem being the container's
  `pt-20`), centred, with `pb-10`; links `mt-10`; the tagline is
  `text-balance`; the "Click to send a mail" button is hidden
  (`max-md:hidden`; the envelope among the social links is the same mailto);
  `hero_scroll_hint()` puts an aria-hidden "Scroll down" with a bobbing
  chevron (`hero-scroll-bob`, off under reduced motion) at the hero's
  bottom (`absolute bottom-4`, `md:hidden`). Font sizes are the same in both.
- The tagline is plain text: the glitch on "Reallocation" was removed to
  save CPU (it animated `clip-path`, `mask-image` and `text-shadow`, which
  recalculated styles on the main thread 60 times a second).
- `nav_links(base, link_class)` emits "Articles" (`<base>articles.html`) and
  "Who am I?" (`<home_url>#who-am-i`, the id from
  `home_heading_id(HOME_ABOUT)`, so it follows the heading if the text
  changes). They're used in both the desktop bar and the mobile menu. Both
  links are `font-pixelify` with `text-base md:text-lg`; the logo isn't.
  The nav box stays 56 px tall, 8–64 px from the top. Pixelify only widens
  the links group, which stays centred.
- `js/nav.js` closes the mobile menu when one of its links is clicked: an
  in-page link like "Who am I?" on the home page doesn't unload the page.

## Skill details: tooltip and drawer

- Devices that can hover get the cursor-following `#skill-tooltip`. Touch
  screens (`(hover: none)`: phones, tablets) get `skill_drawer()` instead: a
  bottom drawer in the tooltip's style (`bg-[#000000b9] backdrop-blur-lg`)
  over a dimmed backdrop. Both show `skillDetailsHtml()` from `js/skills.js`.
- The drawer and backdrop start `hidden` (so they can't animate while
  Tailwind first styles the page) and `js/skills.js` moves them to `<body>`:
  the skills section is inside a `z-10` stacking context, under the navbar.
- Swipe down closes the drawer (`initDrawerDrag()`, touch events): it follows
  the finger (inline `translate`, runtime value) and closes past a quarter of
  its height or on a flick (over 20 px, faster than 0.5 px/ms over the last
  ~100 ms); otherwise it springs back. From the content it drags only while
  that is scrolled to the top, so the details still scroll.
- Skill tiles: `bg-[#ffffff4d] dark:bg-[#0000004d]`; the border colour shows
  the type (`TYPE_BORDER` in `js/skills.js`), with a darker shade of each in
  dark mode.
- Logos that would vanish on the dark tiles (single-colour black or dark
  ones) are listed in `mono_skill_icons[]` in `main.c`, which inlines their
  SVGs as `MONO_SKILL_SVGS`. `js/skills.js` renders these inline with
  `text-black dark:text-white dark:[&_path]:fill-white`. Their SVG files must
  be drawn only with `<path>`s, black ones filled with `currentColor`, and
  carry no `<style>`, ids, XML prolog or `width`/`height`. To add one, clean
  the file that way and add its name to the list.
- Skill icons carry `active:scale-90` as a press effect. iOS Safari applies
  `:active` only under a touch listener, hence the empty passive `touchstart`
  on `#skills-grid`.

## Linkable headings (article pages and the home page)

- `heading_link_styles()` adds the `prose-heading-link` variant
  (`h2`–`h6` `> a[href^='#']`) in the head of article pages and the home page.
  `heading_link_class` puts its utilities on every `.prose` container whose
  headings link to themselves: next to `article_prose_class` on articles, and
  next to `home_prose_class` on each home section. Heading links inherit colour
  and weight and add no
  underline of their own (they use `!` to beat the `prose-a:` utilities; the
  h2's own underline stays), carry `cursor-pointer`, and show an absolutely
  positioned `#` on hover/focus so headings never rewrap.
- `prose-headings:scroll-mt-24` keeps a heading clear of the fixed navbar
  (64 px tall) when scrolled to, from a click or a hash in the URL.
- **Home page:** the section headings are listed in `home_headings[]`, in
  document order and indexed by `HOME_ABOUT`, `HOME_EXPERIENCE`,
  `HOME_SKILLS`, `HOME_PROJECTS`, `HOME_GAMEPROJECT2`, `HOME_HYSTERIA`. `home_heading(index)` emits
  `<h2 id="x"><a href="#x">Text</a></h2>`; `home_subheading(index)` the same as an
  h3 (the projects under "Projects": "Monolith", "Hysteria"). `home_heading_id(index)` gives
  the id by the article rules (`heading_slug()`, repeats `-2`, `-3`, …; see
  the `articles-and-translations` skill),
  computed from that list alone. That keeps ids deterministic whatever order
  htmc evaluates arguments in, and lets other pages link to them (`nav_links()`).
  Ids: `who-am-i`, `experience`, `knowledge-center`, `projects`, `monolith`, `hysteria`. A new
  home section heading gets an entry there, not a bare `h2(...)`.
- `page_transition()` ignores same-page hashes, so heading clicks don't fade.
  `js/heading-links.js` (on article pages and the home page) handles
  back/forward between heading entries. Browsers only restore the window's
  scroll, but both pages scroll inside their `[data-scroll-root]`
  (`#article-scroll`, `#scroll-container`); the script falls back to the
  window if there is none. Before any link with a `#` is followed, it saves
  the root's `scrollTop` in `history.state.scrollRootTop` and restores it on
  `popstate`. It listens in the capture phase, so it saves before
  `page_transition()`'s handler may `location.assign()` the anchor.

## Hero shader

The home hero's pink glow is `hero_shader()` + `js/hero-shader.js`; what it
does is in the file table of the `htmc-c-rules` skill, and how it should look
is in step 6 of the `verify` skill. To test it on the real GPU, see the
Playwright notes there.

Its cost is per presented frame (compositing), not per pixel: halving the
canvas resolution saved nothing measurable, drawing fewer frames did. So it
draws at 30 fps (`FRAME_MS`) while the sheen, the rainbow or the fade-in
run, and at 15 fps (`CALM_FRAME_MS`) in between, when only the slow colour
flow moves (measured: 0.14 of an 8-bit level of change per frame on
average, below the dither). Don't lower the busy rate: the sheen and the
ridges would visibly step.

## gameproject2 section

- The section opens with an h2 "Projects" (`home_heading(HOME_PROJECTS)`,
  id `projects`) above the Monolith heading row; "Monolith" is an h3
  (`home_subheading()`), and on desktop it drops its top margin
  (`md:[&_h3]:mt-0`) so it follows "Projects" closely.
- After the slider, `hysteria_project()`: an h3 "Hysteria" (id `hysteria`)
  with a white "Closed source" pill (`closed_source_badge_class`) and a
  yellow "In development" pill (`in_development_badge_class`) at the row's
  right end on desktop (under the title, left-aligned, on mobile), no GitHub link or Star button (closed source), one
  paragraph, then two in-game screenshots (`hysteria_shot()`,
  `assets/images/hysteria/screenshot-{1,2}.webp`, 1280x720) in a
  `md:grid-cols-2` grid: `aspect-video` with width/height set, so their
  height is reserved before they load (`loading="lazy"`). Take screenshots
  from the game itself, never from the Monolith editor. It is near the page's end, so `#hysteria` can't scroll to
  96 px.
- Its heading reads "Monolith" (id `monolith`); the code keeps the
  `gameproject2` names. A small white GitHub icon (`monolith_github_link()`,
  `github.svg`, `not-prose`, new tab) sits beside the heading after a thin
  vertical line (`w-px bg-white/50`), in a `gap-x-10` group so the hover `#`
  doesn't overlap the line. After the icon comes a pixel-style "Star"
  button (`monolith_star_button()`): a 9×9 pixel-art star
  (`pixel_star_path`, `crispEdges`, `text-yellow-300`), "Star" and the
  repo's star count in Pixelify, square 2px white border and a hard offset
  shadow it sinks into on press. It links to the repo (a page can't star for
  the visitor); `js/monolith-stars.js` fills the count, whose box is
  reserved with `min-w-[2ch]`.
- Mobile heading layout (below `md`): the heading with the icon and Star
  button pushed to the row's right end (`justify-between`, `items-center`,
  `gap-x-4`, no divider line, `mt-3 mb-3` around the row), then the pill on
  its own line under the title, at the left (`self-start`, `mb-5`). The
  same goes for every project: tag pills sit under the title on mobile and
  at the row's right end on desktop. The icon group, icon and button are
  `shrink-0`: at 320 px the row is full, and the icon used to shrink to
  nothing. Desktop keeps one baseline-aligned row with the pill at the end.
  The GitHub icon's `img` carries `my-0`: `css/prose.css` gives every
  `.prose img` a 2em margin and `not-prose` doesn't undo it. Its text is three short paragraphs in the owner's voice (not README
  copy): links and inline code are styled by `gameproject2_text_class` (the home prose styles neither).
- The gameproject2 (Monolith) section is shown in both modes.
- The section's heading row is a flex row of `home_heading(HOME_GAMEPROJECT2)`
  and a yellow "In development" pill (`gameproject2_badge_class`) pushed to
  the row's right end with `ml-auto`: `bg-yellow-400` like the slider's
  border in the dark theme, `bg-yellow-300` (a shade lighter) in the light
  one, `text-sm md:text-base`. The pill sits beside the h3, not inside it, so
  the id and link are unchanged; `gap-x-12` keeps the hover `#` clear of it
  on narrow rows.
- Slides of the home page's gameproject2 slider go in `gameproject2_slides[]`
  (`kind` `SLIDE_IMAGE` or `SLIDE_VIDEO`, `path` under `assets/` or an
  absolute `https://` URL, `alt`: the img alt or the video's aria-label,
  optional video `poster` with the same path rules; `slide_src()` resolves
  them), in display order. The first slide is the Monolith demo video served
  from `https://assets.notfound404.dev/`, with no poster (the box stays pitch black until a frame loads); the first is shown
  before JS runs. Each slide fills the 16:9 box with `object-cover`, so use
  16:9 media. Images are formatted with `format_string()` (void-tag bug,
  see the `htmc-c-rules` skill). Slides switch at once, with no fade: hidden ones are
  `invisible` (out of the accessibility tree); a `<noscript>` rule hides them, and the arrows carry
  `hidden` until the script removes it. With one slide there are no arrows
  and no status, but the script is still inlined.
- Arrows: the slider region (`data-gameproject2-slider`) holds the yellow
  frame (`gameproject2_border_class`, now built in `gameproject2_slider()`)
  and an arrow strip after it. On phones the arrows sit centred in that
  fixed `h-14` strip under the frame, outside it (over the picture they hid
  too much of it); from `md` the strip is `md:contents` and the arrows are
  `md:absolute` over the frame's left and right edges
  (`md:left/right-[calc(0.5rem+3px)]`, the 3px being the frame). The strip's height is
  fixed so revealing the arrows never shifts the layout.
- Slider videos are the exception to the video rule above: no `autoplay`,
  `preload="metadata"` and an optional `poster`; the slider box is `bg-black`,
  so a video without one is black until a frame loads. `js/gameproject2-slider.js` plays
  (looping) only the shown slide's video, and only while the slider is at
  least 25% on screen (IntersectionObserver); without JS the poster (or black) shows.
- The slider's script and assets are listed in the file table of the
  `htmc-c-rules` skill.
