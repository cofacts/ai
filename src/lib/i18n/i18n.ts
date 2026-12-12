import { setupI18n } from '@lingui/core'
import type { I18n, Messages } from '@lingui/core'
import type { Locale } from './locale'

/**
 * One I18n instance per locale, created on first use and kept. An instance only ever holds its
 * own locale, so concurrent SSR requests in different languages never switch a shared instance
 * (the global `i18n` from @lingui/core would). Components get it from <I18nProvider> and
 * translate with `useLingui()` from `@lingui/react/macro`, never the global `t` macro.
 */
const instances = new Map<Locale, Promise<I18n>>()

// The Vite plugin compiles a .po file when it is imported; each locale is its own chunk.
const catalogs: Record<Locale, () => Promise<{ messages: Messages }>> = {
  'zh-TW': () => import('../../locales/zh-TW.po'),
  en: () => import('../../locales/en.po'),
  ja: () => import('../../locales/ja.po'),
}

export function getI18n(locale: Locale): Promise<I18n> {
  let instance = instances.get(locale)
  if (!instance) {
    instance = catalogs[locale]().then(({ messages }) =>
      setupI18n({ locale, messages: { [locale]: messages } }),
    )
    instances.set(locale, instance)
  }
  return instance
}
