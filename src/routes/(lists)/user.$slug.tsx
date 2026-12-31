import { Suspense, lazy, useState } from 'react'
import { msg } from '@lingui/core/macro'
import { Trans, useLingui } from '@lingui/react/macro'
import {
  Link,
  createFileRoute,
  notFound,
  redirect,
  useNavigate,
  useRouter,
} from '@tanstack/react-router'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from '@tanstack/react-query'

import { ArticleListFilters } from './-components/ArticleListFilters'
import { BadgeDialog } from './-components/BadgeDialog'
import { CommentList } from './-components/CommentList'
import { ContributionChart } from './-components/ContributionChart'
import { EditProfileDialog } from './-components/EditProfileDialog'
import { ReplyList } from './-components/ReplyList'
import { USER_REPLY_SORT_LABELS } from './-lib'
import { topicsQuery } from './-topics.functions'
import {
  badgeQuery,
  selfAvatarOptionsQuery,
  updateUserAvatar,
  updateUserProfile,
  userCommentsQuery,
  userContributionsQuery,
  userQuery,
  userRepliesQuery,
  userReplyCountQuery,
} from './-user.functions'
import { MAX_KEY_LENGTH } from './-user.limits'
import type { ReactNode } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import type {
  BadgeGroup,
  FilterSearch,
  SearchUpdate,
} from './-components/ArticleListFilters'
import type { EditAvatarValues } from './-components/EditAvatarDialog'
import type { EditProfileValues } from './-components/EditProfileDialog'
import type { UserPageUser } from './-user.functions'
import type { CofactsUser } from '@/lib/auth'
import type { UserPageSearch, UserTab } from '@/lib/search-params'
import type { Locale } from '@/lib/i18n/locale'
import { ReplyVotes } from '@/components/ReplyVotes'
import { UserAvatar } from '@/components/UserAvatar'
import { Button } from '@/components/ui/button'
import { ME_QUERY_KEY, useAuth } from '@/lib/auth'
import { handleAuthExpired, isAuthExpiredError } from '@/lib/authExpired'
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

