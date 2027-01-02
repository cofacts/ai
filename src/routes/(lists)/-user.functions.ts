// Server functions of the user pages, /user/:slug and /user?id=, which share them: the user, the
// messages they replied to (查核回應 tab) and what they wrote when reporting messages (回報補充 tab).

import { createServerFn } from '@tanstack/react-start'
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'

import { userCommentsFilter, userRepliesVariables } from './-lib'
import { MAX_BIO_LENGTH, MAX_KEY_LENGTH } from './-user.limits'
import type { UserPageSearch } from '@/lib/search-params'
import { graphql } from '@/server/gql'
import { cofactsExec } from '@/server/cofacts.server'
import { countCitations } from '@/lib/citations'
import { seedArticleReplyVote } from '@/lib/articleReplyVote'
import { sanitizeOpenPeepsData } from '@/lib/openPeeps'
import { userPageSearchSchema } from '@/lib/search-params'

/** Messages per page on the 查核回應 tab, as on rumors-site. */
export const REPLIES_PAGE_SIZE = 15

/** Comments per page on the 回報補充 tab, as on rumors-site. */
export const COMMENTS_PAGE_SIZE = 15

const readText = (value: unknown, name: string) => {
  if (typeof value !== 'string' || !value || value.length > MAX_KEY_LENGTH)
    throw new Error(
      `${name} must be text of at most ${MAX_KEY_LENGTH} characters`,
    )
  return value
}

export type UserKey = { id: string } | { slug: string }

export const AVATAR_TYPES = [
  'OpenPeeps',
  'Gravatar',
  'Facebook',
  'Github',
] as const
export type AvatarType = (typeof AVATAR_TYPES)[number]

