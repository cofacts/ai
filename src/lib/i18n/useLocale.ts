import { useLingui } from '@lingui/react'

import { DEFAULT_LOCALE, isLocale } from './locale'
import type { Locale } from './locale'

/** The UI language of the I18nProvider above, for formatting dates and numbers. */
export function useLocale(): Locale {
  const { i18n } = useLingui()
  return isLocale(i18n.locale) ? i18n.locale : DEFAULT_LOCALE
}
