// 檢舉 (report abuse), as rumors-site does it: a prefilled Google Form that the
// Cofacts team reviews. rumors-api has no report mutation.
// rumors-site: constants/urls.js getSpamReportUrl, components/ActionMenu/ReportAbuseMenuItem.js.

const SPAM_REPORT_FORM =
  'https://docs.google.com/forms/d/e/1FAIpQLSf7d8xCAz682vR3WLRVTxqqbWiFXLd6ShZpOnsXXTmAbPFcUA/viewform'

/**
 * What is reported. `itemId` is the article ID for `article` and `replyRequest`,
 * the reply ID for `reply`, and `articleId,replyId` for `articleReplyFeedback`.
 */
export type SpamReportItem = {
  itemType: 'article' | 'replyRequest' | 'reply' | 'articleReplyFeedback'
  itemId: string
  /** The author of the reported item. */
  userId: string
}

/** The prefilled form for one item, opened in a new tab. `pageUrl` is the page it was reported from. */
export function getSpamReportUrl({
  itemType,
  itemId,
  userId,
  pageUrl,
}: SpamReportItem & { pageUrl: string }) {
  const url = new URL(SPAM_REPORT_FORM)
  url.searchParams.set('usp', 'pp_url')
  url.searchParams.set(
    'entry.1302713624',
    JSON.stringify({ userId, itemId, url: pageUrl }),
  )
  url.searchParams.set('entry.511781180', itemType)
  return url.toString()
}

/** Anyone logged in can report someone else's item, never their own (rumors-site useCanReportAbuse). */
export function canReportAbuse(
  viewerId: string | null | undefined,
  authorId: string | null | undefined,
) {
  return !!viewerId && viewerId !== authorId
}
