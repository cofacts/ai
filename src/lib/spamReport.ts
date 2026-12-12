/**
 * The Google Form that reports a user's content as abuse, prefilled the way rumors-site does:
 * the author, the reported item and the page it was seen on go into one JSON field, and the
 * item type into another.
 */
export type SpamReportItemType = 'articleReplyFeedback'

export function getSpamReportUrl({
  userId,
  itemType,
  itemId,
  url,
}: {
  userId: string
  itemType: SpamReportItemType
  itemId: string
  url: string
}) {
  const payload = JSON.stringify({ userId, itemId, url })
  return `https://docs.google.com/forms/d/e/1FAIpQLSf7d8xCAz682vR3WLRVTxqqbWiFXLd6ShZpOnsXXTmAbPFcUA/viewform?usp=pp_url&entry.1302713624=${encodeURIComponent(payload)}&entry.511781180=${itemType}`
}
