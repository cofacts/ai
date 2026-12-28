import { useState } from 'react'
import { msg } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useQuery,
  useSuspenseInfiniteQuery,
} from '@tanstack/react-query'

import { ArticleList } from './-components/ArticleList'
import { ArticleListFilters } from './-components/ArticleListFilters'
import { SubscribeMenu } from './-components/SubscribeMenu'
import { topicsQuery } from './-topics.functions'
import {
  ARTICLE_LIST_STATUSES,
  articleListVariables,
  needsVisitor,
} from './-lib'
import type { FilterSearch } from './-components/ArticleListFilters'
import type { ArticleListSearch } from '@/lib/search-params'
import { getPageMeta } from '@/lib/i18n/pageMeta'
import { graphql } from '@/server/gql'
import { cofactsExec } from '@/server/cofacts.server'
import { getVisitorId } from '@/server/visitor.server'
import { getFeedUrl } from '@/server/feed.server'
import { useAuth } from '@/lib/auth'
import {
  ARTICLE_SORTS,
  articleListSearch,
  articleListSearchSchema,
} from '@/lib/search-params'

/**
 * /articles — 可疑訊息 (Penpot `Doubious Message-1440` / `Doubious Message-Mobile`): the messages
 * people reported, filtered and sorted by the search params, 25 at a time.
 */

export const PAGE_SIZE = 25

const readSearch = (input: unknown) => {
  const { search, after } = (input ?? {}) as {
    search?: unknown
    after?: unknown
  }
  return {
    search: articleListSearchSchema.parse(search ?? {}),
    after: typeof after === 'string' && after ? after : undefined,
  }
}

export const listArticles = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(async ({ data: { search, after } }) => {
    const now = new Date()
    const userId = needsVisitor(search) ? await getVisitorId() : undefined
    const { ListArticles: list } = await cofactsExec(
      graphql(`
        query ListArticles(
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
                replyCount
                replyRequestCount
                attachmentUrl(variant: THUMBNAIL)
              }
            }
          }
        }
      `),
      { ...articleListVariables(search, { userId }), after, first: PAGE_SIZE },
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
        replyCount: node.replyCount,
        replyRequestCount: node.replyRequestCount ?? 0,
        // Only IMAGE: for VIDEO it is still the whole video until rumors-api#326, and AUDIO
        // has none.
        thumbnailUrl:
          node.articleType === 'IMAGE' ? (node.attachmentUrl ?? null) : null,
      })),
      // A short page is the last one.
      nextCursor:
        edges.length < PAGE_SIZE ? undefined : edges[edges.length - 1]?.cursor,
    }
  })

export const countArticles = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(async ({ data: { search } }) => {
    const userId = needsVisitor(search) ? await getVisitorId() : undefined
    const { filter } = articleListVariables(search, { userId })
    const data = await cofactsExec(
      graphql(`
        query CountArticles($filter: ListArticleFilter) {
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
export const articlesFeedUrl = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(async ({ data: { search } }) => {
    const userId = needsVisitor(search) ? await getVisitorId() : undefined
    return getFeedUrl(articleListVariables(search, { userId, forFeed: true }))
  })

// queryKey = [GraphQL operation name, variables]; key and queryFn live together.
export const articlesQuery = (search: ArticleListSearch) =>
  infiniteQueryOptions({
    queryKey: ['ListArticles', search],
    queryFn: ({ pageParam }) =>
      listArticles({ data: { search, after: pageParam } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor,
    staleTime: 60_000,
  })

export const articleCountQuery = (search: ArticleListSearch) =>
  queryOptions({
    queryKey: ['CountArticles', search],
    queryFn: () => countArticles({ data: { search } }),
    staleTime: 60_000,
  })

// The URL carries the visitor's id for the 我… filters, so the key holds who is logged in too: after
// logging out in the same tab, 訂閱本頁 loads the URL again instead of the previous user's.
export const articlesFeedQuery = (
  search: ArticleListSearch,
  userId: string | null,
) =>
  queryOptions({
    queryKey: ['ArticlesFeedUrl', search, userId],
    queryFn: () => articlesFeedUrl({ data: { search } }),
    staleTime: Infinity,
  })

export const Route = createFileRoute('/(lists)/articles')({
  ...articleListSearch,
  loaderDeps: ({ search }) => search,
  // Awaited so a failed query reaches the router (500 + error component) instead of an empty
  // 200. Topics are left to ArticlesPage's useQuery, which fetches them after hydration. Had
  // they reached the cache before hydration, the first client render would enable 主題 while
  // the HTML has it disabled, and React does not fix attributes that differ at hydration.
  loader: async ({ context, deps }) => {
    await context.queryClient.ensureInfiniteQueryData(articlesQuery(deps))
    return {
      meta: await getPageMeta(context.locale, {
        title: msg`Dubious Messages`,
        description: msg`Suspicious messages people reported to Cofacts, with fact-check replies from volunteer editors.`,
      }),
    }
  },
  head: ({ loaderData }) => ({ meta: loaderData?.meta }),
  component: ArticlesPage,
})

function ArticlesPage() {
  const { t } = useLingui()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { user } = useAuth()
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useSuspenseInfiniteQuery(articlesQuery(search))
  const now = data.pages[0]?.now ?? new Date(0).toISOString()
  // Filling the filter only: a failure leaves 主題 disabled instead of failing the page.
  const topics = useQuery(topicsQuery).data ?? []
  // The mobile panel's choices, counted for 顯示 N 則結果 while it is open.
  const [draft, setDraft] = useState<FilterSearch | null>(null)
  const draftCount = useQuery({
    // The panel only offers this page's choices; parsing makes the type say so.
    ...articleCountQuery(draft ? articleListSearchSchema.parse(draft) : search),
    enabled: draft !== null,
    placeholderData: keepPreviousData,
  })
  // Loaded with the page, so 訂閱本頁 has the feed link when it opens.
  const feed = useQuery(articlesFeedQuery(search, user?.id ?? null))

  return (
    // Desktop: 4px between the page's sections (nav, title, filters, list, footer), as in Penpot.
    <main className="flex w-full flex-1 flex-col bg-surface-raised md:py-spacing-4">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col px-spacing-20 md:gap-spacing-4 md:px-0">
        <div className="flex items-center justify-between gap-spacing-16 pt-spacing-24 pb-spacing-16 md:pt-spacing-48 md:pb-spacing-20">
          <h1 className="text-type-heading-m text-text-primary">
            {t`Dubious Messages`}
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
          statuses={ARTICLE_LIST_STATUSES}
          sorts={ARTICLE_SORTS}
          topics={topics}
          loggedIn={!!user}
          onChange={(update) =>
            // From the latest search, so quick clicks add up. A new filter keeps the page where
            // it is: the list below is what changes.
            void navigate({
              search: (prev) => ({
                ...prev,
                // The filters offer only this page's sorts.
                ...(update(prev) as Partial<ArticleListSearch>),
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
        <ArticleList
          items={data.pages.flatMap((page) => page.items)}
          totalCount={data.pages[0]?.totalCount ?? 0}
          now={now}
          hasMore={hasNextPage}
          loadingMore={isFetchingNextPage}
          onLoadMore={() => void fetchNextPage()}
        />
      </div>
    </main>
  )
}
