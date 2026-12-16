// Server functions of the user pages, /user/:slug and /user?id=, which share them: the user, the
// messages they replied to (回應 tab) and what they wrote when reporting messages (留言 tab).

import { createServerFn } from '@tanstack/react-start'
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'

import { userCommentsFilter, userRepliesVariables } from './-lib'
import type { UserPageSearch } from '@/lib/search-params'
import { graphql } from '@/server/gql'
import { cofactsExec } from '@/server/cofacts.server'
import { countCitations } from '@/lib/citations'
import { userPageSearchSchema } from '@/lib/search-params'

/** Messages per page on the 回應 tab, as on rumors-site. */
export const REPLIES_PAGE_SIZE = 15

/** Comments per page on the 留言 tab, as on rumors-site. */
export const COMMENTS_PAGE_SIZE = 15

// rumors-api ids and slugs are short text; anything else is not one.
const MAX_KEY_LENGTH = 256

const readText = (value: unknown, name: string) => {
  if (typeof value !== 'string' || !value || value.length > MAX_KEY_LENGTH)
    throw new Error(
      `${name} must be text of at most ${MAX_KEY_LENGTH} characters`,
    )
  return value
}

export type UserKey = { id: string } | { slug: string }

/** A user by id or by slug, or `null` when there is none. */
export const getUser = createServerFn({ method: 'GET' })
  .validator((input: UserKey) => {
    // Checked at runtime: the RPC body comes from the browser, whatever the type says.
    const { id, slug } =
      (input as { id?: unknown; slug?: unknown } | null | undefined) ?? {}
    return id !== undefined
      ? { id: readText(id, 'id') }
      : { slug: readText(slug, 'slug') }
  })
  .handler(async ({ data }) => {
    const { GetUser: user } = await cofactsExec(
      graphql(`
        query GetUserPage($id: String, $slug: String) {
          GetUser(id: $id, slug: $slug) {
            id
            slug
            name
            bio
            avatarUrl
            avatarType
            avatarData
            level
          }
        }
      `),
      data,
    )
    if (!user) return null
    return {
      id: user.id,
      // rumors-api gives '' or null to a user who has not picked one.
      slug: user.slug || null,
      name: user.name ?? null,
      bio: user.bio ?? null,
      avatarUrl: user.avatarUrl ?? null,
      avatarType: user.avatarType ?? null,
      avatarData: user.avatarData ?? null,
      level: user.level,
    }
  })

export type UserPageUser = NonNullable<Awaited<ReturnType<typeof getUser>>>

const readList = (input: unknown) => {
  const { userId, search, after } = (input ?? {}) as {
    userId?: unknown
    search?: unknown
    after?: unknown
  }
  return {
    userId: readText(userId, 'userId'),
    search: userPageSearchSchema.parse(search ?? {}),
    after: typeof after === 'string' && after ? after : undefined,
  }
}

/**
 * 回應 tab: the messages the user replied to, each with only the user's own replies to it, as on
 * rumors-site.
 */
export const listUserReplies = createServerFn({ method: 'GET' })
  .validator(readList)
  .handler(async ({ data: { userId, search, after } }) => {
    const now = new Date()
    const { ListArticles: list } = await cofactsExec(
      graphql(`
        query ListUserReplies(
          $filter: ListArticleFilter
          $orderBy: [ListArticleOrderBy]
          $after: String
          $first: Int
        ) {
          ListArticles(
            filter: $filter
            orderBy: $orderBy
            after: $after
            first: $first
          ) {
            totalCount
            edges {
              cursor
              node {
                id
                text
                articleType
                createdAt
                replyRequestCount
                attachmentUrl(variant: THUMBNAIL)
                articleReplies(statuses: [NORMAL]) {
                  createdAt
                  positiveFeedbackCount
                  negativeFeedbackCount
                  user {
                    id
                    name
                    avatarUrl
                    avatarType
                    avatarData
                    level
                  }
                  reply {
                    id
                    type
                    text
                    # 被引用 N 次. Every status, to tell when rumors-api cut the
                    # list short: see countCitations.
                    articleReplies(statuses: [NORMAL, DELETED, BLOCKED]) {
                      status
                    }
                  }
                }
              }
            }
          }
        }
      `),
      {
        ...userRepliesVariables(search, userId),
        after,
        first: REPLIES_PAGE_SIZE,
      },
    )
    const edges = list?.edges ?? []
    return {
      now: now.toISOString(),
      totalCount: list?.totalCount ?? 0,
      items: edges.map(({ node }) => ({
        id: node.id,
        text: node.text ?? '',
        articleType: node.articleType,
        createdAt: node.createdAt ?? '',
        replyRequestCount: node.replyRequestCount ?? 0,
        // Only IMAGE: for VIDEO it is still the whole video until rumors-api#326, and AUDIO
        // has none.
        thumbnailUrl:
          node.articleType === 'IMAGE' ? (node.attachmentUrl ?? null) : null,
        replies: node.articleReplies.flatMap(
          ({ reply, user, ...articleReply }) =>
            reply && user?.id === userId
              ? [
                  {
                    id: reply.id,
                    replyType: reply.type,
                    text: reply.text ?? '',
                    // When the reply was added to this message.
                    createdAt: articleReply.createdAt ?? '',
                    ...countCitations(reply.articleReplies),
                    positiveCount: articleReply.positiveFeedbackCount,
                    negativeCount: articleReply.negativeFeedbackCount,
                    author: {
                      name: user.name ?? null,
                      avatarUrl: user.avatarUrl ?? null,
                      avatarType: user.avatarType ?? null,
                      avatarData: user.avatarData ?? null,
                      level: user.level,
                    },
                  },
                ]
              : [],
        ),
      })),
      // A short page is the last one.
      nextCursor:
        edges.length < REPLIES_PAGE_SIZE
          ? undefined
          : edges[edges.length - 1]?.cursor,
    }
  })

