import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { playwright } from '@vitest/browser-playwright'
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { lingui } from '@lingui/vite-plugin'
import { nitro } from 'nitro/vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { ReactNode } from 'react'
import type { Plugin } from 'vite'

// Vitest runs without the Start plugins. Start's compiler replaces every
// `createServerFn(...).handler(fn)` with an RPC stub and drops `fn`, so a route's
// server functions could not be tested; without it, tests mock `createServerFn`
// (src/test/createServerFnMock.ts) and call validator + handler directly.
const isVitest = !!process.env.VITEST

/**
 * `import data from './file?base64'` gives the file's bytes as a base64 string, so a
 * binary the server reads (the og.png fonts, resvg's wasm) ships inside the server
 * bundle: no Nitro asset config and nothing to read from disk at runtime. Vite's own
 * `?inline` doesn't take .wasm.
 */
function base64Import(): Plugin {
  const SUFFIX = '?base64'
  return {
    name: 'cofacts:base64-import',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!source.endsWith(SUFFIX)) return null
      const resolved = await this.resolve(
        source.slice(0, -SUFFIX.length),
        importer,
        {
          skipSelf: true,
        },
      )
      return resolved && `${resolved.id}${SUFFIX}`
    },
    load(id) {
      if (!id.endsWith(SUFFIX)) return null
      const file = id.slice(0, -SUFFIX.length)
      this.addWatchFile(file)
      return `export default ${JSON.stringify(fs.readFileSync(file).toString('base64'))}`
    },
  }
}

/**
 * `import html from './file.md?html'` gives a Markdown file as HTML, converted at build time,
 * so a page made from a Markdown file (/terms from LEGAL.md) ships no Markdown parser and
 * reads nothing from disk at runtime. GitHub Flavored Markdown, as GitHub shows the file.
 * Headings get the ids rumors-site gave them, so links to a section (/terms#二、著作權) keep working.
 */
function markdownHtmlImport(): Plugin {
  const SUFFIX = '.md?html'
  const headingId = (text: string) =>
    text
      .toLowerCase()
      .trim()
      .replace(
        /[\u2000-\u206F\u2E00-\u2E7F\\'!"#$%&()*+,./:;<=>?@[\]^`{|}~]/g,
        '',
      )
      .replace(/\s/g, '-')
  const heading =
    (tag: 'h1' | 'h2') =>
    ({ children }: { children?: ReactNode }) =>
      createElement(tag, { id: headingId(String(children)) }, children)
  return {
    name: 'cofacts:markdown-html-import',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!source.endsWith(SUFFIX)) return null
      const resolved = await this.resolve(
        source.slice(0, -'?html'.length),
        importer,
        {
          skipSelf: true,
        },
      )
      return resolved && `${resolved.id}?html`
    },
    load(id) {
      if (!id.endsWith(SUFFIX)) return null
      const file = id.slice(0, -'?html'.length)
      this.addWatchFile(file)
      const html = renderToStaticMarkup(
        createElement(
          Markdown,
          {
            remarkPlugins: [remarkGfm],
            components: { h1: heading('h1'), h2: heading('h2') },
          },
          fs.readFileSync(file, 'utf8'),
        ),
      )
      return `export default ${JSON.stringify(html)}`
    },
  }
}

const config = defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [
    base64Import(),
    markdownHtmlImport(),
    !isVitest && devtools(),
    !isVitest && nitro(),
    tailwindcss(),
    !isVitest &&
      tanstackStart({
        router: {
          routeFileIgnorePattern: '__tests__',
        },
      }),
    viteReact(),
    // Compiles the `.po` catalogs on import and transforms the Lingui macros (no Babel plugin).
    lingui({ macroTransform: true }),
  ],
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', setupFiles: ['./vitest.setup.ts'] },
      },
      // Every story renders in Chromium and runs its play function; a story that throws or a
      // play function whose expect() fails is a failing test.
      {
        // Shares the root plugins, which under Vitest are only Tailwind, React and Lingui (see isVitest).
        extends: true,
        plugins: [
          storybookTest({
            configDir: path.join(
              path.dirname(fileURLToPath(import.meta.url)),
              '.storybook',
            ),
          }),
        ],
        test: {
          name: 'storybook',
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
    // Enabled with `pnpm test --coverage`. cobertura.xml feeds the changed-lines
    // report in CI.
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: [
        // Generated: TanStack Router, graphql-codegen, openapi-typescript, `pnpm tokens`.
        'src/routeTree.gen.ts',
        'src/server/gql/**',
        'src/**/*.d.ts',
        'src/styles/tokens.generated.ts',
        // shadcn primitives, and story files.
        'src/components/ui/**',
        'src/**/*.stories.tsx',
        'src/**/__tests__/**',
        // Router entrypoint.
        'src/router.tsx',
      ],
      reporter: ['text-summary', 'cobertura'],
    },
  },
})

export default config