// Loaded on demand: it draws with react-peeps, which is too large for the main bundle.
const EditAvatarDialog = lazy(() =>
  import('./-components/EditAvatarDialog').then((m) => ({
    default: m.EditAvatarDialog,
  })),
)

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
  const { user: me } = useAuth()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const router = useRouter()
  const isSelf = Boolean(me && me.id === user.id)
  const name = user.name || t`Anonymous user`
  const [badgeOpen, setBadgeOpen] = useState(false)
  const hasMajorBadge = Boolean(user.majorBadgeId && user.majorBadgeName)
  const [editProfileOpen, setEditProfileOpen] = useState(false)
  const [editAvatarOpen, setEditAvatarOpen] = useState(false)
  // Stays mounted after the first open, so that closing still animates.
  const [editAvatarMounted, setEditAvatarMounted] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [slugError, setSlugError] = useState<string | null>(null)
  const [avatarSaveError, setAvatarSaveError] = useState<string | null>(null)

  // Below the header and not needed for the page: loaded in the browser.
  const contributions = useQuery(userContributionsQuery(user.id))
  const badgeDetail = useQuery({
    ...badgeQuery(user.majorBadgeId ?? ''),
    enabled: badgeOpen && hasMajorBadge,
  })
  const avatarOptions = useQuery({
    ...selfAvatarOptionsQuery(user.id),
    enabled: isSelf && editAvatarOpen,
  })
  const currentUserKey = user.slug
    ? userQuery({ slug: user.slug }).queryKey
    : userQuery({ id: user.id }).queryKey

  const updateProfileMutation = useMutation({
    mutationFn: ({ name: newName, slug, bio }: EditProfileValues) =>
      updateUserProfile({
        data: {
          name: newName,
          slug,
          // Only when changed, so a bio over the length limit doesn't block the other fields.
          bio: bio === (user.bio ?? '') ? undefined : bio,
        },
      }),
    onSuccess: async (updatedUser) => {
      queryClient.setQueryData<CofactsUser | null>(ME_QUERY_KEY, (prev) =>
        prev && prev.id === updatedUser.id
          ? { ...prev, name: updatedUser.name }
          : prev,
      )
      setProfileError(null)
      setSlugError(null)
      setEditProfileOpen(false)
      // The reply cards carry the author's name.
      if (updatedUser.name !== user.name)
        void queryClient.invalidateQueries({
          queryKey: ['ListUserReplies', user.id],
        })
      // The nav links to /user?id=, whose loader redirects to the slug in this entry.
      queryClient.setQueryData(
        userQuery({ id: updatedUser.id }).queryKey,
        updatedUser,
      )
      if (updatedUser.slug !== user.slug) {
        if (updatedUser.slug) {
          queryClient.setQueryData(
            userQuery({ slug: updatedUser.slug }).queryKey,
            updatedUser,
          )
          await navigate({
            to: '/user/$slug',
            params: { slug: updatedUser.slug },
            search,
            replace: true,
          })
        } else {
          await navigate({
            to: '/user',
            search: { ...search, id: updatedUser.id },
            replace: true,
          })
        }
        // The old slug finds nobody now. Removed only after leaving its page, which reads it.
        if (user.slug)
          queryClient.removeQueries({
            queryKey: userQuery({ slug: user.slug }).queryKey,
            exact: true,
          })
        return
      }
      queryClient.setQueryData(currentUserKey, updatedUser)
      // The route head uses loader data, so refresh it after updating the user cache.
      void router.invalidate()
    },
    onError: (err) => {
      if (isAuthExpiredError(err)) {
        setEditProfileOpen(false)
        handleAuthExpired()
        return
      }
      const message = err instanceof Error ? err.message : String(err)
      const slugMatch = message.match(
        /Invalid slug:\s*(TAKEN|NOT_TRIMMED|HAS_URI_COMPONENT)/,
      )
      if (slugMatch) {
        setProfileError(null)
        const code = slugMatch[1]
        if (code === 'TAKEN') setSlugError(t`This username is already taken.`)
        else if (code === 'NOT_TRIMMED')
          setSlugError(t`Username cannot start or end with spaces.`)
        else
          setSlugError(
            t`Username contains characters that cannot be used in a URL.`,
          )
        return
      }
      setSlugError(null)
      setProfileError(t`Changes cannot be saved. Please try again.`)
    },
  })

  const updateAvatarMutation = useMutation({
    mutationFn: (values: EditAvatarValues) =>
      updateUserAvatar({
        data: {
          avatarType: values.avatarType,
          avatarData: values.avatarData
            ? JSON.stringify(values.avatarData)
            : null,
        },
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData<CofactsUser | null>(ME_QUERY_KEY, (prev) =>
        prev && prev.id === updated.id
          ? {
              ...prev,
              avatarUrl: updated.avatarUrl,
              avatarType: updated.avatarType,
              avatarData: updated.avatarData,
            }
          : prev,
      )
      queryClient.setQueryData<UserPageUser | null>(currentUserKey, (prev) =>
        prev
          ? {
              ...prev,
              avatarUrl: updated.avatarUrl,
              avatarType: updated.avatarType,
              avatarData: updated.avatarData,
            }
          : prev,
      )
      // The reply cards carry the author's avatar.
      void queryClient.invalidateQueries({
        queryKey: ['ListUserReplies', user.id],
      })
      void queryClient.invalidateQueries({
        queryKey: selfAvatarOptionsQuery(user.id).queryKey,
      })
      setAvatarSaveError(null)
      setEditAvatarOpen(false)
    },
    onError: (err) => {
      if (isAuthExpiredError(err)) {
        setEditAvatarOpen(false)
        handleAuthExpired()
        return
      }
      setAvatarSaveError(t`Changes cannot be saved. Please try again.`)
    },
  })

  const tabLabels: Record<UserTab, string> = {
    replies: t`Replied messages`,
    comments: t`Comments`,
  }

  return (
    <main className="flex w-full flex-1 flex-col bg-surface-raised md:py-spacing-4">
      <div className="mx-auto flex w-full max-w-[1080px] flex-col px-spacing-20 md:gap-spacing-4">
        <div className="flex items-center gap-spacing-16 pt-spacing-24 pb-spacing-16 md:gap-spacing-24 md:pt-spacing-48 md:pb-spacing-20">
          <div className="relative shrink-0">
            <UserAvatar user={{ ...user, name }} size={80} level={user.level} />
            {isSelf && (
              <Button
                variant="outline"
                size="icon-touch"
                iconStart="edit"
                aria-label={t`Edit profile picture`}
                onClick={() => {
                  setAvatarSaveError(null)
                  setEditAvatarMounted(true)
                  setEditAvatarOpen(true)
                }}
                className="absolute top-0 right-0 rounded-full bg-surface-base"
              />
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-spacing-8">
            <div className="flex flex-wrap items-center gap-spacing-12">
              <h1 className="text-type-heading-m wrap-anywhere text-text-primary">
                {name}
              </h1>
              {isSelf && (
                <Button
                  variant="outline"
                  size="sm"
                  iconStart="edit"
                  onClick={() => {
                    setProfileError(null)
                    setSlugError(null)
                    setEditProfileOpen(true)
                  }}
                >
                  {t`Edit`}
                </Button>
              )}
            </div>
            {hasMajorBadge && (
              <Button
                variant="outline"
                size="md"
                onClick={() => setBadgeOpen(true)}
                className="w-fit max-w-full gap-spacing-8 bg-surface-base px-spacing-12"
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
                <span className="min-w-0 truncate">{user.majorBadgeName}</span>
              </Button>
            )}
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

        <div className="pb-spacing-16 md:pb-spacing-12">
          <ContributionChart
            data={contributions.data}
            isError={contributions.isError}
            onRetry={() => void contributions.refetch()}
          />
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
      {hasMajorBadge && (
        <BadgeDialog
          open={badgeOpen}
          onOpenChange={setBadgeOpen}
          badgeName={user.majorBadgeName ?? ''}
          badge={badgeDetail.data}
          loading={badgeDetail.isPending}
          error={badgeDetail.isError}
        />
      )}
      {isSelf && (
        <>
          <EditProfileDialog
            open={editProfileOpen}
            onOpenChange={(open) => {
              setEditProfileOpen(open)
              if (!open) {
                setProfileError(null)
                setSlugError(null)
              }
            }}
            user={user}
            origin={typeof window !== 'undefined' ? window.location.origin : ''}
            submitting={updateProfileMutation.isPending}
            error={profileError}
            slugError={slugError}
            onSubmit={(values) => {
              setProfileError(null)
              setSlugError(null)
              if (
                values.name.trim() === (user.name ?? '') &&
                values.slug === (user.slug ?? '') &&
                values.bio === (user.bio ?? '')
              ) {
                setEditProfileOpen(false)
                return
              }
              updateProfileMutation.mutate(values)
            }}
          />
          {editAvatarMounted && (
            <Suspense fallback={null}>
              <EditAvatarDialog
                open={editAvatarOpen}
                onOpenChange={(open) => {
                  setEditAvatarOpen(open)
                  if (!open) setAvatarSaveError(null)
                }}
                options={avatarOptions.data}
                userName={name}
                currentAvatarUrl={user.avatarUrl}
                loading={avatarOptions.isPending}
                loadError={avatarOptions.isError}
                submitting={updateAvatarMutation.isPending}
                saveError={avatarSaveError}
                onSubmit={(values) => {
                  setAvatarSaveError(null)
                  updateAvatarMutation.mutate(values)
                }}
              />
            </Suspense>
          )}
        </>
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
