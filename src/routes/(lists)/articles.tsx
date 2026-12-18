import { useState } from 'react'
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
import { articleListVariables, needsVisitor } from './-lib'
import type { ArticleListSearch } from '@/lib/search-params'
import { graphql } from '@/server/gql'
import { cofactsExec } from '@/server/cofacts.server'
import { getVisitorId } from '@/server/visitor.server'
import { useAuth } from '@/lib/auth'
import { articleListSearch, articleListSearchSchema } from '@/lib/search-params'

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

export const listTopics = createServerFn({ method: 'GET' }).handler(
  async () => {
    const data = await cofactsExec(
      graphql(`
        query ListTopics {
          ListCategories(first: 50) {
            edges {
              node {
                id
                title
              }
            }
          }
        }
      `),
    )
    return (data.ListCategories?.edges ?? []).map(({ node }) => ({
      id: node.id,
      title: node.title ?? '',
    }))
  },
)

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

export const topicsQuery = queryOptions({
  queryKey: ['ListTopics'],
  queryFn: () => listTopics(),
  // Topics change rarely.
  staleTime: 60 * 60_000,
})

export const Route = createFileRoute('/(lists)/articles')({
  ...articleListSearch,
  loaderDeps: ({ search }) => search,
  // Awaited so a failed query reaches the router (500 + error component) instead of an empty
  // 200. Topics only fill the filter, so they don't fail the page (prefetchQuery never throws),
  // but they are awaited too, alongside the list. Streamed in after the HTML, they could reach
  // the cache before hydration: the first client render then enables 主題 while the HTML has it
  // disabled, and React does not fix attributes that differ at hydration, so it stayed disabled.
  loader: async ({ context, deps }) => {
    await Promise.all([
      context.queryClient.prefetchQuery(topicsQuery),
      context.queryClient.ensureInfiniteQueryData(articlesQuery(deps)),
    ])
  },
  head: () => ({
    meta: [
      { title: '可疑訊息 | Cofacts 真的假的' },
      {
        name: 'description',
        content:
          'Cofacts 真的假的：網友回報的可疑訊息，以及志工編輯的查核回應。',
      },
    ],
  }),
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
  const [draft, setDraft] = useState<ArticleListSearch | null>(null)
  const draftCount = useQuery({
    ...articleCountQuery(draft ?? search),
    enabled: draft !== null,
    placeholderData: keepPreviousData,
  })

  return (
    // Desktop: 4px between the page's sections (nav, title, filters, list, footer), as in Penpot.
    <main className="flex w-full flex-1 flex-col bg-surface-raised md:py-spacing-4">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col px-spacing-20 md:gap-spacing-4 md:px-0">
        <h1 className="pt-spacing-24 pb-spacing-16 text-type-heading-m text-text-primary md:pt-spacing-48 md:pb-spacing-20">
          {t`Dubious Messages`}
        </h1>
        <ArticleListFilters
          search={search}
          topics={topics}
          loggedIn={!!user}
          onChange={(update) =>
            // From the latest search, so quick clicks add up. A new filter keeps the page where
            // it is: the list below is what changes.
            void navigate({
              search: (prev) => ({ ...prev, ...update(prev) }),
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
