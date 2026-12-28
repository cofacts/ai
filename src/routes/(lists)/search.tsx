import { useEffect, useId, useRef, useState } from 'react'
import { msg } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { Link, createFileRoute } from '@tanstack/react-router'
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
import { ReplyList } from './-components/ReplyList'
import { ReplyVotes } from './-components/ReplyVotes'
import {
  SEARCH_STATUSES,
  needsVisitor,
  searchArticleVariables,
  searchReplyVariables,
} from './-lib'
import { topicsQuery } from './-topics.functions'
import type { BadgeGroup, FilterSearch } from './-components/ArticleListFilters'
import type {
  ArticleListSearch,
  SearchPageSearch,
  SearchType,
} from '@/lib/search-params'
import { getPageMeta } from '@/lib/i18n/pageMeta'
import { graphql } from '@/server/gql'
import { cofactsExec } from '@/server/cofacts.server'
import { getVisitorId } from '@/server/visitor.server'
import { useAuth } from '@/lib/auth'
import { countCitations } from '@/lib/citations'
import {
  articleListDefaults,
  searchPageSearch,
  searchPageSearchSchema,
} from '@/lib/search-params'
import { seedListVotes } from '@/lib/articleReplyVote'
import { Input } from '@/components/ui/input'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { cn } from '@/lib/utils'

/**
 * /search — 搜尋: the messages (`type=messages`) or the replies (`type=replies`) that match `q`,
 * best match first, as on rumors-site. People paste a whole message they received; its line
 * breaks become spaces. Without `q` the page shows the box and a hint, and no list.
 *
 * Messages use /articles' cards and filters, without 格式 and 排序 (the order is the match).
 * Replies are listed one each, under the first message they answer, with /replies' cards;
 * their filters are 我查核過的 and 被認為, the type of the reply itself.
 */

export const MESSAGES_PAGE_SIZE = 25
export const REPLIES_PAGE_SIZE = 10

const GROUPS: Record<SearchType, ReadonlyArray<BadgeGroup>> = {
  messages: ['status', 'replyType', 'topic'],
  replies: ['status', 'replyType'],
}

const readSearch = (input: unknown) => {
  const { search, after } = (input ?? {}) as {
    search?: unknown
    after?: unknown
  }
  return {
    search: searchPageSearchSchema.parse(search ?? {}),
    after: typeof after === 'string' && after ? after : undefined,
  }
}

/** An IMAGE's thumbnail. VIDEO's is still the whole video until rumors-api#326; AUDIO has none. */
const thumbnail = (node: {
  articleType: string
  attachmentUrl?: string | null
}) => (node.articleType === 'IMAGE' ? (node.attachmentUrl ?? null) : null)

