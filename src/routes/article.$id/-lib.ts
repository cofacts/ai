// Shared by the article page and its -components: the section anchors of
// /article/:id (Phase 3 design doc §2.4), so links into the page keep working.

import type { ReplyType } from '@/components/FactCheckReplyTitle'
import { replyTypeText } from '@/components/FactCheckReplyTitle'
import { termsText } from '@/lib/terms'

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
 * The replies the 查核回應 section lists, and those their authors deleted, which
 * rumors-site keeps behind 「有 N 則回應被作者自行刪除」. A reply in neither
 * NORMAL nor DELETED (e.g. BLOCKED) is not listed.
 */
export function splitArticleReplies<T extends { status?: string | null }>(
  articleReplies: ReadonlyArray<T>,
): { normal: Array<T>; deleted: Array<T> } {
  return {
    normal: articleReplies.filter((reply) => reply.status === 'NORMAL'),
    deleted: articleReplies.filter((reply) => reply.status === 'DELETED'),
  }
}

/** The heading above a reply's references (rumors-site TYPE_REFERENCE_TITLE). NOT_ARTICLE has none. */
export const REFERENCE_TITLE: Partial<Record<ReplyType, string>> = {
  RUMOR: '資料佐證',
  NOT_RUMOR: '資料佐證',
  OPINIONATED: '不同意見出處',
}

/**
 * What 分享 sends or copies for one reply, as rumors-site's ReplyShare: the
 * result, the reason, the page link, the references, and the license.
 */
export function replyShareText({
  type,
  text,
  reference,
  articleUrl,
}: {
  type: ReplyType
  text: string | null | undefined
  reference: string | null | undefined
  /** The article page, without its query or hash. */
  articleUrl: string
}) {
  const referenceTitle = REFERENCE_TITLE[type]
  return (
    `${replyTypeText[type]}\n` +
    `【理由】${(text ?? '').trim()}\n` +
    `↓詳細解釋↓\n` +
    `${articleUrl}\n` +
    (referenceTitle
      ? `↓${referenceTitle}↓\n${(reference ?? '').trim()}\n`
      : '') +
    `--\n` +
    `ℹ️ ${termsText('此資訊')}\n`
  )
}
