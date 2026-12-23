import type { Locale } from '@/lib/i18n/locale'
import { LOCALES } from '@/lib/i18n/locale'

const files = import.meta.glob<string>('../-images/*/*.webp', {
  eager: true,
  import: 'default',
})

/** The screenshot of this name in each language: -images/<locale>/<name>.webp. */
export function screenshot(name: string): Record<Locale, string> {
  return Object.fromEntries(
    LOCALES.map((locale) => [
      locale,
      files[`../-images/${locale}/${name}.webp`],
    ]),
  ) as Record<Locale, string>
}