/** How many messages the 回應 tab's filters match: 顯示 N 則結果 in the mobile panel. */
export const countUserReplies = createServerFn({ method: 'GET' })
  .validator(readList)
  .handler(async ({ data: { userId, search } }) => {
    const { filter } = userRepliesVariables(search, userId)
    const data = await cofactsExec(
      graphql(`
        query CountUserReplies($filter: ListArticleFilter) {
          ListArticles(filter: $filter) {
            totalCount
          }
        }
      `),
      { filter },
    )
    return data.ListArticles?.totalCount ?? 0
  })

/**
 * 留言 tab: what the user wrote when reporting messages, newest first, each with its message. A
 * report without a reason shows the message alone, as on rumors-site.
 */
export const listUserComments = createServerFn({ method: 'GET' })
  .validator(readList)
  .handler(async ({ data: { userId, search, after } }) => {
    const now = new Date()
    const { ListReplyRequests: list } = await cofactsExec(
      graphql(`
        query ListUserComments(
          $filter: ListReplyRequestFilter
          $after: String
          $first: Int
        ) {
          ListReplyRequests(
            filter: $filter
            orderBy: [{ createdAt: DESC }]
            after: $after
            first: $first
          ) {
            totalCount
            edges {
              cursor
              node {
                id
                reason
                createdAt
                updatedAt
                positiveFeedbackCount
                negativeFeedbackCount
                article {
                  id
                  text
                  articleType
                  createdAt
                  replyRequestCount
                  attachmentUrl(variant: THUMBNAIL)
                }
              }
            }
          }
        }
      `),
      {
        filter: userCommentsFilter(search, userId),
        after,
        first: COMMENTS_PAGE_SIZE,
      },
    )
    const edges = list?.edges ?? []
    return {
      now: now.toISOString(),
      totalCount: list?.totalCount ?? 0,
      items: edges.map(({ node: { article, ...node } }) => ({
        id: node.id,
        reason: node.reason?.trim() ?? '',
        // When it was last written, as on /article/:id.
        date: node.updatedAt ?? node.createdAt ?? null,
        positiveCount: node.positiveFeedbackCount ?? 0,
        negativeCount: node.negativeFeedbackCount ?? 0,
        article: {
          id: article.id,
          text: article.text ?? '',
          articleType: article.articleType,
          createdAt: article.createdAt ?? '',
          replyRequestCount: article.replyRequestCount ?? 0,
          thumbnailUrl:
            article.articleType === 'IMAGE'
              ? (article.attachmentUrl ?? null)
              : null,
        },
      })),
      nextCursor:
        edges.length < COMMENTS_PAGE_SIZE
          ? undefined
          : edges[edges.length - 1]?.cursor,
    }
  })

// queryKey = [GraphQL operation name, variables]; key and queryFn live together.
export const userQuery = (key: UserKey) =>
  queryOptions({
    queryKey: ['GetUserPage', key],
    queryFn: () => getUser({ data: key }),
    staleTime: 60_000,
  })

export const userRepliesQuery = (userId: string, search: UserPageSearch) =>
  infiniteQueryOptions({
    queryKey: ['ListUserReplies', userId, search],
    queryFn: ({ pageParam }) =>
      listUserReplies({ data: { userId, search, after: pageParam } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor,
    staleTime: 60_000,
  })

export const userReplyCountQuery = (userId: string, search: UserPageSearch) =>
  queryOptions({
    queryKey: ['CountUserReplies', userId, search],
    queryFn: () => countUserReplies({ data: { userId, search } }),
    staleTime: 60_000,
  })

export const userCommentsQuery = (userId: string, search: UserPageSearch) =>
  infiniteQueryOptions({
    queryKey: ['ListUserComments', userId, search],
    queryFn: ({ pageParam }) =>
      listUserComments({ data: { userId, search, after: pageParam } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor,
    staleTime: 60_000,
  })
