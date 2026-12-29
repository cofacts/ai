// What the list pages under (lists)/ share that is not a component: turning a page's parsed
// search params into rumors-api `ListArticles` variables.
//
// The mapping of 篩選條件 follows rumors-site's ArticleStatusFilter (`getFilter`), so a filter
// shows the same messages on both sites.

import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'
import type {
  ArticleListSearch,
  ArticleSort,
  ArticleStatus,
  HoaxForYouSearch,
  MediaType,
  Period,
  ReplyListSearch,
  ReplyType,
  SearchPageSearch,
  UserPageSearch,
  UserReplySort,
} from '@/lib/search-params'
import type {
  ArticleTypeEnum,
  ListArticleFilter,
  ListArticleOrderBy,
  ListReplyFilter,
  ListReplyOrderBy,
  ListReplyRequestFilter,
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

// rumors-api ids and slugs are short text; anything longer is not one. Names share the limit.
export const MAX_KEY_LENGTH = 256
export const MAX_BIO_LENGTH = 2000

/** 排序 on any list page. */
export type ListSort = ArticleSort | UserReplySort

const ARTICLE_ORDER: Record<ListSort, ListArticleOrderBy> = {
  'last-requested': { lastRequestedAt: 'DESC' },
  'most-requested': { replyRequestCount: 'DESC' },
  'last-replied': { lastRepliedAt: 'DESC' },
  // With an articleReply filter, the newest of the replies it matches.
  'my-reply': { lastMatchingArticleReplyCreatedAt: 'DESC' },
}

/** The part of `ListArticleFilter` one 篩選條件 sets. */
function statusFilter(
  status: ArticleStatus,
  userId: string,
  forFeed: boolean,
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
      // `selfOnly` reads the session of whoever runs the query, and a feed is fetched by RSS
      // readers that are not logged in, so a feed names the author. rumors-api's `userId` is a
      // users-index id, and a user belongs to one app, so `appId` would filter out nothing more.
      return forFeed ? { userId } : { selfOnly: true }
  }
}

export type ArticleListVariables = {
  filter: ListArticleFilter
  orderBy: Array<ListArticleOrderBy>
}

/** The filters /articles, /replies and /search share; each page adds its own time field. */
function sharedFilter(
  search: Pick<ArticleListSearch, 'replyType' | 'topic'> & {
    status: ReadonlyArray<ArticleStatus>
    media?: ArticleListSearch['media']
  },
  userId: string | undefined,
  forFeed: boolean,
): ListArticleFilter {
  const filter: ListArticleFilter = {}

  for (const status of search.status) {
    if (!userId && LOGIN_ONLY_STATUSES.includes(status)) continue
    Object.assign(filter, statusFilter(status, userId ?? '', forFeed))
  }
  if (search.replyType.length)
    filter.articleReply = {
      replyTypes: search.replyType.map((t) => REPLY_TYPE_ENUM[t]),
    }
  if (search.media?.length)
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
  {
    userId,
    forFeed = false,
  }: { userId: string | undefined; forFeed?: boolean },
): ArticleListVariables {
  const filter = sharedFilter(search, userId, forFeed)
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
  {
    userId,
    forFeed = false,
  }: { userId: string | undefined; forFeed?: boolean },
): ArticleListVariables {
  const filter: ListArticleFilter = {
    replyCount: { GTE: 1 },
    ...sharedFilter(search, userId, forFeed),
  }
  const repliedAt = resolveTimeRange(search)
  if (repliedAt) filter.repliedAt = repliedAt
  return { filter, orderBy: [ARTICLE_ORDER[search.sort]] }
}

/**
 * `ListArticles` variables for /hoax-for-you (等你來答), as on rumors-site: messages two or more
 * people reported that have no reply with more helpful votes than unhelpful ones, most recently
 * reported first. Only 主題 and 時間 (`createdAt`) can be chosen.
 */
export function hoaxForYouVariables(
  search: HoaxForYouSearch,
): ArticleListVariables {
  const filter: ListArticleFilter = {
    replyRequestCount: { GTE: 2 },
    hasArticleReplyWithMorePositiveFeedback: false,
  }
  if (search.topic.length) filter.categoryIds = search.topic
  const createdAt = resolveTimeRange(search)
  if (createdAt) filter.createdAt = createdAt
  return { filter, orderBy: [ARTICLE_ORDER['last-requested']] }
}

/**
 * The keyword as rumors-api `moreLikeThis` takes it: the whole text (the schema caps its length),
 * of which one term must match, as on rumors-site. People paste a message they received, so this
 * finds similar messages, not only the exact words.
 */
const moreLikeThis = (q: string) => ({ like: q, minimumShouldMatch: '1' })

/**
 * `ListArticles` variables for /search with `type=messages`, best match first. The text is also
 * searched by meaning (`embedding`, with rumors-api's default thresholds); rumors-api does that
 * only for a logged-in visitor and falls back to words otherwise. 時間 filters `createdAt`.
 */
export function searchArticleVariables(
  search: SearchPageSearch,
  { userId }: { userId: string | undefined },
): ArticleListVariables {
  const filter: ListArticleFilter = {
    moreLikeThis: moreLikeThis(search.q),
    embedding: {},
    ...sharedFilter(search, userId, false),
  }
  const createdAt = resolveTimeRange(search)
  if (createdAt) filter.createdAt = createdAt
  return { filter, orderBy: [{ _score: 'DESC' }] }
}

export type ReplySearchVariables = {
  filter: ListReplyFilter
  orderBy: Array<ListReplyOrderBy>
}

/**
 * `ListReplies` variables for /search with `type=replies`, best match first, by words only as on
 * rumors-site. 被認為 is the type of the reply itself, 我查核過的 lists the visitor's own replies
 * (skipped without a login), and 時間 filters when the reply was written.
 */
