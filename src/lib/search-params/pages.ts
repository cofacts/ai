// The search param schemas of the list pages, and the route options that use them.
//
// Every list page keeps its filters in the URL, so a link can be shared and Reload / Back restores
// the same view. A route takes them by spreading its page's options:
// `createFileRoute('/articles')({ ...articleListSearch, component })`. Each page takes only the
// conditions it offers; anything else in the URL is dropped.
//
// Each schema notes which time field `period`, `from` and `to` filter, since that differs between
// pages.
// Pagination is not in the URL: Back restores it from the query cache and scroll restoration.

import { stripSearchParams } from '@tanstack/react-router'
import { z } from 'zod'

import {
  keyword,
  normalizeTime,
  oneOf,
  ownReplyTypes,
  pickMany,
  replyTypes,
  searchReplyTypes,
  statuses,
  timeFields,
  topics,
  userId,
} from './fields'
import {
  ARTICLE_SORTS,
  ARTICLE_STATUSES,
  MEDIA_TYPES,
  REPLY_LIST_SORTS,
  SEARCH_TYPES,
  USER_REPLY_SORTS,
  USER_TABS,
} from './values'
import type { ArticleStatus } from './values'

/**
 * The schemas accept anything, so zod infers `unknown` as their input. The router checks
 * `<Link search>` and `navigate({ search })` against that input type, so a typo such as
 * `sort: 'most-reproted'` would compile and quietly become the default. This restates the input:
 * a link may set any of the parsed fields, with the values the page accepts, and leave out the rest.
 */
const typedInput = <TSchema extends z.ZodType>(schema: TSchema) =>
  schema as unknown as z.ZodType<z.output<TSchema>, Partial<z.output<TSchema>>>

/**
 * /articles — 可疑訊息. The time filters when the message was first reported (`createdAt`). There
 * is no keyword here: `q` is only on /search, as on rumors-site.
 */
export const articleListSearchSchema = typedInput(
  z
    .object({
      status: statuses(ARTICLE_STATUSES),
      replyType: replyTypes,
      media: pickMany(MEDIA_TYPES),
      topic: topics,
      ...timeFields,
      sort: oneOf(ARTICLE_SORTS, 'last-requested'),
    })
    .transform(normalizeTime),
)
export type ArticleListSearch = z.output<typeof articleListSearchSchema>

/**
 * /replies — 最新查核: messages that have fact-check replies, most recently fact-checked first.
 * The time filters when they were fact-checked (`repliedAt`). 我送出的 is only on /articles and
 * /search, and every message here has a reply, so there is no `no-reply`.
 */
export const replyListSearchSchema = typedInput(
  z
    .object({
      status: statuses(
        ARTICLE_STATUSES.filter(
          (s): s is Exclude<ArticleStatus, 'reported-by-me' | 'no-reply'> =>
            s !== 'reported-by-me' && s !== 'no-reply',
        ),
      ),
      replyType: replyTypes,
      media: pickMany(MEDIA_TYPES),
      topic: topics,
      ...timeFields,
      sort: oneOf(REPLY_LIST_SORTS, 'last-replied'),
    })
    .transform(normalizeTime),
)
export type ReplyListSearch = z.output<typeof replyListSearchSchema>

/**
 * /hoax-for-you — 等你來答: messages still waiting for a reply. Only topics and time can be chosen;
 * the rest of the filter and the order are fixed by the page. The time filters `createdAt`.
 */
export const hoaxForYouSearchSchema = typedInput(
  z
    .object({
      topic: topics,
      ...timeFields,
    })
    .transform(normalizeTime),
)
export type HoaxForYouSearch = z.output<typeof hoaxForYouSearchSchema>

/**
 * /search — `q` searched in the messages or in the replies (`type`, as on rumors-site). Without
 * `q` the page shows an empty state. The time filters `createdAt`.
 *
 * Searching replies offers fewer conditions: 篩選條件 is only 我查核過的, and there is no topic.
 */
export const searchPageSearchSchema = typedInput(
  z
    .object({
      q: keyword,
      type: oneOf(SEARCH_TYPES, 'messages'),
      status: statuses(ARTICLE_STATUSES),
      replyType: searchReplyTypes,
      topic: topics,
      ...timeFields,
    })
    .transform((s) =>
      s.type === 'replies'
        ? {
            ...s,
            status: s.status.filter((x) => x === 'replied-by-me'),
            topic: [],
          }
        : s,
    )
    .transform(normalizeTime),
)
export type SearchPageSearch = z.output<typeof searchPageSearchSchema>

