import { defineConfig } from '@lingui/cli'
import { formatter } from '@lingui/format-po'

/**
 * kb Phase 3 §2.5: English source text is the message id, and the catalogs are gettext `.po`
 * files, so rumors-site's existing translations carry over. `pnpm i18n:extract` adds new
 * strings to every catalog; translators fill in zh-TW and ja.
 */
export default defineConfig({
  sourceLocale: 'en',
  locales: ['en', 'zh-TW', 'ja'],
  fallbackLocales: { default: 'en' },
  catalogs: [
    {
      path: '<rootDir>/src/locales/{locale}',
      include: ['<rootDir>/src'],
      exclude: ['**/node_modules/**', '**/*.stories.tsx', '**/__tests__/**'],
    },
  ],
  format: formatter({ lineNumbers: false }),
})
