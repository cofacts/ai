---
name: cofacts-frontend
description: >
  Cofacts frontend work in this repo — any change to src/**/*.tsx, src/**/*.css, *.stories.tsx,
  design tokens (design/tokens.json, src/styles/), route data loading, or implementing a screen from
  a design sketch (a Penpot board, a screenshot or another draft). Use it whenever building or
  restyling UI, porting a rumors-site page, adding a route or server function, or reviewing a UI PR,
  so the result matches Storybook, the Cofacts accessibility guide, and the data-layer rules.
---

# Cofacts frontend

The design system lives in code. `design/tokens.json` holds the tokens, Storybook is the
reference for components, and the PR preview is the reference for pages. The designer settles a
design there, on Storybook or the preview, together with the **Cofacts 無障礙與前端實作指南**
(accessibility guide). New designs start as sketches in any tool (a Penpot board, a Claude design
draft, an annotated screenshot) attached to the issue or PR. A sketch is for discussion; where it
and Storybook or the preview disagree, Storybook or the preview wins. The Penpot file
**Cofacts-2026** holds the original drafts and is no longer kept in step with the code. The full
design rationale is in the kb doc
[Phase 3 網站遷移與前端架構](https://github.com/cofacts/kb/blob/main/src/technical-design/cofacts.ai/Phase%203%20網站遷移與前端架構.md);
this skill is the current, executable form of it.

## References (read the one you need)

| File                                                       | Read it when                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| [references/mapping-rules.md](references/mapping-rules.md) | Turning a Penpot sketch (MCP) into Tailwind classes and component props. |
| [references/penpot-mcp.md](references/penpot-mcp.md)       | Reading a Penpot sketch with the MCP: auditing a board, known pitfalls.  |
| [references/a11y.md](references/a11y.md)                   | Any UI work. Rules R1–R5, focus, interaction specs per component.        |
| [references/structure.md](references/structure.md)         | Deciding where a file goes; component layers; styling rules.             |
| [references/data-layer.md](references/data-layer.md)       | Loading or writing data: server functions, TanStack Query, loaders.      |
| [references/i18n.md](references/i18n.md)                   | Writing any UI text: lingui macros, catalogs, dates by locale.           |

## Hard rules

- **Tokens only.** Color class = any Tailwind color utility + the token name in `design/tokens.json`, unchanged (`surface-raised` →
  `bg-surface-raised`, `text-primary` → `text-text-primary`); typography `type-body-m` → `text-type-body-m`; the full list with each class is in the generated
  `src/styles/tokens.css` (comments name the class), and Storybook's Foundations/Tokens shows them. No arbitrary colors (`[#…]`,
  `style={{ color }}`), no primitive colors (`neutral-900`), no `dark:` variants (tokens flip by
  themselves), no bare font sizes (`text-16`) or `leading-*` / `font-semibold` — use a typography
  class (`text-type-body-m`, `text-type-ui-s-bold`…). Spacing and radius tokens keep their names too:
  `spacing-16` → `p-spacing-16`, `RADIUS-5` → `rounded-radius-5`. Bare numbers (`w-343`, `p-16`) don't exist,
  except 0 (`p-0`, `inset-0`); use a token or an arbitrary value (`w-[343px]`).
- **Brand yellow is a background, never text** (R2). `bg-surface-accent` pairs with `text-text-on-accent`.
  Besides logos, one exception: `icon-brand` on a pressed control's solid icon, only alongside an
  outline → solid change or a `border-strong` border, and `aria-pressed` (see R2).
- **Pair by name** (R4): `bg-surface-dark` → `text-text-on-dark`, `bg-surface-secondary` → `text-text-on-secondary`,
  `bg-surface-inverse` → `text-text-inverse`. A name that doesn't match is a bug.
- **Disabled = default look + `opacity-50`**, plus `disabled` or `aria-disabled="true"` (R5).
- **Focus is global.** Never add `focus-visible:ring-*` or per-component focus styles. Put
  `data-surface="dark"` on fixed-dark containers. The exceptions are text fields (a 2px
  `border-strong` outline inside the box: `textFieldFocusClassName`) and Select options (yellow
  background); see `references/a11y.md`.
- **Merge classes with `cn()`** (`@/lib/utils`), which knows the token names. Variants use cva.
- **Components don't fetch data.** Shared components and `-components/` take typed props; only
  route components call query hooks. See `references/data-layer.md`.
- **No GraphQL in the browser.** `createServerFn` handlers call `cofactsExec`; `*.server` imports
  only inside handlers; loaders only call server functions. Treat an import-protection warning
  in dev as an error.
- **UI text goes through lingui.** Write the English msgid with `t` from `useLingui()` (`Trans`
  only when the message has markup inside, `Plural` for counts), and fill in its zh-TW and ja
  translations; never hard-code Chinese in a component. Chinese copy in sketches and in these
  references is the zh-TW translation. See `references/i18n.md`.

## Workflow

1. **Intake.** Find the design: the stories of the components involved, and the sketch on the
   issue or PR, if there is one. For a Penpot board, audit it with the snippet in
   `references/penpot-mcp.md`: component instances, token bindings, R4 pairs, the board's 開發
   Note. Report the plan and any design questions before coding.
2. **Reuse.** Check `src/components/` and its stories first. Missing ui/shared components are
   built first, each with a story. A component used by one route goes in that route's
   `-components/`; move it to `src/components/` when a second place needs it.
3. **Build.** Map a Penpot sketch to classes with `references/mapping-rules.md`. Data per
   `references/data-layer.md`.
4. **Stories.** Components only: one story per variant; callbacks use `fn()`. Pages get no
   stories: every state the page can be in must still be implemented, and is reviewed on the PR
   preview. A new story gets no `parameters.penpot`. Older stories keep theirs as history until
   the component changes away from its Penpot component; then remove its `parameters.penpot` and
   the Penpot name in its comments in the same PR.
   Put a component's interaction and a11y checks (accessible names, what a click or key does) in
   the story's `play` function: `pnpm test` renders every story in Chromium and fails on a story
   that throws or a `play` whose `expect` fails.
5. **Verify** (all required):
   - `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm tokens:check`,
     `pnpm i18n:validate`, `pnpm build`
   - Components in Storybook, pages on the PR preview: 375 and 1440, in light **and** dark,
     compared with the sketch when there is one (Penpot `export_shape` for a Penpot board).
     The `verify-preview` skill covers getting onto the preview and posting the results
   - keyboard walk-through; the checklist in `references/a11y.md`
6. **PR.** Include the preview link (plus the Storybook link when components changed), the
   sketch link if there is one, where the result differs from the sketch, so the designer can
   confirm it on the preview, and the a11y checklist.

## Changing tokens

`design/tokens.json` is the only source of tokens. The designer decides token values. To
update, edit `design/tokens.json` directly, run `pnpm tokens`, and commit all outputs. CI runs
`pnpm tokens:check`. Never export tokens from Penpot: its tokens are no longer kept in step, and
an export would undo the edits made since.
