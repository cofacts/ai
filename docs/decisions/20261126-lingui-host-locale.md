---
status: 'accepted'
date: 2026-11-26
decision-makers: [klhq]
consulted: [MrOrz]
informed:
---

# UI text through lingui, with the language picked by the host

## Context and Problem Statement

The kb design doc
[Phase 3 網站遷移與前端架構](https://github.com/cofacts/kb/blob/main/src/technical-design/cofacts.ai/Phase%203%20網站遷移與前端架構.md)
§2.5 settles the direction: `@lingui/react`, English source text as the key, gettext `.po`
catalogs reused from rumors-site, and the language decided by the host (`cofacts.tw`,
`en.cofacts.tw`, `ja.cofacts.tw`) with no locale prefix in the URL. It leaves the setup to
Track 0. Until now cofacts/ai had none of it: every UI string, and the date formatting in
`src/lib/timeAgo.ts`, was hard-coded zh-TW.

Track 4's acceptance criteria include "各語系 host 顯示正確內容", and every page written in the
meantime adds more hard-coded Chinese to convert later. This record covers how the setup is
built: which Lingui build, where the locale comes from, and how SSR keeps languages apart.

Scope: frontend only (`lingui.config.ts`, `vite.config.ts`, `src/lib/i18n/`, `src/locales/`,
`src/routes/__root.tsx`, `.storybook/preview.tsx`). Proposed in
[#186](https://github.com/cofacts/ai/issues/186#issuecomment-7170501431) and agreed with MrOrz at
the 2026-12-01 meeting.

## Decision Drivers

- SSR serves requests in different languages concurrently from one Node process, so no request
  may change state another request reads.
- rumors-site's `zh_TW.po` and `ja.po` should carry over without retranslating.
- Client navigation should not need a server round trip to know the language.
- Tests and Storybook stories that look for Chinese text should keep working.

## Considered Options

Macro transform:

- Lingui 6 `@lingui/vite-plugin` with `macroTransform: true`
- `@lingui/babel-plugin-lingui-macro` through `@vitejs/plugin-react`'s Babel option

Message ids:

- English source text as the id (Lingui's default generated ids)
- Explicit ids (`<Trans id="reply.share">`)

I18n instance for SSR:

- One instance per locale, created on first use and kept
- The global `i18n`, activated per request
- A new `setupI18n` per request

Where the root route gets the locale and catalog:

- `beforeLoad` returns the locale; the component reads the cached instance with React `use()`
- `beforeLoad` returns the I18n instance in route context
- The root loader returns the compiled messages

## Decision Outcome

Chosen options:

- **Lingui 6 with the Vite plugin's native macro transform.** It compiles `.po` files on import,
  so there is no `lingui compile` step and no Babel plugin. The same plugin is added to the
  Storybook test project in `vite.config.ts`.
- **English source text as the message id.** It is what rumors-site's ttag catalogs use, so a
  string rumors-site already has keeps its msgid and its ja translation.
- **One I18n instance per locale.** An instance only ever holds its own locale and is never
  re-activated, so two requests in different languages can't interfere. Components translate
  with `useLingui()` from `@lingui/react/macro`, never the global `t`.
- **`beforeLoad` returns the locale only.** TanStack Start serializes route context for the
  browser, and an I18n instance holds functions, so it can't go there. `beforeLoad` awaits
  `getI18n(locale)` to load the catalog before the first render, and `RootDocument` reads the
  cached promise with `use()`. The locale comes from `getLocale()`, an isomorphic function: the
  server reads `X-Forwarded-Host` then `Host`, the browser reads `location.hostname`.

### Consequences

- Good, because adding a language is a host prefix in `src/lib/i18n/locale.ts`, an entry in
  `lingui.config.ts` and a catalog import in `src/lib/i18n/i18n.ts`.
- Good, because each catalog is its own chunk: a page downloads only its language.
- Good, because `pnpm i18n:validate` fails CI when a zh-TW or ja translation is missing, so a
  plural can't fall back to English (Japanese has only the `other` form: 「Used 1 times」).
- Bad, because the macros need the transform everywhere code runs: the app, the Vitest projects
  and Storybook. A new build entry point must add `lingui({ macroTransform: true })`.
- Bad, because module-level text has to be a `msg` descriptor translated at render, which is
  easy to forget; the global `t` would compile but read the wrong instance during SSR.
- Neutral, because `localhost` serves zh-TW. Chromium resolves `en.localhost` and
  `ja.localhost` to the same machine, so they show the other languages locally.

## Confirmation

- `src/lib/i18n/__tests__/locale.test.ts` covers the host → locale mapping.
- `src/lib/i18n/__tests__/catalogs.test.tsx` renders components in all three locales.
- Every Storybook story renders through the same `getI18n` and `I18nProvider` (zh-TW by
  default), so `pnpm test` exercises the catalogs.
- Checked by hand: SSR returns `<html lang="zh-TW|en|ja">` for `localhost`, `en.localhost` and
  `ja.localhost`, and `X-Forwarded-Host: en.cofacts.tw` gives `en`; the pages hydrate without
  console errors.

## Pros and Cons of the Options

### The global `i18n`, activated per request

- Good, because it is what most Lingui examples show.
- Bad, because `activate()` changes state shared by every request in the process. Two
  concurrent requests in different languages can render with the wrong catalog.

### A new `setupI18n` per request

- Good, because nothing is shared.
- Bad, because it rebuilds the instance and reloads messages on every request for no gain:
  catalogs don't change while the server runs.

### Explicit ids

- Good, because ids survive wording changes.
- Bad, because rumors-site's catalogs are keyed by English text, so every carried-over string
  would need a new id and a hand-copied translation.

### The root loader returns the compiled messages

- Bad, because loader data is serialized into the HTML, which would ship the whole catalog
  twice: once inline and once as the JS chunk.

## More Information

- How to write UI text: `.agents/skills/cofacts-frontend/references/i18n.md`.
- Lingui references: [Vite plugin](https://lingui.dev/ref/vite-plugin),
  [macros](https://lingui.dev/ref/macro) (the `useLingui` note on SSR).
- Not done here: `hreflang` alternate links between the language hosts, and switching language
  by sending the user to the other host (§2.5). Both belong with the footer's language select.
