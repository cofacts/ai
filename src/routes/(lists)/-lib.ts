// What the list pages under (lists)/ share that is not a component: turning a page's parsed
// search params into rumors-api `ListArticles` variables.
//
// The mapping of 篩選條件 follows rumors-site's ArticleStatusFilter (`getFilter`), so a filter
// shows the same messages on both sites.

import type {
  ArticleListSearch,
  ArticleSort,
  ArticleStatus,
  MediaType,
  Period,
  ReplyListSearch,
  ReplyType,
} from '@/lib/search-params'
import type {
  ArticleTypeEnum,
  ListArticleFilter,
  ListArticleOrderBy,
  ReplyTypeEnum,
} from '@/server/gql/graphql'
import {
  EXCLUSIVE_STATUSES,
  LOGIN_ONLY_STATUSES,
  resolveTimeRange,
} from '@/lib/search-params'

type ReplyListStatus = ReplyListSearch['status'][number]

const REPLY_TYPE_ENUM: Record<ReplyType, ReplyTypeEnum> = {
  rumor: 'RUMOR',
  'not-rumor': 'NOT_RUMOR',
  opinionated: 'OPINIONATED',
  'not-article': 'NOT_ARTICLE',
}

const MEDIA_TYPE_ENUM: Record<MediaType, ArticleTypeEnum> = {
  text: 'TEXT',
  image: 'IMAGE',
  video: 'VIDEO',
  audio: 'AUDIO',
}

const ARTICLE_ORDER: Record<ArticleSort, ListArticleOrderBy> = {
  'last-requested': { lastRequestedAt: 'DESC' },
  'most-requested': { replyRequestCount: 'DESC' },
  'last-replied': { lastRepliedAt: 'DESC' },
}

/** The part of `ListArticleFilter` one 篩選條件 sets. */
function statusFilter(
  status: ArticleStatus,
  userId: string,
): ListArticleFilter {
  switch (status) {
    case 'asked-once':
      return { replyRequestCount: { EQ: 1 } }
    case 'asked-many':
      return { replyRequestCount: { GTE: 2 } }
    case 'no-reply':
      return { replyCount: { EQ: 0 } }
    case 'replied-many':
      return { replyCount: { GTE: 3 } }
    case 'no-useful-reply':
      return { hasArticleReplyWithMorePositiveFeedback: false }
    case 'has-useful-reply':
      return { hasArticleReplyWithMorePositiveFeedback: true }
    case 'replied-by-me':
      return { articleRepliesFrom: { userId, exists: true } }
    case 'not-replied-by-me':
      return { articleRepliesFrom: { userId, exists: false } }
    case 'reported-by-me':
      return { selfOnly: true }
  }
}

export type ArticleListVariables = {
  filter: ListArticleFilter
  orderBy: Array<ListArticleOrderBy>
}

/** The filters /articles and /replies share; each page adds its own time field. */
function sharedFilter(
  search: ArticleListSearch | ReplyListSearch,
  userId: string | undefined,
): ListArticleFilter {
  const filter: ListArticleFilter = {}

  for (const status of search.status) {
    if (!userId && LOGIN_ONLY_STATUSES.includes(status)) continue
    Object.assign(filter, statusFilter(status, userId ?? ''))
  }
  if (search.replyType.length)
    filter.articleReply = {
      replyTypes: search.replyType.map((t) => REPLY_TYPE_ENUM[t]),
    }
  if (search.media.length)
    filter.articleTypes = search.media.map((t) => MEDIA_TYPE_ENUM[t])
  if (search.topic.length) filter.categoryIds = search.topic
  return filter
}

/**
 * `ListArticles` variables for /articles. `userId` is the logged-in visitor, or `undefined`:
 * statuses about the visitor (我查核過的…) are then skipped, and only those, as on rumors-site.
 */
export function articleListVariables(
  search: ArticleListSearch,
  { userId }: { userId: string | undefined },
): ArticleListVariables {
  const filter = sharedFilter(search, userId)
  const createdAt = resolveTimeRange(search)
  if (createdAt) filter.createdAt = createdAt
  return { filter, orderBy: [ARTICLE_ORDER[search.sort]] }
}

/**
 * `ListArticles` variables for /replies: only messages with at least one reply, and 時間 filters
 * when they were fact-checked (`repliedAt`). 多份查核 asks for three replies or more, which
 * replaces the one-reply minimum.
 */
