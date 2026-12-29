import { msg } from '@lingui/core/macro'
import type { Locale } from '@/lib/i18n/locale'
import { getPageMeta } from '@/lib/i18n/pageMeta'

/** The draft ids of the /report form's two fields; /report/check clears them. */
export const URL_DRAFT = 'report.url'
export const REASON_DRAFT = 'report.reason'

/** The loader of every /report page: they share one title and description, for head(). */
export const loadReportMeta = async ({
  context,
}: {
  context: { locale: Locale }
}) => ({
  meta: await getPageMeta(context.locale, {
    title: msg`Report a suspicious message`,
    description: msg`Paste the link to a message going around to see whether someone has reported it and whether it has a fact-check reply, or ask everyone to look into it.`,
  }),
})