const normalizeUserPageUser = (user: {
  id: string
  slug?: string | null
  name?: string | null
  bio?: string | null
  appId?: string | null
  avatarUrl?: string | null
  avatarType?: AvatarType | null
  avatarData?: string | null
  level: number
  majorBadgeId?: string | null
  majorBadgeName?: string | null
  majorBadgeImageUrl?: string | null
}) => ({
  id: user.id,
  // rumors-api gives '' or null to a user who has not picked one.
  slug: user.slug || null,
  name: user.name ?? null,
  bio: user.bio ?? null,
  // Came through the LINE bot: rumors-api made up the name and the avatar.
  isChatbotUser: user.appId === 'RUMORS_LINE_BOT',
  avatarUrl: user.avatarUrl ?? null,
  avatarType: user.avatarType ?? null,
  avatarData: user.avatarData ?? null,
  level: user.level,
  majorBadgeId: user.majorBadgeId ?? null,
  majorBadgeName: user.majorBadgeName ?? null,
  majorBadgeImageUrl: user.majorBadgeImageUrl ?? null,
})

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
            appId
            avatarUrl
            avatarType
            avatarData
            level
            majorBadgeId
            majorBadgeName
            majorBadgeImageUrl
          }
        }
      `),
      data,
    )
    if (!user) return null
    return normalizeUserPageUser(user)
  })

export type UserPageUser = NonNullable<Awaited<ReturnType<typeof getUser>>>

/**
 * A user's contributions per day over the last year, with the time they were read. Days without
 * any are left out.
 */
export const getUserContributions = createServerFn({ method: 'GET' })
  .validator((id: string) => readText(id, 'id'))
  .handler(async ({ data: id }) => {
    const { GetUser: user } = await cofactsExec(
      graphql(`
        query GetUserContributions($id: String) {
          GetUser(id: $id) {
            contributions {
              date
              count
            }
          }
        }
      `),
      { id },
    )
    return {
      contributions: (user?.contributions ?? []).flatMap((c) =>
        c?.date ? [{ date: c.date, count: c.count ?? 0 }] : [],
      ),
      now: new Date().toISOString(),
    }
  })

export const userContributionsQuery = (id: string) =>
  queryOptions({
    queryKey: ['GetUserContributions', id],
    queryFn: () => getUserContributions({ data: id }),
    staleTime: 60_000,
  })

/**
 * Updates the logged-in user's name, slug and bio. Leave `bio` out to keep it as it is; an empty
 * string clears it.
 */
export const updateUserProfile = createServerFn({ method: 'POST' })
  .validator((input: { name: string; slug: string; bio?: string }) => {
    const { name, slug, bio } =
      (input as
        | { name?: unknown; slug?: unknown; bio?: unknown }
        | null
        | undefined) ?? {}
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > MAX_KEY_LENGTH
    )
      throw new Error(
        `name must be non-empty text of at most ${MAX_KEY_LENGTH} characters`,
      )
    if (typeof slug !== 'string' || slug.length > MAX_KEY_LENGTH)
      throw new Error(
        `slug must be text of at most ${MAX_KEY_LENGTH} characters`,
      )
    if (
      bio !== undefined &&
      (typeof bio !== 'string' || bio.length > MAX_BIO_LENGTH)
    )
      throw new Error(
        `bio must be text of at most ${MAX_BIO_LENGTH} characters`,
      )
    return { name: name.trim(), slug, bio }
  })
  .handler(async ({ data }) => {
    const { UpdateUser: user } = await cofactsExec(
      graphql(`
        mutation UpdateUserProfile($name: String, $slug: String, $bio: String) {
          UpdateUser(name: $name, slug: $slug, bio: $bio) {
            id
            slug
            name
            bio
            appId
            avatarUrl
            avatarType
            avatarData
            level
            majorBadgeId
            majorBadgeName
            majorBadgeImageUrl
          }
        }
      `),
      data,
    )
    if (!user) throw new Error('Failed to update user profile')
    return normalizeUserPageUser(user)
  })

const isAvatarType = (value: unknown): value is AvatarType =>
  typeof value === 'string' &&
  (AVATAR_TYPES as ReadonlyArray<string>).includes(value)

/**
 * Loads the logged-in user's avatar options and builds preview URLs on the server, so the raw
 * email, Facebook id and GitHub id fields are not returned.
 */
export const getSelfAvatarOptions = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { GetUser: user } = await cofactsExec(
      graphql(`
        query GetSelfAvatarOptions {
          GetUser {
            id
            email
            facebookId
            githubId
            availableAvatarTypes
            avatarType
            avatarData
          }
        }
      `),
    )
    if (!user) return null
    const { createHash } = await import('node:crypto')
    const gravatarUrl = user.email
      ? `https://www.gravatar.com/avatar/${createHash('md5').update(user.email.trim().toLowerCase()).digest('hex')}?s=100&d=identicon&r=g`
      : 'https://www.gravatar.com/avatar/?s=100&d=mp'
    const previews: Partial<Record<AvatarType, string>> = {
      Gravatar: gravatarUrl,
    }
    if (user.facebookId) {
      previews.Facebook = `https://graph.facebook.com/v9.0/${user.facebookId}/picture?height=100`
    }
    if (user.githubId) {
      previews.Github = `https://avatars2.githubusercontent.com/u/${user.githubId}?s=100`
    }
    const availableAvatarTypes = (user.availableAvatarTypes ?? []).filter(
      isAvatarType,
    )
    return {
      id: user.id,
      availableAvatarTypes,
      avatarType: user.avatarType ?? null,
      avatarData: user.avatarData ?? null,
      previews,
    }
  },
)

export type SelfAvatarOptions = NonNullable<
  Awaited<ReturnType<typeof getSelfAvatarOptions>>
>

/** Updates the logged-in user's avatar type and OpenPeeps data. */
export const updateUserAvatar = createServerFn({ method: 'POST' })
  .validator((input: { avatarType: AvatarType; avatarData: string | null }) => {
    const { avatarType, avatarData } =
      (input as
        | { avatarType?: unknown; avatarData?: unknown }
        | null
        | undefined) ?? {}
    if (!isAvatarType(avatarType)) {
      throw new Error('Invalid avatarType')
    }
    if (avatarType === 'OpenPeeps') {
      const sanitized = sanitizeOpenPeepsData(
        typeof avatarData === 'string' ? avatarData : null,
      )
      if (!sanitized) {
        throw new Error('Invalid avatarData')
      }
      return { avatarType, avatarData: JSON.stringify(sanitized) }
    }
    return { avatarType, avatarData: null }
  })
  .handler(async ({ data }) => {
    const { UpdateUser: user } = await cofactsExec(
      graphql(`
        mutation UpdateUserAvatar(
          $avatarType: AvatarTypeEnum
          $avatarData: String
        ) {
          UpdateUser(avatarType: $avatarType, avatarData: $avatarData) {
            id
            avatarUrl
            avatarType
            avatarData
          }
        }
      `),
      data,
    )
    if (!user) throw new Error('Failed to update avatar')
    return {
      id: user.id,
      avatarUrl: user.avatarUrl ?? null,
      avatarType: user.avatarType ?? null,
      avatarData: user.avatarData ?? null,
    }
  })