export function searchReplyVariables(
  search: SearchPageSearch,
  { loggedIn }: { loggedIn: boolean },
): ReplySearchVariables {
  const filter: ListReplyFilter = { moreLikeThis: moreLikeThis(search.q) }
  if (search.replyType.length)
    filter.types = search.replyType.map((t) => REPLY_TYPE_ENUM[t])
  if (loggedIn && search.status.includes('replied-by-me'))
    filter.selfOnly = true
  const createdAt = resolveTimeRange(search)
  if (createdAt) filter.createdAt = createdAt
  return { filter, orderBy: [{ _score: 'DESC' }] }
}

/**
 * `ListArticles` variables for a user page's replies tab: the messages this user replied to, as
 * on rumors-site. 被認為 and 時間 apply to this user's own reply: its type, and when it was added
 * to the message.
 */
export function userRepliesVariables(
  search: UserPageSearch,
  userId: string,
): ArticleListVariables {
  const articleReply: NonNullable<ListArticleFilter['articleReply']> = {
    userId,
  }
  if (search.replyType.length)
    articleReply.replyTypes = search.replyType.map((t) => REPLY_TYPE_ENUM[t])
  const createdAt = resolveTimeRange(search)
  if (createdAt) articleReply.createdAt = createdAt
  const filter: ListArticleFilter = { articleReply }
  if (search.media.length)
    filter.articleTypes = search.media.map((t) => MEDIA_TYPE_ENUM[t])
  if (search.topic.length) filter.categoryIds = search.topic
  return { filter, orderBy: [ARTICLE_ORDER[search.sort]] }
}

/**
 * `ListReplyRequests` filter for a user page's comments tab: what this user wrote when reporting
 * a message, and 時間 filters when they wrote it. Newest first, as on rumors-site.
 */
export function userCommentsFilter(
  search: UserPageSearch,
  userId: string,
): ListReplyRequestFilter {
  const createdAt = resolveTimeRange(search)
  return createdAt ? { userId, createdAt } : { userId }
}

// Labels, in the order the filters show them; components translate them with `t`. The zh-TW
// text is in src/locales. Penpot `Doubious Message-1440` gives 格式, 篩選條件 and 被認為; it
// shows only the default of 時間 and 排序. 時間's other labels follow rumors-site's; 排序's
// 最近被回報 and 最多人回報 are ours, in neither. 篩選條件's 無人查核 is rumors-site's and
// 我送出的 is from cofacts/ai#183; neither is in Penpot yet. The msgids are rumors-site's where
// it has the label.

/**
 * 篩選條件 on /articles: Penpot's, plus 無人查核 (`no-reply`) and 我送出的 (`reported-by-me`), which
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
 * 篩選條件 on /replies: the same as /articles without 無人查核 (every message here has a reply)
 * and 我送出的.
 */
export const REPLY_LIST_STATUSES: ReadonlyArray<ReplyListStatus> =
  ARTICLE_LIST_STATUSES.filter(
    (s): s is ReplyListStatus => s !== 'no-reply' && s !== 'reported-by-me',
  )

/** 篩選條件 on /search: /articles' when searching messages, only 我查核過的 when searching replies. */
export const SEARCH_STATUSES: Record<
  SearchPageSearch['type'],
  ReadonlyArray<ArticleStatus>
> = {
  messages: ARTICLE_LIST_STATUSES,
  replies: ['replied-by-me'],
}

export const MEDIA_TYPE_LABELS: Record<MediaType, MessageDescriptor> = {
  text: msg`Text`,
  image: msg`Image`,
  video: msg`Video`,
  audio: msg`Audio`,
}

export const STATUS_LABELS: Record<ArticleStatus, MessageDescriptor> = {
  'asked-once': msg`Asked only once`,
  'asked-many': msg`Asked many times`,
  'no-reply': msg`Zero replies`,
  'replied-many': msg`Replied many times`,
  'no-useful-reply': msg`No useful reply yet`,
  'has-useful-reply': msg`Has useful replies`,
  'replied-by-me': msg`Replied by me`,
  'not-replied-by-me': msg`Not replied by me`,
  'reported-by-me': msg`Reported by me`,
}

/** Penpot's order, which is not REPLY_TYPES'. */
export const REPLY_TYPE_OPTIONS: ReadonlyArray<{
  value: ReplyType
  label: MessageDescriptor
  icon: ReplyTypeEnum
}> = [
  { value: 'not-article', label: msg`invalid request`, icon: 'NOT_ARTICLE' },
  {
    value: 'opinionated',
    label: msg`contains personal perspective`,
    icon: 'OPINIONATED',
  },
  {
    value: 'not-rumor',
    label: msg`contains true information`,
    icon: 'NOT_RUMOR',
  },
  { value: 'rumor', label: msg`contains misinformation`, icon: 'RUMOR' },
]

export const PERIOD_LABELS: Record<Period, MessageDescriptor> = {
  '1d': msg`In 1 Day`,
  '7d': msg`In 1 Week`,
  '30d': msg`In 1 Month`,
}

export const SORT_LABELS: Record<ListSort, MessageDescriptor> = {
  'last-requested': msg`Most recently asked`,
  'most-requested': msg`Most asked`,
  'last-replied': msg`Most recently replied`,
  // rumors-site's label for the user's own reply. On a user page, 'last-replied' takes the label
  // below, so the two read apart.
  'my-reply': msg`Most recently replied`,
}

/** 排序 labels a user page names differently: anyone's latest reply, not this user's. */
export const USER_REPLY_SORT_LABELS: Partial<
  Record<ListSort, MessageDescriptor>
> = {
  'last-replied': msg`Most recently replied by any user`,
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
