import { useState } from 'react'
import { msg } from '@lingui/core/macro'
import { Trans, useLingui } from '@lingui/react/macro'
import {
  Link,
  createFileRoute,
  notFound,
  redirect,
} from '@tanstack/react-router'
import {
  keepPreviousData,
  useQuery,
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from '@tanstack/react-query'

import { ArticleListFilters } from './-components/ArticleListFilters'
import { BadgeDialog } from './-components/BadgeDialog'
import { CommentList } from './-components/CommentList'
import { ReplyList } from './-components/ReplyList'
import { USER_REPLY_SORT_LABELS } from './-lib'
import { topicsQuery } from './-topics.functions'
import {
  MAX_KEY_LENGTH,
  badgeQuery,
  userCommentsQuery,
  userQuery,
  userRepliesQuery,
  userReplyCountQuery,
} from './-user.functions'
import type { ReactNode } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import type {
  BadgeGroup,
  FilterSearch,
  SearchUpdate,
} from './-components/ArticleListFilters'
import type { UserPageUser } from './-user.functions'
import type { UserPageSearch, UserTab } from '@/lib/search-params'
import type { Locale } from '@/lib/i18n/locale'
import { ReplyVotes } from '@/components/ReplyVotes'
import { UserAvatar } from '@/components/UserAvatar'
import { Button } from '@/components/ui/button'
import { getI18n } from '@/lib/i18n/i18n'
import { getPageTitle } from '@/lib/i18n/pageMeta'
import {
  USER_REPLY_SORTS,
  USER_TABS,
  articleListDefaults,
  userPageSearch,
  userPageSearchSchema,
} from '@/lib/search-params'
import { COFACTS_LINE_URL } from '@/lib/terms'
import { cn } from '@/lib/utils'

/**
 * /user/:slug — a user's page: who they are, then two tabs, 查核回應 (the messages they replied
 * to, with their replies) and 回報補充 (what they wrote when reporting messages). `?tab=comments`
 * picks the second. Not in Penpot: put together from the list pages.
 *
 * The page is found by the slug the user picked. A user without one has /user?id= instead, which
 * renders the same page (UserPage below).
 */

/** 格式, 被認為 and 主題 on 查核回應; 回報補充 has only 時間. */
const REPLY_GROUPS: ReadonlyArray<BadgeGroup> = ['media', 'replyType', 'topic']

/**
 * Loads what the page's SSR HTML needs: the tab's first page. Topics are left to RepliesTab's
 * useQuery after hydration so a late prefetch cannot leave the 主題 button stuck disabled.
 */
export async function loadUserTab(
  queryClient: QueryClient,
  userId: string,
  search: UserPageSearch,
) {
  if (search.tab === 'comments') {
    await queryClient.ensureInfiniteQueryData(userCommentsQuery(userId, search))
    return
  }
  await queryClient.ensureInfiniteQueryData(userRepliesQuery(userId, search))
}

/** The page's title: the user's name, or that there is no such user, as on rumors-site. */
export async function userPageHead({
  loaderData,
  match,
}: {
  loaderData?: { name: string | null }
  match: { status: string; context: { locale: Locale } }
}) {
  // The loader failed: the site's own title stays.
  if (!loaderData && match.status !== 'notFound') return {}
  const { locale } = match.context
  const i18n = await getI18n(locale)
  const name = loaderData
    ? loaderData.name || i18n._(msg`Anonymous user`)
    : i18n._(msg`User not found`)
  return { meta: [{ title: getPageTitle(locale, name) }] }
}

export const Route = createFileRoute('/(lists)/user/$slug')({
  ...userPageSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, params, deps, location }) => {
    // Longer than any slug, which getUser would refuse: no such user, not a failure.
    if (params.slug.length > MAX_KEY_LENGTH) throw notFound()
    const user = await context.queryClient.ensureQueryData(
      userQuery({ slug: params.slug }),
    )
    if (!user) throw notFound()
    // Asked for by a slug that rumors-api reads as another (a different case or spelling): go
    // to the slug as the user set it. 303, not 301: the user can change the slug, and a
    // permanent redirect would stay in browsers and CDNs.
    if (user.slug !== params.slug) {
      // Every param of the request goes along, the page's and any other (`utm_source`).
      const search = location.search as UserPageSearch
      throw user.slug
        ? redirect({
            to: '/user/$slug',
            params: { slug: user.slug },
            search,
            statusCode: 303,
          })
        : redirect({
            to: '/user',
            search: { ...search, id: user.id },
            statusCode: 303,
          })
    }
    await loadUserTab(context.queryClient, user.id, deps)
    return { name: user.name }
  },
  head: userPageHead,
  component: UserBySlugPage,
})

function UserBySlugPage() {
  const { slug } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: user } = useSuspenseQuery(userQuery({ slug }))
  // The loader made sure there is one.
  if (!user) return null
  return (
    <UserPage
      user={user}
      search={search}
      onSearchChange={(change) =>
        void navigate({
          search: (prev) => ({ ...prev, ...change(prev) }),
          resetScroll: false,
        })
      }
      tabLink={(tab, props) => (
        <Link
          to="/user/$slug"
          params={{ slug }}
          // A tab starts without filters, as on rumors-site.
          search={{ tab }}
          activeOptions={{ exact: true }}
          {...props}
        />
      )}
    />
  )
}