export const searchMessages = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(async ({ data: { search, after } }) => {
    const now = new Date()
    const userId = needsVisitor(search) ? await getVisitorId() : undefined
    const { ListArticles: list } = await cofactsExec(
      graphql(`
        query SearchMessages(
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
      {
        ...searchArticleVariables(search, { userId }),
        after,
        first: MESSAGES_PAGE_SIZE,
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
        replyCount: node.replyCount,
        replyRequestCount: node.replyRequestCount ?? 0,
        thumbnailUrl: thumbnail(node),
      })),
      // A short page is the last one.
      nextCursor:
        edges.length < MESSAGES_PAGE_SIZE
          ? undefined
          : edges[edges.length - 1]?.cursor,
    }
  })

export const searchReplies = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(async ({ data: { search, after } }) => {
    const now = new Date()
    const loggedIn = needsVisitor(search) && !!(await getVisitorId())
    const { ListReplies: list } = await cofactsExec(
      graphql(`
        query SearchReplies(
          $filter: ListReplyFilter
          $orderBy: [ListReplyOrderBy]
          $after: String
          $first: Int
        ) {
          ListReplies(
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
                type
                text
                # 被引用 N 次. Every status, to tell when rumors-api cut the list
                # short: see countCitations.
                citations: articleReplies(
                  statuses: [NORMAL, DELETED, BLOCKED]
                ) {
                  status
                }
                articleReplies(statuses: [NORMAL]) {
                  createdAt
                  userId
                  ownVote
                  positiveFeedbackCount
                  negativeFeedbackCount
                  user {
                    name
                    avatarUrl
                    avatarType
                    avatarData
                    level
                  }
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
        }
      `),
      {
        ...searchReplyVariables(search, { loggedIn }),
        after,
        first: REPLIES_PAGE_SIZE,
      },
    )
    const edges = list?.edges ?? []
    return {
      now: now.toISOString(),
      totalCount: list?.totalCount ?? 0,
      // A reply that no message uses any more has nothing to show it under, as on rumors-site.
      items: edges.flatMap(({ node: reply }) => {
        const [first] = reply.articleReplies
        const article = first?.article
        if (!first || !article) return []
        return [
          {
            id: article.id,
            listKey: reply.id,
            text: article.text ?? '',
            articleType: article.articleType,
            createdAt: article.createdAt ?? '',
            replyRequestCount: article.replyRequestCount ?? 0,
            thumbnailUrl: thumbnail(article),
            replies: [
              {
                id: reply.id,
                replyType: reply.type,
                text: reply.text ?? '',
                // When the reply was added to this message.
                createdAt: first.createdAt ?? '',
                ...countCitations(reply.citations),
                positiveCount: first.positiveFeedbackCount,
                negativeCount: first.negativeFeedbackCount,
                ownVote:
                  first.ownVote === 'UPVOTE' || first.ownVote === 'DOWNVOTE'
                    ? first.ownVote
                    : null,
                authorId: first.userId,
                author: {
                  name: first.user?.name ?? null,
                  avatarUrl: first.user?.avatarUrl ?? null,
                  avatarType: first.user?.avatarType ?? null,
                  avatarData: first.user?.avatarData ?? null,
                  level: first.user?.level ?? null,
                },
              },
            ],
          },
        ]
      }),
      nextCursor:
        edges.length < REPLIES_PAGE_SIZE
          ? undefined
          : edges[edges.length - 1]?.cursor,
    }
  })

/** How many messages or replies match, for 顯示 N 則結果 in the mobile filter panel. */
export const countSearch = createServerFn({ method: 'GET' })
  .validator(readSearch)
  .handler(async ({ data: { search } }) => {
    if (search.type === 'replies') {
      const loggedIn = needsVisitor(search) && !!(await getVisitorId())
      const { filter } = searchReplyVariables(search, { loggedIn })
      const data = await cofactsExec(
        graphql(`
          query CountSearchReplies($filter: ListReplyFilter) {
            ListReplies(filter: $filter) {
              totalCount
            }
          }
        `),
        { filter },
      )
      return data.ListReplies?.totalCount ?? 0
    }
    const userId = needsVisitor(search) ? await getVisitorId() : undefined
    const { filter } = searchArticleVariables(search, { userId })
    const data = await cofactsExec(
      graphql(`
        query CountSearchMessages($filter: ListArticleFilter) {
          ListArticles(filter: $filter) {
            totalCount
          }
        }
      `),
      { filter },
    )
    return data.ListArticles?.totalCount ?? 0
  })

// queryKey = [GraphQL operation name, variables]; key and queryFn live together.
export const searchMessagesQuery = (search: SearchPageSearch) =>
  infiniteQueryOptions({
    queryKey: ['SearchMessages', search],
    queryFn: ({ pageParam }) =>
      searchMessages({ data: { search, after: pageParam } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor,
    staleTime: 60_000,
  })

export const searchRepliesQuery = (search: SearchPageSearch) =>
  infiniteQueryOptions({
    queryKey: ['SearchReplies', search],
    queryFn: async ({ pageParam, client }) => {
      const startedAt = Date.now()
      const page = await searchReplies({ data: { search, after: pageParam } })
      seedListVotes(client, page.items, startedAt)
      return page
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor,
    staleTime: 60_000,
  })

export const searchCountQuery = (search: SearchPageSearch) =>
  queryOptions({
    queryKey: ['CountSearch', search],
    queryFn: () => countSearch({ data: { search } }),
    staleTime: 60_000,
  })

/** The filters take /articles' search; this page's fills the fields it has. */
const asListSearch = (search: SearchPageSearch): ArticleListSearch => ({
  ...articleListDefaults,
  status: search.status,
  replyType: search.replyType,
  topic: search.topic,
  period: search.period,
  from: search.from,
  to: search.to,
})

export const Route = createFileRoute('/(lists)/search')({
  ...searchPageSearch,
  loaderDeps: ({ search }) => search,
  // Awaited so a failed query reaches the router (500 + error component) instead of an empty
  // 200. Without a keyword there is nothing to load.
  loader: async ({ context, deps }) => {
    const meta = await getPageMeta(context.locale, {
      title: msg`Search`,
      description: msg`Paste a message you received to search the suspicious messages people reported to Cofacts and the fact-check replies from volunteer editors.`,
    })
    if (deps.q && deps.type === 'replies') {
      await context.queryClient.ensureInfiniteQueryData(
        searchRepliesQuery(deps),
      )
    } else if (deps.q) {
      // Topics are left to SearchFilters' useQuery, which fetches them after hydration. In the
      // cache before that, they would enable 主題 while the HTML has it disabled, and React
      // does not fix attributes that differ at hydration.
      await context.queryClient.ensureInfiniteQueryData(
        searchMessagesQuery(deps),
      )
    }
    return { meta }
  },
  head: ({ loaderData }) => ({ meta: loaderData?.meta }),
  component: SearchPage,
})

function SearchPage() {
  const { t } = useLingui()
  const search = Route.useSearch()

  return (
    // Desktop: 4px between the page's sections, as /articles.
    <main className="flex w-full flex-1 flex-col bg-surface-raised md:py-spacing-4">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col px-spacing-20 md:gap-spacing-4 md:px-0">
        <h1 className="pt-spacing-24 pb-spacing-16 text-type-heading-m text-text-primary md:pt-spacing-48 md:pb-spacing-20">
          {t`Search results`}
        </h1>
        <SearchBox q={search.q} type={search.type} />
        <TypeLinks type={search.type} />
        {search.q ? (
          search.type === 'replies' ? (
            <ReplyResults search={search} />
          ) : (
            <MessageResults search={search} />
          )
        ) : (
          <p className="py-spacing-48 text-center text-type-body-m text-text-secondary">
            {t`Paste a message you received, or type some words from it, to find it and its fact-checks.`}
          </p>
        )}
      </div>
    </main>
  )
}

/**
 * The keyword box (Penpot Base/Input, the icon version): a search icon on the left and, once
 * something is typed, a clear button on the right. It is a GET form to this page with a
 * single-line search field, so Enter searches before the page is interactive too (and not
 * while an input method is composing); once it is, submitting navigates on the client and keeps
 * the filters. A pasted message's line breaks become spaces, as they do in the search anyway.
 */
function SearchBox({ q, type }: { q: string; type: SearchType }) {
  const { t } = useLingui()
  const navigate = Route.useNavigate()
  const id = useId()
  const ref = useRef<HTMLInputElement>(null)
  const [hasValue, setHasValue] = useState(q !== '')
  // Back and links change `q` without remounting the page: show the keyword being searched. Only
  // when `q` changes, so that what was typed before hydration stays.
  const shownQ = useRef(q)
  useEffect(() => {
    if (ref.current && shownQ.current !== q) ref.current.value = q
    shownQ.current = q
    setHasValue(!!ref.current?.value)
  }, [q])

  return (
    <form
      role="search"
      action="/search"
      onSubmit={(e) => {
        e.preventDefault()
        const value = ref.current?.value ?? ''
        // The schema cleans and caps the keyword.
        void navigate({ search: (prev) => ({ ...prev, q: value }) })
      }}
    >
      <label htmlFor={id} className="sr-only">
        {t`Message or words to search for`}
      </label>
      <div className="relative">
        <MaterialIcon
          name="search"
          className="pointer-events-none absolute top-1/2 left-spacing-12 -translate-y-1/2 text-icon-muted"
        />
        <Input
          ref={ref}
          id={id}
          name="q"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          defaultValue={q}
          onChange={(e) => setHasValue(e.currentTarget.value !== '')}
          placeholder={t`Paste a message or type some words`}
          className="min-h-[46px] bg-surface-base py-spacing-8 pr-[44px] pl-[44px] text-type-body-m [&::-webkit-search-cancel-button]:hidden"
        />
        {hasValue && (
          <button
            type="button"
            aria-label={t`Clear`}
            className="absolute top-1/2 right-spacing-8 flex size-spacing-32 -translate-y-1/2 items-center justify-center rounded-radius-5 text-icon-muted hover:text-text-primary"
            onClick={() => {
              if (ref.current) ref.current.value = ''
              setHasValue(false)
              ref.current?.focus()
            }}
          >
            <MaterialIcon name="close" />
          </button>
        )}
      </div>
      {type !== 'messages' && <input type="hidden" name="type" value={type} />}
    </form>
  )
}

const TYPE_LABELS = {
  messages: msg({ message: 'Messages', context: 'search type' }),
  replies: msg({ message: 'Replies', context: 'search type' }),
}

/**
 * 訊息 / 回應: links, not a tablist, since each is a URL (Back returns to the other). They look
 * like the Tabs component: a row over a 1px rule, the current one underlined and bold.
 */
function TypeLinks({ type }: { type: SearchType }) {
  const { t } = useLingui()
  return (
    // Mobile: 16px down to 時間, which /articles has under its title; desktop filters bring their own.
    <nav
      aria-label={t`Search in`}
      className="pt-spacing-16 pb-spacing-16 md:pb-0"
    >
      <ul className="flex border-b border-border-subtle">
        {(['messages', 'replies'] as const).map((value) => (
          <li key={value} className="flex-1 md:flex-none">
            <Link
              to="/search"
              search={(prev) => ({ ...prev, type: value })}
              // Match search exactly: type=messages is stripped as default, so its search
              // is a subset of type=replies and would also get aria-current="page".
              activeOptions={{ exact: true }}
              aria-current={type === value ? 'page' : undefined}
              className={cn(
                '-mb-px flex min-h-[44px] items-center justify-center border-b-2 border-transparent px-spacing-24 text-type-ui-m whitespace-nowrap text-text-secondary',
                'hover:text-text-primary aria-[current=page]:border-border-accent aria-[current=page]:text-type-ui-m-bold aria-[current=page]:text-text-primary',
              )}
            >
              {t(TYPE_LABELS[value])}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** The filters of either search type, with the mobile panel's count. */
function SearchFilters({ search }: { search: SearchPageSearch }) {
  const navigate = Route.useNavigate()
  const { user } = useAuth()
  // Filling the filter only: a failure leaves 主題 disabled instead of failing the page.
  const topics = useQuery({
    ...topicsQuery,
    enabled: search.type === 'messages',
  }).data
  // The mobile panel's choices, counted for 顯示 N 則結果 while it is open.
  const [draft, setDraft] = useState<FilterSearch | null>(null)
  const draftCount = useQuery({
    ...searchCountQuery(
      draft ? searchPageSearchSchema.parse({ ...search, ...draft }) : search,
    ),
    enabled: draft !== null,
    placeholderData: keepPreviousData,
  })

  return (
    <ArticleListFilters
      search={asListSearch(search)}
      statuses={SEARCH_STATUSES[search.type]}
      sorts={[]}
      groups={GROUPS[search.type]}
      topics={topics ?? []}
      loggedIn={!!user}
      onChange={(update) =>
        // From the latest search, so quick clicks add up. The route's schema drops what this
        // page does not take (格式, 排序).
        void navigate({
          search: (prev) => ({
            ...prev,
            ...(update(asListSearch(prev)) as Partial<SearchPageSearch>),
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
  )
}

function MessageResults({ search }: { search: SearchPageSearch }) {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useSuspenseInfiniteQuery(searchMessagesQuery(search))
  return (
    <>
      <SearchFilters search={search} />
      <ArticleList
        items={data.pages.flatMap((page) => page.items)}
        totalCount={data.pages[0]?.totalCount ?? 0}
        now={data.pages[0]?.now ?? new Date(0).toISOString()}
        hasMore={hasNextPage}
        loadingMore={isFetchingNextPage}
        onLoadMore={() => void fetchNextPage()}
      />
    </>
  )
}

function ReplyResults({ search }: { search: SearchPageSearch }) {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useSuspenseInfiniteQuery(searchRepliesQuery(search))
  return (
    <>
      <SearchFilters search={search} />
      <ReplyList
        unit="reply"
        items={data.pages.flatMap((page) => page.items)}
        totalCount={data.pages[0]?.totalCount ?? 0}
        now={data.pages[0]?.now ?? new Date(0).toISOString()}
        hasMore={hasNextPage}
        loadingMore={isFetchingNextPage}
        onLoadMore={() => void fetchNextPage()}
        renderFeedback={(articleId, reply) => (
          <ReplyVotes articleId={articleId} reply={reply} />
        )}
      />
    </>
  )
}
