import { useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseInfiniteQuery,
} from '@tanstack/react-query'
import { ArticleListFilters } from './-components/ArticleListFilters'
import { ReplyList } from './-components/ReplyList'
import { SubscribeMenu } from './-components/SubscribeMenu'
import { REPLY_LIST_STATUSES, needsVisitor, replyListVariables } from './-lib'
import { topicsQuery } from './-topics.functions'

import type { ReplyListReply } from './-components/ReplyList'
import type { ArticleListSearch, ReplyListSearch } from '@/lib/search-params'
import type { ReplyFeedbackVote } from '@/components/ReplyFeedback'
import type {
  ArticleReplyKey,
  listReplyFeedbacks,
} from '@/server/replyFeedback.functions'
import { graphql } from '@/server/gql'
import { cofactsExec } from '@/server/cofacts.server'
import { getVisitorId } from '@/server/visitor.server'
import { getFeedUrl } from '@/server/feed.server'
import { ReplyFeedback } from '@/components/ReplyFeedback'
import { useAuth } from '@/lib/auth'
import { countCitations } from '@/lib/citations'
import { canReportAbuse, getSpamReportUrl } from '@/lib/spamReport'
import {
  replyFeedbacksQuery,
  voteOnReply,
} from '@/server/replyFeedback.functions'
import {
  REPLY_LIST_SORTS,
  replyListSearch,
  replyListSearchSchema,
} from '@/lib/search-params'
import {
  seedArticleReplyVote,
  useArticleReplyVote,
  writeArticleReplyVote,
} from '@/lib/articleReplyVote'

/**
 * /replies — 最新查核 (Penpot `Latest replies` / `Latest replies / Mobile`): the messages that have
 * fact-check replies, each with up to five of its replies, filtered and sorted by the search
 * params, 15 messages at a time.
 */

export const PAGE_SIZE = 15

/** How many replies show under each message. */
export const REPLIES_PER_MESSAGE = 5

const readSearch = (input: unknown) => {
  const { search, after } = (input ?? {}) as {
    search?: unknown
    after?: unknown
  }
  return {
    search: replyListSearchSchema.parse(search ?? {}),
    after: typeof after === 'string' && after ? after : undefined,
  }
}

