---
status: 'accepted'
date: 2026-12-11
decision-makers: [yutin1987, MrOrz]
---

# Draw article og:images in `ingress` with satori + resvg-wasm

## Context and Problem Statement

When someone shares `/article/:id` on LINE or Facebook, the preview should show the message and
what editors replied, not a generic site image. [#210](https://github.com/cofacts/ai/pull/210)
(Track 2, [#184](https://github.com/cofacts/ai/issues/184)) adds `/article/:id/og.png`: a
1200×630 PNG card drawn on request from the article's data, served by the frontend/BFF
(`ingress` container).

So `ingress` now renders images. That adds a rendering library, about 25 MB of fonts and a build
plugin to its bundle, and a route that a crawler can call for any article id. This record covers
four questions: how to draw the PNG, how to ship the fonts, how to cache the card without a CDN,
and whose identity to use when asking rumors-api.

## Decision Drivers

- The build bundles the server into `.output`, and the Docker runtime stage copies only
  `.output`. Whatever draws the card has to live in there, or the `Dockerfile` and Nitro config
  have to change.
- A reported message can hold any character: traditional and simplified Chinese (video and audio
  transcripts are often simplified), Latin, Cyrillic, emoji.
- Crawlers fetch the image once and keep it. A card that changes (a new reply, a new report) has
  to reach them, and a card that failed partway must not stick for long.
- There is no CDN in front of Cloud Run (PR previews, dev.cofacts.ai). Production runs on GCE.
- The card is public, so it must not change with who asks.

## Considered Options

Rendering:

1. satori (JSX → SVG) + resvg as WebAssembly (`@resvg/resvg-wasm`), inside `ingress`
2. satori + the native `@resvg/resvg-js`, inside `ingress`
3. A headless browser that screenshots an HTML card
4. A separate image service

Fonts:

1. Whole Noto Sans TC (Regular, Bold) + Noto Sans SC Regular, bundled as base64
2. Subsets of those fonts
3. Download the fonts at runtime

Caching: a versioned `?v=` URL with long-lived headers, an ETag, and short caching for cards that
might be wrong.

Identity for rumors-api: the visitor's session, or anonymous.

## Decision Outcome

Chosen: satori + resvg-wasm inside `ingress`; whole fonts bundled through a `?base64` import
plugin; a versioned URL; anonymous rumors-api queries.

- **Rendering:** satori + resvg-wasm is the only option tried that bundles into `.output` with no
  change to Nitro or the `Dockerfile`, and it is fast enough (below).
- **Fonts:** whole fonts, because any character can show up, and a missing glyph is drawn as □.
  Noto Sans TC sets the card. Noto Sans SC Regular is only a fallback: satori draws each
  character in the first font that has it, so TC keeps its own forms and SC fills in only the
  simplified characters TC lacks. Only Regular, because only the message text (set at 400) can
  hold them. Emoji and format characters (`\p{Cf}`, such as U+200B) are removed from the text by
  `cardMessageText()` instead of adding an emoji font.
- **Bundling:** `base64Import()` in `vite.config.ts` turns `import x from './file?base64'` into
  the file's bytes as a base64 string. The fonts and resvg's wasm then ship inside the server
  bundle with no Nitro asset config and nothing read from disk. Vite's own `?inline` doesn't take
  `.wasm`. `og.png` imports them with `import()`, so they load on the first card, not with every
  page.
- **Caching:** the page's `og:image` is `og.png?v=<ogImageVersion>`, a hash of everything the card
  shows (status, each reply type's count, report count) plus `OG_CARD_LAYOUT`.

  | Request                              | Response                                                |
  | ------------------------------------ | ------------------------------------------------------- |
  | `?v=` matches the current version    | `public, max-age=31536000, immutable`, `ETag` = version |
  | no `?v=`, or an old one              | `public, max-age=3600, stale-while-revalidate=86400`    |
  | `If-None-Match` matches              | `304`, no render                                        |
  | the image message's thumbnail failed | the card without it, `max-age=3600`, no `ETag`          |
  | unknown article                      | `404`, `public, max-age=300`                            |
  | rumors-api fails                     | `503`, `no-store`                                       |

  When a reply or report comes in, the page links a new URL, so crawlers fetch a new card instead
  of keeping the old one for a year.

- **Identity:** anonymous (the `anonymous` option of `cofactsExec`). The card is cached publicly,
  so it must show what a logged-out visitor sees. A logged-in editor sharing a link must not
  produce a card that depends on their session.

### Consequences

- Good, because the card is self-contained in `ingress`: no new service, sidecar, network call
  for fonts, or deploy change.
- Good, because a crawler gets the card for the article's current state, and a cached card stays
  valid until something on it changes.
- Bad, because the server bundle grows by about 25 MB of fonts (≈ 33 MB as base64) plus the wasm,
  and the image grows with it.
- Bad, because the first card on an instance is slow. Locally, on the built server, it took about
  0.7 s (loading fonts and wasm), later ones 0.1–0.3 s including the rumors-api request. On the
  PR preview (Cloud Run, `minScale: 0`), the first `og.png` after a cold start took 31 s, and
  0.35–0.6 s once warm. A crawler that gives up on a cold instance shares the link without an
  image.
- Bad, because rendering costs memory: locally the server's RSS was about 360 MB after rendering,
  before Noto Sans SC was added. On Cloud Run `ingress` has 1 GiB, and a container over its limit
  takes down the whole instance, including chats in progress. Production runs on GCE, so this
  mainly concerns staging and previews; watch memory there after deploy.
- Bad, because there is no CDN: every crawler that hasn't seen a card renders it once. If that
  becomes a cost, put Cloud CDN (behind a load balancer) or the production host's cache in front.
- Neutral, because `OG_CARD_LAYOUT` must be bumped whenever the card's layout changes, or crawlers
  keep the old image for a year under an unchanged URL.

## Confirmation

- `src/routes/article.$id/__tests__/og-image.test.ts` covers the cache headers, 304, 404, 503,
  BLOCKED, the anonymous query and a failed thumbnail.
- `src/routes/article.$id/__tests__/lib.test.ts` checks that `ogImageVersion` changes with each
  reply type's count.
- `src/server/__tests__/ogFonts.test.tsx` checks that simplified characters are drawn with the SC
  fallback.
- `pnpm build` fails if the fonts or wasm can't be bundled.

## Pros and Cons of the Options

### Rendering

- **satori + resvg-wasm (chosen):** good, because both are pure JS/wasm and bundle into
  `.output`. Good, because satori takes JSX with flexbox, so the card is written like a
  component. Bad, because satori supports only a subset of CSS and needs every font passed in;
  it draws a character it has no font for as □. Bad, because wasm is slower than native, but
  0.35–0.6 s per warm card is fine for an image a crawler fetches once per version.
- **satori + native `@resvg/resvg-js`:** tried first. Nitro bundles the server into `.output`
  and can't bundle its per-platform `.node` addon, so the build broke. It could work by telling
  Nitro to leave the package external and copying it into the runtime image (builder and runtime
  are both `node:22-alpine`, so the platform matches), but that adds Nitro and `Dockerfile`
  config for a speed-up the card doesn't need. Not pursued.
- **Headless browser:** not tried. It would render full CSS and use system fonts, but Chromium in
  `ingress` costs far more memory and image size than satori. `url-resolver` already avoids
  running a browser in its container for that reason (see
  [url-resolver sidecar](20260828-url-resolver-sidecar-browser-backend.md)).
- **Separate image service:** not tried. It would keep fonts and rendering out of `ingress`, but
  adds a service to deploy and a network hop, for one route.

### Fonts

- **Whole fonts, bundled (chosen):** good, because any character in the fonts is drawn, and
  nothing is fetched at runtime. Bad, because of the bundle size and memory above.
- **Subsets:** not tried. They'd be much smaller, but a subset can't know which characters a
  future message holds; anything outside it becomes □. Per-request subsetting needs the whole
  font anyway.
- **Runtime download:** not tried. It keeps the bundle small, but adds a network dependency and
  latency to the first card on each instance, and still holds the fonts in memory.

### Identity

- **Visitor's session:** bad, because a publicly cached card could then differ by who rendered it
  first.
- **Anonymous (chosen):** good, because the card shows only what anyone can see.

## More Information

- [#210](https://github.com/cofacts/ai/pull/210): the PR and its review, including the cold
  start and memory measurements and the simplified-Chinese fallback.
- Code: `src/routes/article.$id/og[.]png.ts`, `src/server/og/` (`articleCard.server.tsx`,
  `fonts.server.ts`, `resvg.server.ts`), `base64Import()` in `vite.config.ts`.
- Revisit if share-preview traffic makes rendering a cost (add a CDN), if `ingress` memory gets
  close to its limit (move rendering out, or subset the fonts), or if the card needs CSS satori
  can't draw.
