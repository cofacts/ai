// Shared by the article page and its -components: the section anchors of
// /article/:id (Phase 3 design doc §2.4), so links into the page keep working.

export const ARTICLE_SECTION_IDS = {
  replies: 'replies',
  aiAnalysis: 'ai-analysis',
  similar: 'similar',
  original: 'original',
} as const

/** The anchor of one fact-check reply: /article/:id#reply-:replyId. */
export function replyAnchorId(replyId: string) {
  return `reply-${replyId}`
}

export type QuickNavItem = {
  id: string
  label: string
  /**
   * Listed only in the mobile row. On desktop the section sits in the right
   * column (Penpot MessagePage-1440), so 快速索引 leaves it out.
   */
  mobileOnly?: boolean
}

/**
 * The 本頁索引 entries, in page order (Penpot MessagePage-1440 /
 * MessagePage-原始訊息). AI 自動分析 is shown only while the article has no
 * fact-check reply, so its entry comes and goes with it.
 */
export function getQuickNavItems({
  replyCount,
}: {
  replyCount: number
}): Array<QuickNavItem> {
  return [
    { id: ARTICLE_SECTION_IDS.original, label: '原始訊息' },
    { id: ARTICLE_SECTION_IDS.replies, label: `查核回應 (${replyCount})` },
    ...(replyCount === 0
      ? [{ id: ARTICLE_SECTION_IDS.aiAnalysis, label: 'AI 自動分析' }]
      : []),
    {
      id: ARTICLE_SECTION_IDS.similar,
      label: '相似可疑訊息與組合',
      mobileOnly: true,
    },
  ]
}

export type CategoryVotes = {
  positiveFeedbackCount?: number | null
  negativeFeedbackCount?: number | null
}

/**
 * More people disagree with the category than agree: rumors-site still lists it,
 * struck through.
 */
export function isCategoryDisputed({
  positiveFeedbackCount,
  negativeFeedbackCount,
}: CategoryVotes) {
  return (negativeFeedbackCount ?? 0) > (positiveFeedbackCount ?? 0)
}

/** Agree / disagree shares in whole percent, or null when nobody has voted. */
export function categoryVoteShares({
  positiveFeedbackCount,
  negativeFeedbackCount,
}: CategoryVotes): { agree: number; disagree: number } | null {
  const agree = positiveFeedbackCount ?? 0
  const disagree = negativeFeedbackCount ?? 0
  const total = agree + disagree
  if (total === 0) return null
  return {
    agree: Math.floor((agree / total) * 100),
    disagree: Math.floor((disagree / total) * 100),
  }
}

/**
 * How long a 補充 must be before 送出 works, in characters (rumors-site's
 * CreateReplyRequestForm), so it says more than 「這是假的」.
 */
export const MIN_REPLY_REQUEST_REASON_LENGTH = 80

export type ReplyRequestSummary = {
  reason?: string | null
  positiveFeedbackCount?: number | null
  negativeFeedbackCount?: number | null
  user?: { id: string } | null
}

/**
 * The 網友補充 the page lists, in rumors-api's order: only those with a reason.
 * A logged-out visitor sees only those with more 有幫助 than 沒幫助, so spam
 * and abuse that nobody vetted stay hidden from the public (rumors-site).
 */
export function visibleReplyRequests<T extends ReplyRequestSummary>(
  replyRequests: ReadonlyArray<T | null> | null | undefined,
  { loggedIn }: { loggedIn: boolean },
): Array<T> {
  return (replyRequests ?? []).filter(
    (request): request is T =>
      !!request?.reason?.trim() &&
      (loggedIn ||
        (request.positiveFeedbackCount ?? 0) -
          (request.negativeFeedbackCount ?? 0) >
          0),
  )
}

/** The viewer's own 補充, which the form edits; undefined when logged out or without one. */
export function findOwnReplyRequest<T extends ReplyRequestSummary>(
  replyRequests: ReadonlyArray<T>,
  userId: string | null | undefined,
): T | undefined {
  if (!userId) return undefined
  return replyRequests.find((request) => request.user?.id === userId)
}
