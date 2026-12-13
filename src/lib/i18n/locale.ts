/**
 * The UI languages and the host each one is served on. URLs carry no locale
 * prefix: the host decides, so cofacts.tw/articles and en.cofacts.tw/articles are the same page
 * in two languages.
 */
export const LOCALES = ['zh-TW', 'en', 'ja'] as const
export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = 'zh-TW'

export function isLocale(value: string): value is Locale {
  return (LOCALES as ReadonlyArray<string>).includes(value)
}

/**
 * The first label of the host picks the language: en.cofacts.tw → en, ja.localhost → ja. A
 * staging host carries the same label behind a `dev-` prefix, as in rumors-site's dev-api:
 * dev-en.cofacts.ai → en. Other prefixes are not accepted, so a stray host can't switch language.
 */
const HOST_LABEL = /^(?:dev-)?(en|ja)$/

export function localeFromHost(host: string): Locale {
  const label = host.toLowerCase().split('.')[0] ?? ''
  const language = HOST_LABEL.exec(label)?.[1]
  return language && isLocale(language) ? language : DEFAULT_LOCALE
}
