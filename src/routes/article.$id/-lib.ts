import type { ReplyType } from '@/components/FactCheckReplyTitle'
import { termsText } from '@/lib/terms'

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
  hasAiReply,
}: {
  replyCount: number
  /** AI 自動分析 is on the page only when rumors-api has an AI reply. */
  hasAiReply: boolean
}): Array<QuickNavItem> {
  return [
    { id: ARTICLE_SECTION_IDS.original, label: '原始訊息' },
    { id: ARTICLE_SECTION_IDS.replies, label: `查核回應 (${replyCount})` },
    ...(hasAiReply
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

/**
 * The og:image card and what 分享 sends are in zh-TW whatever the reader's language, so
 * their wording stays here instead of going through lingui. Wording from the a11y guide:
 * always 含有不實訊息, never 含有錯誤訊息.
 */
const replyTypeText: Record<ReplyType, string> = {
  RUMOR: '含有不實訊息',
  NOT_RUMOR: '含有正確訊息',
  OPINIONATED: '含有個人意見',
  NOT_ARTICLE: '不在查證範圍',
}

/** REFERENCE_TITLE (FactCheckReplyTitle) in zh-TW; keep the two in step. */
const referenceTitleText: Partial<Record<ReplyType, string>> = {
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
  const referenceTitle = referenceTitleText[type]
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

const SITE_NAME = 'Cofacts 真的假的'

/** The size of /article/:id/og.png. */
export const OG_IMAGE_WIDTH = 1200
export const OG_IMAGE_HEIGHT = 630
const FALLBACK_TITLE = '可疑訊息'

/**
 * The <head> of /article/:id: title, description, canonical URL and Open Graph
 * / Twitter tags for share previews. og:image comes later (cofacts/ai#210).
 */
export function getArticleHead({
  title,
  description,
  url,
  imageUrl,
  replyTypeCounts,
  blocked,
}: {
  /** The start of the message; empty for a media message without text. */
  title: string
  description: string
  /** Absolute URL of the page, without a hash or query. */
  url: string
  /** Absolute URL of /article/:id/og.png, with its ?v=. */
  imageUrl: string
  /** What the card says about the replies (ogReplyTypeCounts). */
  replyTypeCounts: ReadonlyArray<OgReplyTypeCount>
  /**
   * A BLOCKED article (often a scam ad with a LINE ID): its text stays out of the
   * head, as it stays off the og.png card.
   */
  blocked: boolean
}) {
  if (blocked) {
    title = ''
    description = ''
  }
  const ogTitle = title || FALLBACK_TITLE
  const imageAlt = `${ogTitle}（${replyTypeCountsText(replyTypeCounts)}）`
  return {
    meta: [
      { title: `${ogTitle} | ${SITE_NAME}` },
      ...(description ? [{ name: 'description', content: description }] : []),
      { property: 'og:type', content: 'article' },
      { property: 'og:site_name', content: SITE_NAME },
      { property: 'og:locale', content: 'zh_TW' },
      { property: 'og:url', content: url },
      { property: 'og:title', content: ogTitle },
      ...(description
        ? [{ property: 'og:description', content: description }]
        : []),
      { property: 'og:image', content: imageUrl },
      { property: 'og:image:type', content: 'image/png' },
      { property: 'og:image:width', content: String(OG_IMAGE_WIDTH) },
      { property: 'og:image:height', content: String(OG_IMAGE_HEIGHT) },
      { property: 'og:image:alt', content: imageAlt },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
    links: [{ rel: 'canonical', href: url }],
  }
}

/**
 * The start of a message as one line, for <title> and descriptions: runs of
 * whitespace (an OCR'd image is many short lines) become one space, and it is
 * cut by character, so an emoji isn't split in half.
 */
export function summarizeText(text: string | null | undefined, length: number) {
  return Array.from((text ?? '').replace(/\s+/g, ' ').trim())
    .slice(0, length)
    .join('')
}

export type OgReplyType = 'RUMOR' | 'NOT_RUMOR' | 'OPINIONATED' | 'NOT_ARTICLE'

/** The data /article/:id/og.png is drawn from; the version and the card depend on nothing else. */
export type OgCardData = {
  status: string | null | undefined
  replyTypes: ReadonlyArray<string | null | undefined>
  replyRequestCount: number | null | undefined
}

/**
 * Bump when the card's layout changes, so every og.png URL changes and share
 * previews fetch the new look instead of their cached copy.
 */
const OG_CARD_LAYOUT = 3

export type OgReplyTypeCount = { type: OgReplyType; count: number }

// Ties go to the type listed first.
const REPLY_TYPE_ORDER: ReadonlyArray<OgReplyType> = [
  'RUMOR',
  'NOT_RUMOR',
  'OPINIONATED',
  'NOT_ARTICLE',
]

/**
 * How many replies say each reply type, most first (ties go to RUMOR first); empty
 * while there is no reply. The card lists every type rather than a majority: each
 * reply is one editor's call, not a Cofacts verdict (cofacts/ai#210).
 */
export function ogReplyTypeCounts(
  replyTypes: OgCardData['replyTypes'],
): Array<OgReplyTypeCount> {
  return REPLY_TYPE_ORDER.map((type) => ({
    type,
    count: replyTypes.filter((t) => t === type).length,
  }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count) // stable: ties keep REPLY_TYPE_ORDER
}

/** One reply type's count as the card writes it: 「2 人認為含有不實訊息」. */
export function replyTypeCountText({ type, count }: OgReplyTypeCount) {
  return `${count} 人認為${replyTypeText[type]}`
}

export const NO_REPLY_TEXT = '還沒有人回應這則訊息'

/** All of ogReplyTypeCounts as one line, for og:image:alt. */
export function replyTypeCountsText(counts: ReadonlyArray<OgReplyTypeCount>) {
  return counts.length
    ? counts.map(replyTypeCountText).join('、')
    : NO_REPLY_TEXT
}

/**
 * A short, URL-safe version of the og.png card: it changes whenever what the card
 * shows changes (or OG_CARD_LAYOUT is bumped). og:image carries it as ?v=, so a
 * share preview fetches a new image when, say, the first reply comes in; the
 * route sends it as the ETag.
 */
export function ogImageVersion({
  status,
  replyTypes,
  replyRequestCount,
}: OgCardData) {
  const key = [
    OG_CARD_LAYOUT,
    status ?? '',
    ogReplyTypeCounts(replyTypes)
      .map(({ type, count }) => `${type}:${count}`)
      .join(','),
    replyRequestCount ?? 0,
  ].join('|')
  // FNV-1a, 32-bit: only needs to change with the key, not to be secret.
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

/**
 * Where 「我要查核闢謠」 and 「與 Cofacts AI 討論」 go: the AI fact-check page with
 * this message (Track 5 of cofacts/ai#184 reads `?article=`).
 */
export function aiCheckHref(articleId: string) {
  return `/ai?article=${encodeURIComponent(articleId)}`
}

type CooccurrenceArticle = { id: string }

export type CooccurrenceGroup<TArticle extends CooccurrenceArticle> = {
  /** The ids of the messages sent together, sorted and joined. */
  key: string
  /** The other messages of the group, without the current one. */
  articles: Array<TArticle>
  /** How many times this set of messages was sent together. */
  count: number
  /** When it was last sent together (ISO string). */
  lastCooccurredAt: string
}

/**
 * 訊息組合, as rumors-site's CooccurrenceSection groups it: cooccurrences of the
 * same set of messages count as one group, most often sent first, then the most
 * recent. A group that is only the current message is left out.
 */
export function groupCooccurrences<TArticle extends CooccurrenceArticle>(
  cooccurrences: ReadonlyArray<{
    createdAt: string
    articles: ReadonlyArray<TArticle>
  }>,
  currentArticleId: string,
): Array<CooccurrenceGroup<TArticle>> {
  const groups = new Map<string, CooccurrenceGroup<TArticle>>()
  for (const { createdAt, articles } of cooccurrences) {
    const key = articles
      .map(({ id }) => id)
      .sort()
      .join(',')
    const group = groups.get(key)
    if (group) {
      group.count += 1
      if (Date.parse(createdAt) > Date.parse(group.lastCooccurredAt))
        group.lastCooccurredAt = createdAt
    } else {
      groups.set(key, {
        key,
        articles: articles.filter(({ id }) => id !== currentArticleId),
        count: 1,
        lastCooccurredAt: createdAt,
      })
    }
  }
  return [...groups.values()]
    .filter((group) => group.articles.length > 0)
    .sort(
      (a, b) =>
        b.count - a.count ||
        Date.parse(b.lastCooccurredAt) - Date.parse(a.lastCooccurredAt),
    )
}
