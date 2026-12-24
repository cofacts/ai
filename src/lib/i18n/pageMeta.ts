import { getI18n } from './i18n'
import type { MessageDescriptor } from '@lingui/core'
import type { Locale } from './locale'

/**
 * A page's `<title>` and description in the UI language. Call it from the route loader: head()
 * can't use the React i18n context.
 */
export async function getPageMeta(
  locale: Locale,
  { title, description }: Record<'title' | 'description', MessageDescriptor>,
) {
  const i18n = await getI18n(locale)
  // 真的假的 is the zh-TW name only.
  const siteName = locale === 'zh-TW' ? 'Cofacts 真的假的' : 'Cofacts'
  return [
    { title: `${i18n._(title)} | ${siteName}` },
    { name: 'description', content: i18n._(description) },
  ]
}
