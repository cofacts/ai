import { getI18n } from './i18n'
import type { MessageDescriptor } from '@lingui/core'
import type { Locale } from './locale'

/** The site's name in page titles; 真的假的 is the zh-TW name only. */
export const getSiteName = (locale: Locale) =>
  locale === 'zh-TW' ? 'Cofacts 真的假的' : 'Cofacts'

/**
 * A page's `<title>` and description in the UI language. Call it from the route loader: head()
 * can't use the React i18n context.
 */
export async function getPageMeta(
  locale: Locale,
  { title, description }: Record<'title' | 'description', MessageDescriptor>,
) {
  const i18n = await getI18n(locale)
  return [
    { title: `${i18n._(title)} | ${getSiteName(locale)}` },
    { name: 'description', content: i18n._(description) },
  ]
}