export function replyListVariables(
  search: ReplyListSearch,
  { userId }: { userId: string | undefined },
): ArticleListVariables {
  const filter: ListArticleFilter = {
    replyCount: { GTE: 1 },
    ...sharedFilter(search, userId),
  }
  const repliedAt = resolveTimeRange(search)
  if (repliedAt) filter.repliedAt = repliedAt
  return { filter, orderBy: [ARTICLE_ORDER[search.sort]] }
}

// Labels, in the order the filters show them. Penpot `Doubious Message-1440` gives 格式,
// 篩選條件 and 被認為; it shows only the default of 時間 and 排序, so their other labels follow
// rumors-site's Chinese labels. 篩選條件's 尚無回應 and 我送出的 are not in Penpot yet.

/**
 * 篩選條件 on /articles: Penpot's, plus 尚無回應 (`no-reply`) and 我送出的 (`reported-by-me`), which
 * Penpot does not show yet. Order as on rumors-site, 我送出的 last.
 */
export const ARTICLE_LIST_STATUSES: ReadonlyArray<ArticleStatus> = [
  'asked-once',
  'asked-many',
  'no-reply',
  'replied-many',
  'no-useful-reply',
  'has-useful-reply',
  'replied-by-me',
  'not-replied-by-me',
  'reported-by-me',
]

/**
 * 篩選條件 on /replies: the same as /articles without 尚無回應 (every message here has a reply)
 * and 我送出的.
 */
export const REPLY_LIST_STATUSES: ReadonlyArray<ReplyListStatus> =
  ARTICLE_LIST_STATUSES.filter(
    (s): s is ReplyListStatus => s !== 'no-reply' && s !== 'reported-by-me',
  )

export const MEDIA_TYPE_LABELS: Record<MediaType, string> = {
  text: '文字',
  image: '圖片',
  video: '影片',
  audio: '語音訊息',
}

export const STATUS_LABELS: Record<ArticleStatus, string> = {
  'asked-once': '僅一人回報',
  'asked-many': '熱門回報',
  'no-reply': '尚無回應',
  'replied-many': '多份查核',
  'no-useful-reply': '尚無有效查核',
  'has-useful-reply': '查核有效',
  'replied-by-me': '我查核過的',
  'not-replied-by-me': '我沒查過的',
  'reported-by-me': '我送出的',
}

/** Penpot's order, which is not REPLY_TYPES'. */
export const REPLY_TYPE_OPTIONS: ReadonlyArray<{
  value: ReplyType
  label: string
  icon: ReplyTypeEnum
}> = [
  { value: 'not-article', label: '不在查證範圍', icon: 'NOT_ARTICLE' },
  { value: 'opinionated', label: '含有個人意見', icon: 'OPINIONATED' },
  { value: 'not-rumor', label: '含有正確訊息', icon: 'NOT_RUMOR' },
  { value: 'rumor', label: '含有不實訊息', icon: 'RUMOR' },
]

export const PERIOD_LABELS: Record<Period, string> = {
  '1d': '一天內',
  '7d': '一週內',
  '30d': '一個月內',
}

export const ARTICLE_SORT_LABELS: Record<ArticleSort, string> = {
  'last-requested': '最近被回報',
  'most-requested': '最多人回報',
  'last-replied': '最近被查核',
}

/**
 * Selects or unselects one 篩選條件. Selecting one of an exclusive pair unselects the other, as
 * on rumors-site, so a click never leaves a pair that the schema would drop.
 */
export function toggleStatus(
  current: ReadonlyArray<ArticleStatus>,
  status: ArticleStatus,
): Array<ArticleStatus> {
  if (current.includes(status)) return current.filter((s) => s !== status)
  const rival = EXCLUSIVE_STATUSES.find((pair) => pair.includes(status))?.find(
    (s) => s !== status,
  )
  return [...current.filter((s) => s !== rival), status]
}

/** Adds or removes `value` from a list. */
export const toggle = <T>(list: ReadonlyArray<T>, value: T): Array<T> =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value]

/** Whether these search params depend on who is logged in. */
export const needsVisitor = (search: { status: Array<ArticleStatus> }) =>
  search.status.some((s) => LOGIN_ONLY_STATUSES.includes(s))
