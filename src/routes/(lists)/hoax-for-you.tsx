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
import { hoaxForYouVariables } from './-lib'
import type { BadgeGroup, FilterSearch } from './-components/ArticleListFilters'
import type { ArticleListSearch, HoaxForYouSearch } from '@/lib/search-params'
import { getPageMeta } from '@/lib/i18n/pageMeta'
import { graphql } from '@/server/gql'
import { cofactsExec } from '@/server/cofacts.server'
import { getFeedUrl } from '@/server/feed.server'
import {
  articleListDefaults,
  hoaxForYouSearch,
  hoaxForYouSearchSchema,
} from '@/lib/search-params'

/**
 * /hoax-for-you — 等你來答: messages two or more people reported that still have no useful reply,
 * for editors to pick one to answer. The layout is /articles' with only 時間 and 主題, as on
 * rumors-site: the conditions and the order are fixed. 25 at a time.
 */

export const PAGE_SIZE = 25

/** Only 主題 among the badge rows; 時間 sits above them. */
const GROUPS: ReadonlyArray<BadgeGroup> = ['topic']

const readSearch = (input: unknown) => {
  const { search, after } = (input ?? {}) as {
    search?: unknown
    after?: unknown
  }
  return {
    search: hoaxForYouSearchSchema.parse(search ?? {}),
    after: typeof after === 'string' && after ? after : undefined,
  }
}

export const listHoaxForYou = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(async ({ data: { search, after } }) => {
    const now = new Date()
    const { ListArticles: list } = await cofactsExec(
      graphql(`
        query ListHoaxForYou(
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
      { ...hoaxForYouVariables(search), after, first: PAGE_SIZE },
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

export const countHoaxForYou = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(async ({ data: { search } }) => {
    const { filter } = hoaxForYouVariables(search)
    const data = await cofactsExec(
      graphql(`
        query CountHoaxForYou($filter: ListArticleFilter) {
          ListArticles(filter: $filter) {
            totalCount
          }
        }
      `),
      { filter },
    )
    return data.ListArticles?.totalCount ?? 0
  })

// The RSS feed of the list as filtered. Nothing here depends on who is logged in.
export const hoaxForYouFeedUrl = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(({ data: { search } }) => getFeedUrl(hoaxForYouVariables(search)))

// queryKey = [GraphQL operation name, variables]; key and queryFn live together.
export const hoaxForYouQuery = (search: HoaxForYouSearch) =>
  infiniteQueryOptions({
    queryKey: ['ListHoaxForYou', search],
    queryFn: ({ pageParam }) =>
      listHoaxForYou({ data: { search, after: pageParam } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor,
    staleTime: 60_000,
  })

export const hoaxForYouCountQuery = (search: HoaxForYouSearch) =>
  queryOptions({
    queryKey: ['CountHoaxForYou', search],
    queryFn: () => countHoaxForYou({ data: { search } }),
    staleTime: 60_000,
  })

export const hoaxForYouFeedQuery = (search: HoaxForYouSearch) =>
  queryOptions({
    queryKey: ['HoaxForYouFeedUrl', search],
    queryFn: () => hoaxForYouFeedUrl({ data: { search } }),
    staleTime: Infinity,
  })

/**
 * The filters take /articles' search; this page's fills the fields it has. Only those: the route
 * keeps params it does not own (`?status=` from an /articles link) as the raw text, which must
 * not reach the filters in place of /articles' lists.
 */
export const asListSearch = ({
  topic,
  period,
  from,
  to,
}: HoaxForYouSearch): ArticleListSearch => ({
  ...articleListDefaults,
  topic,
  period,
  from,
  to,
})

export const Route = createFileRoute('/(lists)/hoax-for-you')({
  ...hoaxForYouSearch,
  loaderDeps: ({ search }) => search,
  // Awaited so a failed query reaches the router (500 + error component) instead of an empty
  // 200. Topics are left to HoaxForYouPage's useQuery, which fetches them after hydration. Had
  // they reached the cache before hydration, the first client render would enable 主題 while
  // the HTML has it disabled, and React does not fix attributes that differ at hydration.
  loader: async ({ context, deps }) => {
    await context.queryClient.ensureInfiniteQueryData(hoaxForYouQuery(deps))
    return {
      meta: await getPageMeta(context.locale, {
        title: msg`Hoax for you`,
        description: msg`Suspicious messages on Cofacts that several people reported and that have no good reply yet. Pick one to fact-check.`,
      }),
    }
  },
  head: ({ loaderData }) => ({ meta: loaderData?.meta }),
  component: HoaxForYouPage,
})

function HoaxForYouPage() {
  const { t } = useLingui()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useSuspenseInfiniteQuery(hoaxForYouQuery(search))
  const now = data.pages[0]?.now ?? new Date(0).toISOString()
  // Filling the filter only: a failure leaves 主題 disabled instead of failing the page.
  const topics = useQuery(topicsQuery).data ?? []
  // The mobile panel's choices, counted for 顯示 N 則結果 while it is open.
  const [draft, setDraft] = useState<FilterSearch | null>(null)
  const draftCount = useQuery({
    // The panel only offers 主題; parsing makes the type say so.
    ...hoaxForYouCountQuery(
      draft ? hoaxForYouSearchSchema.parse(draft) : search,
    ),
    enabled: draft !== null,
    placeholderData: keepPreviousData,
  })
  // Loaded with the page, so 訂閱本頁 has the feed link when it opens.
  const feed = useQuery(hoaxForYouFeedQuery(search))

  return (
    // Desktop: 4px between the page's sections (nav, title, filters, list, footer), as /articles.
    <main className="flex w-full flex-1 flex-col bg-surface-raised md:py-spacing-4">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col px-spacing-20 md:gap-spacing-4 md:px-0">
        <div className="flex items-center justify-between gap-spacing-16 pt-spacing-24 pb-spacing-16 md:pt-spacing-48 md:pb-spacing-20">
          <h1 className="text-type-heading-m text-text-primary">
            {t`Hoax for you`}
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
          search={asListSearch(search)}
          statuses={[]}
          sorts={[]}
          groups={GROUPS}
          topics={topics}
          // No filter here depends on a login.
          loggedIn={false}
          onChange={(update) =>
            // From the latest search, so quick clicks add up. The filters offer only 時間 and
            // 主題; the mobile panel also sends /articles' empty lists, which the URL leaves out.
            void navigate({
              search: (prev) => ({
                ...prev,
                ...(update(asListSearch(prev)) as Partial<HoaxForYouSearch>),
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