/**
 * /user/:slug — a user's page (/user?id= adds the `id`, see userByIdSearchSchema). The replies tab lists the messages this user
 * replied to, and the time filters when this user replied (`articleReply.createdAt`). The comments
 * tab only has 時間, which filters when the comment was written (`createdAt`); its other
 * conditions are dropped.
 */
export const userPageSearchSchema = typedInput(
  z
    .object({
      tab: oneOf(USER_TABS, 'replies'),
      replyType: ownReplyTypes,
      media: pickMany(MEDIA_TYPES),
      topic: topics,
      ...timeFields,
      sort: oneOf(USER_REPLY_SORTS, 'my-reply'),
    })
    .transform((s) =>
      s.tab === 'comments'
        ? {
            ...s,
            replyType: [],
            media: [],
            topic: [],
            sort: 'my-reply' as const,
          }
        : s,
    )
    .transform(normalizeTime),
)
export type UserPageSearch = z.output<typeof userPageSearchSchema>

/**
 * /user?id= — the page of a user found by `id` (one without a slug): the user page's fields plus
 * the `id`, which is `undefined` when missing or not id-shaped.
 */
export const userByIdSearchSchema = typedInput(
  // Always holds `id`, as `undefined` when unset, so a rejected id never shows through the raw
  // query (see searchOptions).
  z
    .intersection(z.object({ id: userId }), userPageSearchSchema)
    .transform((s) => ({ ...s, id: s.id })),
)
export type UserByIdSearch = z.output<typeof userByIdSearchSchema>

// What each page shows with nothing in the URL.
export const articleListDefaults = articleListSearchSchema.parse({})
export const replyListDefaults = replyListSearchSchema.parse({})
export const hoaxForYouDefaults = hoaxForYouSearchSchema.parse({})
export const searchPageDefaults = searchPageSearchSchema.parse({})
export const userPageDefaults = userPageSearchSchema.parse({})
export const userByIdDefaults = userByIdSearchSchema.parse({})

/**
 * rumors-site's list params. Old links are not translated into the new names, but cofacts.tw's old
 * bookmarks and LINE bot replies still carry them, so links drop them.
 */
const RUMORS_SITE_PARAMS = new Set([
  'filters',
  'articleTypes',
  'types',
  'categoryIds',
  'start',
  'end',
  'orderBy',
])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * A page's route search options: the schema, and two middlewares for the links to the page.
 *
 * `useSearch()` is the raw query with the parsed fields laid over it, so it still holds params the
 * page does not know. A link written as `search: (prev) => ({ ...prev, sort })` starts from it.
 * The inner middleware parses the page's own params with its schema, which drops bad values, and
 * drops rumors-site's old params. Any other param (`utm_source`, `fbclid`) is not the page's: the
 * page ignores it, and the link keeps it as it was. The outer middleware drops each value equal to
 * the page's default.
 *
 * On the server the router runs these middlewares on the requested URL too, and redirects (307)
 * when the result differs: `/articles?sort=last-requested&filters=NO_REPLY&utm_source=line`
 * becomes `/articles?utm_source=line`.
 *
 * The router runs the middlewares of every route on the way to a link's destination, so the inner
 * one would also drop a child route's own params. Spread these options into a leaf route only.
 */
const searchOptions = <T extends object>(
  schema: z.ZodType<T, Partial<T>>,
  defaults: T,
) => {
  const own = new Set(Object.keys(defaults))
  return {
    validateSearch: schema,
    search: {
      middlewares: [
        stripSearchParams<T>(defaults),
        ({ search, next }: { search: T; next: (s: T) => T }): T => {
          // Untyped code could still hand a link `undefined` or a list; that must not throw.
          const raw: unknown = next(search)
          const record = isRecord(raw) ? raw : {}
          const parsed = schema.safeParse(record)
          const others = Object.fromEntries(
            Object.entries(record).filter(
              ([key]) => !own.has(key) && !RUMORS_SITE_PARAMS.has(key),
            ),
          )
          return { ...others, ...(parsed.success ? parsed.data : defaults) }
        },
      ],
    },
  }
}

export const articleListSearch = searchOptions(
  articleListSearchSchema,
  articleListDefaults,
)
export const replyListSearch = searchOptions(
  replyListSearchSchema,
  replyListDefaults,
)
export const hoaxForYouSearch = searchOptions(
  hoaxForYouSearchSchema,
  hoaxForYouDefaults,
)
export const searchPageSearch = searchOptions(
  searchPageSearchSchema,
  searchPageDefaults,
)
export const userPageSearch = searchOptions(
  userPageSearchSchema,
  userPageDefaults,
)
export const userByIdSearch = searchOptions(
  userByIdSearchSchema,
  userByIdDefaults,
)
