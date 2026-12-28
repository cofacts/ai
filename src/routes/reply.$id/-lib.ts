// Shared by /reply/:id and its tests: which messages the page lists, and its <head>.

import { countCitations } from '@/lib/citations'
import { summarizeText } from '@/lib/summarizeText'

export type ReplyUsage = {
  articleId: string
  status: string
  createdAt?: string | null
}

/**
 * The messages that use a reply, as rumors-site's reply page lists them:
 *
 * - `original`: the first message the reply was added to, NORMAL or DELETED. The page shows the
 *   reply as it is on that message (its votes, its author, deleting and restoring it).
 * - `others`: the other messages that use it, NORMAL only, newest first.
 *
 * BLOCKED links are left out. When every link is BLOCKED there is no `original`, and the page
 * shows only the reply text, to logged-in users.
 */
export function splitReplyUsages<T extends ReplyUsage>(
  usages: ReadonlyArray<T>,
): { original: T | undefined; others: Array<T> } {
  const listed = usages.filter(
    (usage) => usage.status === 'NORMAL' || usage.status === 'DELETED',
  )
  const original = listed.reduce<T | undefined>(
    (earliest, usage) =>
      !earliest || (usage.createdAt ?? '') < (earliest.createdAt ?? '')
        ? usage
        : earliest,
    undefined,
  )
  const others = listed
    .filter(
      (usage) =>
        usage.status === 'NORMAL' && usage.articleId !== original?.articleId,
    )
    .sort((a, b) => ((a.createdAt ?? '') < (b.createdAt ?? '') ? 1 : -1))
  return { original, others }
}

/**
 * A reply on no message anyone may see: its own page shows it to logged-in users only. One that
 * its author deleted is not hidden, so this is not the same as being used 0 times.
 */
export const isOnBlockedOnly = (usages: ReadonlyArray<{ status: string }>) =>
  usages.every((usage) => usage.status === 'BLOCKED')

/**
 * The list may be short: rumors-api returns at most 10 links of a reply (see `countCitations`),
 * so a reply used on more messages lists only some of them.
 */
export function isUsageListCapped(usages: ReadonlyArray<{ status: string }>) {
  return countCitations(usages).citationCountCapped
}

const TITLE_LENGTH = 60
const DESCRIPTION_LENGTH = 160

/**
 * The <head> of /reply/:id. A reply whose every link is BLOCKED (`hidden`) keeps its text out of
 * the head and out of search engines, as rumors-site does.
 */
export function getReplyHead({
  text,
  url,
  hidden,
  siteName,
}: {
  text: string | null | undefined
  /** Absolute URL of the page, without a hash or query. */
  url: string
  hidden: boolean
  /** The site's name in the UI language (getSiteName). */
  siteName: string
}) {
  if (hidden) {
    return {
      meta: [
        { title: siteName },
        { name: 'robots', content: 'noindex, nofollow' },
      ],
    }
  }
  const title = summarizeText(text, TITLE_LENGTH) || siteName
  const description = summarizeText(text, DESCRIPTION_LENGTH)
  return {
    meta: [
      { title: `${title} | ${siteName}` },
      ...(description ? [{ name: 'description', content: description }] : []),
      { property: 'og:type', content: 'article' },
      { property: 'og:site_name', content: siteName },
      { property: 'og:locale', content: 'zh_TW' },
      { property: 'og:url', content: url },
      { property: 'og:title', content: title },
      ...(description
        ? [{ property: 'og:description', content: description }]
        : []),
    ],
    links: [{ rel: 'canonical', href: url }],
  }
}