/** A badge's details by id, or `null` when there is none. */
export const getBadge = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => {
    const { id } = (input as { id?: unknown } | null | undefined) ?? {}
    return { id: readText(id, 'id') }
  })
  .handler(async ({ data }) => {
    const { GetBadge: badge } = await cofactsExec(
      graphql(`
        query GetBadge($id: String!) {
          GetBadge(id: $id) {
            id
            name
            description
            icon
          }
        }
      `),
      data,
    )
    if (!badge) return null
    return {
      id: badge.id ?? data.id,
      name: badge.name ?? null,
      description: badge.description ?? null,
      icon: badge.icon ?? null,
    }
  })

export type UserBadge = NonNullable<Awaited<ReturnType<typeof getBadge>>>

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
 * 查核回應 tab: the messages the user replied to, each with only the user's own replies to it, as on
 * rumors-site.
 */
export const listUserReplies = createServerFn({ method: 'GET' })
  .validator(readList)
  .handler(async ({ data: { userId, search, after } }) => {
    const now = new Date()
    const { ListArticles: list } = await cofactsExec(
      graphql(`
        query ListUserReplies(
          $userId: String!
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
                articleReplies(statuses: [NORMAL], userId: $userId) {
                  createdAt
                  userId
                  positiveFeedbackCount
                  negativeFeedbackCount
                  ownVote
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
        userId,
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
        // A JPEG for IMAGE and VIDEO. Null for AUDIO, and for a VIDEO without one yet.
        thumbnailUrl: node.attachmentUrl ?? null,
        replies: node.articleReplies.flatMap(
          ({ reply, user, ...articleReply }) =>
            reply && user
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
                    // The logged-in user's vote; rumors-api reads the session token.
                    ownVote:
                      articleReply.ownVote === 'UPVOTE' ||
                      articleReply.ownVote === 'DOWNVOTE'
                        ? articleReply.ownVote
                        : null,
                    // Who added the reply to this message: they can't vote on it.
                    authorId: articleReply.userId,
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

/** How many messages the 查核回應 tab's filters match: 顯示 N 則結果 in the mobile panel. */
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
 * 回報補充 tab: what the user wrote when reporting messages, newest first, each with its message. A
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
                  replyCount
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
          replyCount: article.replyCount,
          thumbnailUrl: article.attachmentUrl ?? null,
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

export const badgeQuery = (id: string) =>
  queryOptions({
    queryKey: ['GetBadge', id],
    queryFn: () => getBadge({ data: { id } }),
    staleTime: 5 * 60_000,
  })

export const selfAvatarOptionsQuery = (userId: string) =>
  queryOptions({
    queryKey: ['GetSelfAvatarOptions', userId],
    queryFn: () => getSelfAvatarOptions(),
    staleTime: 60_000,
  })

export const userRepliesQuery = (userId: string, search: UserPageSearch) =>
  infiniteQueryOptions({
    queryKey: ['ListUserReplies', userId, search],
    queryFn: async ({ pageParam, client }) => {
      const startedAt = Date.now()
      const page = await listUserReplies({
        data: { userId, search, after: pageParam },
      })
      // Only in the browser. The server's cache is serialized into the HTML, where a copy per
      // reply would carry each vote twice; until a list seeds them, the page reads the list's.
      if (typeof window !== 'undefined')
        for (const item of page.items)
          for (const reply of item.replies)
            seedArticleReplyVote(
              client,
              { articleId: item.id, replyId: reply.id },
              reply,
              startedAt,
            )
      return page
    },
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