type TabLinkProps = {
  className: string
  'aria-current': 'page' | undefined
  children: ReactNode
}

/**
 * The page under both routes. Each route passes its own search and its own links, since the
 * user is found by slug on one and by id on the other.
 */
export function UserPage({
  user,
  search,
  onSearchChange,
  tabLink,
}: {
  user: UserPageUser
  search: UserPageSearch
  /** Applies a change to the search params, from the latest ones. */
  onSearchChange: (
    change: (prev: UserPageSearch) => Partial<UserPageSearch>,
  ) => void
  /** A link to one tab of this page. */
  tabLink: (tab: UserTab, props: TabLinkProps) => ReactNode
}) {
  const { t } = useLingui()
  const name = user.name || t`Anonymous user`
  const [badgeOpen, setBadgeOpen] = useState(false)
  const badgeDetail = useQuery({
    ...badgeQuery(user.majorBadgeId ?? ''),
    enabled: badgeOpen && Boolean(user.majorBadgeId),
  })
  const hasMajorBadge = Boolean(user.majorBadgeName || user.majorBadgeImageUrl)
  const tabLabels: Record<UserTab, string> = {
    replies: t`Replied messages`,
    comments: t`Comments`,
  }

  return (
    <main className="flex w-full flex-1 flex-col bg-surface-raised md:py-spacing-4">
      <div className="mx-auto flex w-full max-w-[1080px] flex-col px-spacing-20 md:gap-spacing-4">
        <div className="flex items-center gap-spacing-16 pt-spacing-24 pb-spacing-16 md:gap-spacing-24 md:pt-spacing-48 md:pb-spacing-20">
          <UserAvatar user={{ ...user, name }} size={80} level={user.level} />
          <div className="flex min-w-0 flex-col gap-spacing-8">
            <h1 className="text-type-heading-m wrap-anywhere text-text-primary">
              {name}
            </h1>
            {hasMajorBadge &&
              (user.majorBadgeId ? (
                <Button
                  variant="outline"
                  size="md"
                  onClick={() => setBadgeOpen(true)}
                  aria-label={user.majorBadgeName ? undefined : t`View badge`}
                  className="w-fit gap-spacing-8 bg-surface-base px-spacing-12"
                >
                  {user.majorBadgeImageUrl && (
                    <img
                      src={user.majorBadgeImageUrl}
                      alt=""
                      width={24}
                      height={24}
                      className="size-spacing-24 shrink-0 object-contain"
                    />
                  )}
                  {user.majorBadgeName && <span>{user.majorBadgeName}</span>}
                </Button>
              ) : (
                <div className="inline-flex min-h-[36px] w-fit items-center gap-spacing-8 rounded-radius-5 border border-border-subtle bg-surface-base px-spacing-12 py-spacing-4 text-type-ui-m text-text-primary">
                  {user.majorBadgeImageUrl && (
                    <img
                      src={user.majorBadgeImageUrl}
                      alt=""
                      width={24}
                      height={24}
                      className="size-spacing-24 shrink-0 object-contain"
                    />
                  )}
                  {user.majorBadgeName && <span>{user.majorBadgeName}</span>}
                </div>
              ))}
            {user.isChatbotUser ? (
              // In place of the bio, as on rumors-site.
              <p className="text-type-body-m text-text-secondary">
                <Trans>
                  This is a user of{' '}
                  <a
                    href={COFACTS_LINE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    Cofacts chatbot
                  </a>
                  . The profile picture and the pseudonym are randomly
                  generated.
                </Trans>
              </p>
            ) : (
              user.bio && (
                <p className="text-type-body-m whitespace-pre-wrap wrap-anywhere text-text-secondary">
                  {user.bio}
                </p>
              )
            )}
          </div>
        </div>

        {/* Links, not a tablist: each tab is its own URL with its own list. */}
        <nav
          aria-label={t`User page sections`}
          // Mobile: room above 時間 and 排序, which sit right under it.
          className="pb-spacing-16 md:pb-0"
        >
          <ul className="flex border-b border-border-subtle">
            {USER_TABS.map((tab) => (
              <li key={tab} className="flex flex-1 md:flex-none">
                {tabLink(tab, {
                  'aria-current': search.tab === tab ? 'page' : undefined,
                  // As the Tabs component (src/components/ui/tabs.tsx) draws a tab.
                  className: cn(
                    '-mb-px flex min-h-[44px] flex-1 items-center justify-center border-b-2 border-transparent px-spacing-8 py-spacing-8 text-type-ui-m whitespace-nowrap text-text-secondary hover:text-text-primary md:px-spacing-24',
                    search.tab === tab &&
                      'border-border-accent text-type-ui-m-bold text-text-primary',
                  ),
                  children: tabLabels[tab],
                })}
              </li>
            ))}
          </ul>
        </nav>

        {search.tab === 'comments' ? (
          <CommentsTab
            user={{ ...user, name }}
            search={search}
            onSearchChange={onSearchChange}
          />
        ) : (
          <RepliesTab
            userId={user.id}
            search={search}
            onSearchChange={onSearchChange}
          />
        )}
      </div>
      {user.majorBadgeId && (
        <BadgeDialog
          open={badgeOpen}
          onOpenChange={setBadgeOpen}
          badgeName={user.majorBadgeName ?? ''}
          badge={badgeDetail.data}
          loading={badgeDetail.isPending}
          error={badgeDetail.isError}
        />
      )}
    </main>
  )
}

/**
 * The filters take /articles' search; the page's fills the fields it has. Only those: the route
 * keeps params it does not own as the raw text, which must not reach the filters.
 */
const asFilterSearch = ({
  replyType,
  media,
  topic,
  period,
  from,
  to,
  sort,
}: UserPageSearch): FilterSearch => ({
  ...articleListDefaults,
  replyType,
  media,
  topic,
  period,
  from,
  to,
  sort,
})

/** The fields the filters can change that a user page has. */
const FILTER_FIELDS = [
  'replyType',
  'media',
  'topic',
  'period',
  'from',
  'to',
  'sort',
] as const

/**
 * The filters' change, as this page's: only the fields it has (the mobile panel also sets
 * 篩選條件, which a user page does not take). A field set to `undefined` stays, so it clears.
 */
const fromFilterUpdate =
  (update: SearchUpdate) =>
  (prev: UserPageSearch): Partial<UserPageSearch> => {
    const change = update(asFilterSearch(prev))
    return Object.fromEntries(
      FILTER_FIELDS.filter((key) => key in change).map((key) => [
        key,
        change[key],
      ]),
    ) as Partial<UserPageSearch>
  }

/** Whether the search narrows the list. If not, an empty list means the user has nothing here. */
const isFiltered = (search: UserPageSearch) =>
  Boolean(
    search.replyType.length ||
    search.media.length ||
    search.topic.length ||
    search.period ||
    search.from ||
    search.to,
  )

function RepliesTab({
  userId,
  search,
  onSearchChange,
}: {
  userId: string
  search: UserPageSearch
  onSearchChange: (
    change: (prev: UserPageSearch) => Partial<UserPageSearch>,
  ) => void
}) {
  const { t } = useLingui()
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useSuspenseInfiniteQuery(userRepliesQuery(userId, search))
  const now = data.pages[0]?.now ?? new Date(0).toISOString()
  // Filling the filter only: a failure leaves 主題 disabled instead of failing the page.
  const topics = useQuery(topicsQuery).data ?? []
  // The mobile panel's choices, counted for 顯示 N 則結果 while it is open.
  const [draft, setDraft] = useState<FilterSearch | null>(null)
  const draftCount = useQuery({
    // The panel only offers this tab's choices; parsing makes the type say so.
    ...userReplyCountQuery(
      userId,
      draft ? userPageSearchSchema.parse(draft) : search,
    ),
    enabled: draft !== null,
    placeholderData: keepPreviousData,
  })

  return (
    <>
      <ArticleListFilters
        search={asFilterSearch(search)}
        statuses={[]}
        sorts={USER_REPLY_SORTS}
        sortLabels={USER_REPLY_SORT_LABELS}
        groups={REPLY_GROUPS}
        topics={topics}
        loggedIn={false}
        onChange={(update) => onSearchChange(fromFilterUpdate(update))}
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
        emptyText={isFiltered(search) ? undefined : t`No replied messages.`}
        renderFeedback={(articleId, reply) => (
          <ReplyVotes articleId={articleId} reply={reply} />
        )}
      />
    </>
  )
}

function CommentsTab({
  user,
  search,
  onSearchChange,
}: {
  user: UserPageUser & { name: string }
  search: UserPageSearch
  onSearchChange: (
    change: (prev: UserPageSearch) => Partial<UserPageSearch>,
  ) => void
}) {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useSuspenseInfiniteQuery(userCommentsQuery(user.id, search))
  const now = data.pages[0]?.now ?? new Date(0).toISOString()

  return (
    <>
      <ArticleListFilters
        search={asFilterSearch(search)}
        statuses={[]}
        // Newest first, always.
        sorts={[]}
        groups={[]}
        topics={[]}
        loggedIn={false}
        onChange={(update) => onSearchChange(fromFilterUpdate(update))}
        // No 篩選 panel without badge rows, so nothing to count.
        onDraftChange={() => {}}
        draftCount={undefined}
      />
      <CommentList
        filtered={isFiltered(search)}
        items={data.pages.flatMap((page) => page.items)}
        user={user}
        totalCount={data.pages[0]?.totalCount ?? 0}
        now={now}
        hasMore={hasNextPage}
        loadingMore={isFetchingNextPage}
        onLoadMore={() => void fetchNextPage()}
      />
    </>
  )
}