export const listReplies = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(async ({ data: { search, after } }) => {
    const now = new Date()
    const userId = needsVisitor(search) ? await getVisitorId() : undefined
    const { ListArticles: list } = await cofactsExec(
      graphql(`
        query ListReplies(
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
                  userId
                  positiveFeedbackCount
                  negativeFeedbackCount
                  ownVote
                  user {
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
      { ...replyListVariables(search, { userId }), after, first: PAGE_SIZE },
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
        replies: node.articleReplies
          .flatMap(({ reply, user, ...articleReply }) =>
            reply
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
                      name: user?.name ?? null,
                      avatarUrl: user?.avatarUrl ?? null,
                      avatarType: user?.avatarType ?? null,
                      avatarData: user?.avatarData ?? null,
                      level: user?.level ?? null,
                    },
                  },
                ]
              : [],
          )
          .slice(0, REPLIES_PER_MESSAGE),
      })),
      // A short page is the last one.
      nextCursor:
        edges.length < PAGE_SIZE ? undefined : edges[edges.length - 1]?.cursor,
    }
  })

export const countReplies = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(async ({ data: { search } }) => {
    const userId = needsVisitor(search) ? await getVisitorId() : undefined
    const { filter } = replyListVariables(search, { userId })
    const data = await cofactsExec(
      graphql(`
        query CountReplies($filter: ListArticleFilter) {
          ListArticles(filter: $filter) {
            totalCount
          }
        }
      `),
      { filter },
    )
    return data.ListArticles?.totalCount ?? 0
  })

// The RSS feed of the list as filtered. As on rumors-site, the 我… filters carry the logged-in
// visitor's id, so the feed lists what the page lists.
export const repliesFeedUrl = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(async ({ data: { search } }) => {
    const userId = needsVisitor(search) ? await getVisitorId() : undefined
    return getFeedUrl(replyListVariables(search, { userId }))
  })

// queryKey = [GraphQL operation name, variables]; key and queryFn live together.
export const repliesQuery = (search: ReplyListSearch) =>
  infiniteQueryOptions({
    queryKey: ['ListReplies', search],
    queryFn: async ({ pageParam, client }) => {
      const startedAt = Date.now()
      const page = await listReplies({ data: { search, after: pageParam } })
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

export const replyCountQuery = (search: ReplyListSearch) =>
  queryOptions({
    queryKey: ['CountReplies', search],
    queryFn: () => countReplies({ data: { search } }),
    staleTime: 60_000,
  })

// The URL carries the visitor's id for the 我… filters, so the key holds who is logged in too: after
// logging out in the same tab, 訂閱本頁 loads the URL again instead of the previous user's.
export const repliesFeedQuery = (
  search: ReplyListSearch,
  userId: string | null,
) =>
  queryOptions({
    queryKey: ['RepliesFeedUrl', search, userId],
    queryFn: () => repliesFeedUrl({ data: { search } }),
    staleTime: Infinity,
  })

export const Route = createFileRoute('/(lists)/replies')({
  ...replyListSearch,
  loaderDeps: ({ search }) => search,
  // Awaited so a failed query reaches the router (500 + error component) instead of an empty
  // 200. Topics only fill the filter, so they don't fail the page (prefetchQuery never throws),
  // but they are awaited too, alongside the list. Streamed in after the HTML, they could reach
  // the cache before hydration: the first client render then enables 主題 while the HTML has it
  // disabled, and React does not fix attributes that differ at hydration, so it stayed disabled.
  loader: async ({ context, deps }) => {
    await Promise.all([
      context.queryClient.prefetchQuery(topicsQuery),
      context.queryClient.ensureInfiniteQueryData(repliesQuery(deps)),
    ])
  },
  head: () => ({
    meta: [
      { title: '最新查核訊息 | Cofacts 真的假的' },
      {
        name: 'description',
        content: 'Cofacts 真的假的：志工編輯最近查核的可疑訊息與查核回應。',
      },
    ],
  }),
  component: RepliesPage,
})

function RepliesPage() {
  const { t } = useLingui()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { user } = useAuth()
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useSuspenseInfiniteQuery(repliesQuery(search))
  const now = data.pages[0]?.now ?? new Date(0).toISOString()
  // Filling the filter only: a failure leaves 主題 disabled instead of failing the page.
  const topics = useQuery(topicsQuery).data ?? []
  // The mobile panel's choices, counted for 顯示 N 則結果 while it is open.
  const [draft, setDraft] = useState<ArticleListSearch | null>(null)
  const draftCount = useQuery({
    // The panel only offers this page's choices; parsing makes the type say so.
    ...replyCountQuery(draft ? replyListSearchSchema.parse(draft) : search),
    enabled: draft !== null,
    placeholderData: keepPreviousData,
  })
  // Loaded with the page, so 訂閱本頁 has the feed link when it opens.
  const feed = useQuery(repliesFeedQuery(search, user?.id ?? null))

  return (
    // Desktop: 4px between the page's sections (nav, title, filters, list, footer), as in Penpot.
    <main className="flex w-full flex-1 flex-col bg-surface-raised md:py-spacing-4">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col px-spacing-20 md:gap-spacing-4 md:px-0">
        <div className="flex items-center justify-between gap-spacing-16 pt-spacing-24 pb-spacing-16 md:pt-spacing-48 md:pb-spacing-20">
          <h1 className="text-type-heading-m text-text-primary">
            {t({ message: 'Latest replies', context: 'page heading' })}
          </h1>
          <SubscribeMenu
            feedUrl={feed.data}
            feedError={
              feed.isError
                ? {
                    retrying: feed.isFetching,
                    onRetry: () => void feed.refetch(),
                  }
                : undefined
            }
          />
        </div>
        <ArticleListFilters
          search={search}
          statuses={REPLY_LIST_STATUSES}
          sorts={REPLY_LIST_SORTS}
          topics={topics}
          loggedIn={!!user}
          onChange={(update) =>
            // From the latest search, so quick clicks add up. The filters offer only this page's
            // statuses and sorts, and the route's schema drops anything else.
            void navigate({
              search: (prev) => ({
                ...prev,
                ...(update(prev) as Partial<ReplyListSearch>),
              }),
              resetScroll: false,
            })
          }
          onDraftChange={setDraft}
          // A count kept from an earlier draft is not this draft's: show it as counting.
          draftCount={
            draft && !draftCount.isPlaceholderData ? draftCount.data : undefined
          }
        />
        <ReplyList
          items={data.pages.flatMap((page) => page.items)}
          totalCount={data.pages[0]?.totalCount ?? 0}
          now={now}
          hasMore={hasNextPage}
          loadingMore={isFetchingNextPage}
          onLoadMore={() => void fetchNextPage()}
          renderFeedback={(articleId, reply) => (
            <ReplyVotes articleId={articleId} reply={reply} />
          )}
        />
      </div>
    </main>
  )
}

type ReplyReason = Awaited<ReturnType<typeof listReplyFeedbacks>>[number]

/**
 * Gives each reason a 檢舉 link, as rumors-site does: only for a logged-in viewer, and never on
 * the viewer's own reason or one whose author is unknown. ReplyFeedback shows it only on a reason with a comment.
 */
export function withReportLinks(
  feedbacks: ReadonlyArray<ReplyReason>,
  {
    viewerId,
    articleId,
    replyId,
    url,
  }: ArticleReplyKey & { viewerId: string | undefined; url: string },
): Array<ReplyReason & { reportHref?: string }> {
  return feedbacks.map((feedback) =>
    feedback.userId && canReportAbuse(viewerId, feedback.userId)
      ? {
          ...feedback,
          reportHref: getSpamReportUrl({
            userId: feedback.userId,
            itemType: 'articleReplyFeedback',
            itemId: `${articleId},${replyId}`,
            pageUrl: url,
          }),
        }
      : feedback,
  )
}

/**
 * The votes under one reply: ReplyFeedback, saving votes to rumors-api and loading the reasons
 * when 看理由 opens. Nobody logged in: a vote opens the login, which comes back to this page.
 * You can't vote on a reply you added yourself, as on rumors-site.
 */
function ReplyVotes({
  articleId,
  reply,
}: {
  articleId: string
  reply: ReplyListReply
}) {
  const { user, login } = useAuth()
  const queryClient = useQueryClient()
  const key = { articleId, replyId: reply.id }
  const vote = useMutation({
    mutationFn: (input: ReplyFeedbackVote) =>
      voteOnReply({ data: { ...key, ...input } }),
    onSuccess: (saved) => {
      writeArticleReplyVote(queryClient, key, saved)
      void queryClient.invalidateQueries({
        queryKey: replyFeedbacksQuery(key).queryKey,
      })
    },
  })
  // Every list showing this reply shares these, and a vote changes only them.
  const votes = useArticleReplyVote(key, reply)
  const [reasonsWanted, setReasonsWanted] = useState(false)
  const reasons = useQuery({
    ...replyFeedbacksQuery(key),
    enabled: reasonsWanted,
  })

  return (
    <ReplyFeedback
      className="w-full md:w-auto"
      positiveCount={votes.positiveCount}
      negativeCount={votes.negativeCount}
      ownVote={votes.ownVote}
      voteDisabled={!!user && user.id === reply.authorId}
      onSubmitVote={async (input) => {
        await vote.mutateAsync(input)
      }}
      onLoginRequired={user ? undefined : () => login()}
      reasons={{
        status: !reasonsWanted
          ? 'idle'
          : // 重試 after a failure: still an error until the new answer comes.
            reasons.isPending || (reasons.isError && reasons.isFetching)
            ? 'loading'
            : reasons.isError
              ? 'error'
              : 'success',
        // Reasons load only in the browser, after 看理由 opens, so location is there.
        feedbacks: reasons.data
          ? withReportLinks(reasons.data, {
              ...key,
              viewerId: user?.id,
              url: location.href,
            })
          : [],
      }}
      onLoadReasons={() => {
        // Reopened (or 重試): loads again only if the reasons are stale or the last load failed.
        if (reasonsWanted) {
          if (reasons.isStale || reasons.isError) void reasons.refetch()
        } else setReasonsWanted(true)
      }}
    />
  )
}
