import { Suspense, useEffect, useState } from 'react'
import {
  CatchBoundary,
  createFileRoute,
  notFound,
  useLocation,
} from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'

import { ArticleActions } from './-components/ArticleActions'
import { AiAnalysisPanel } from './-components/AiAnalysisPanel'
import { ArticleCategories } from './-components/ArticleCategories'
import { ArticleOriginal } from './-components/ArticleOriginal'
import { ArticleQuickNav } from './-components/ArticleQuickNav'
import { ArticleSection } from './-components/ArticleSection'
import { CategoryDialog } from './-components/CategoryDialog'
import { ReplyRequestForm } from './-components/ReplyRequestForm'
import { ReplyRequests } from './-components/ReplyRequests'
import { ViewChart, ViewChartPlaceholder } from './-components/ViewChart'
import { RelatedArticles } from './-components/RelatedArticles'
import {
  ReplySubmittedNotice,
  useReplySubmittedNotice,
} from './-components/ReplySubmittedNotice'
import {
  addArticleCategory,
  categoriesQuery,
  categoryDisagreementsQuery,
  removeArticleCategory,
  voteArticleCategory,
} from './-categories.functions'
import {
  articleRelatedKnnQuery,
  articleRelatedQuery,
  voteAiReply,
} from './-related.functions'
import { saveReplyRequest, voteReplyRequest } from './-replyRequests.functions'
import {
  ARTICLE_SECTION_IDS,
  aiCheckHref,
  findOwnReplyRequest,
  getArticleHead,
  getQuickNavItems,
  groupCooccurrences,
  newReplyHref,
  ogImageVersion,
  ogReplyTypeCounts,
  replyAnchorId,
  splitArticleReplies,
  summarizeText,
  visibleReplyRequests,
} from './-lib'
import { buildViewTrend } from './-viewTrend'
import type { CategoryVote } from './-categories.functions'
import type { AiReplyVote } from './-related.functions'
import type { CategoryOptionData } from './-components/CategoryDialog'
import type { ReplyRequestVote } from './-replyRequests.functions'
import type { ReplyType } from '@/components/FactCheckReplyTitle'
import type { FactCheckReplyProps } from '@/components/FactCheckReply'
import type { ReplyFeedbackReason } from '@/components/ReplyFeedback'
import type {
  GetArticleQuery,
  RelatedArticleItemFragment,
} from '@/server/gql/graphql'
import {
  articleReplyFeedbacksQuery,
  updateArticleReplyStatus,
  voteArticleReply,
} from '@/server/articleReplies.functions'

import { FactCheckReply } from '@/components/FactCheckReply'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { DialogCloseButton } from '@/components/DialogCloseButton'
import { LicenseNotice } from '@/components/LicenseNotice'
import { useAuth } from '@/lib/auth'
import { isAuthExpiredError } from '@/lib/authExpired'
import {
  clearSessionStorageDraft,
  readDraft,
  writeDraft,
} from '@/hooks/useSessionStorageDraft'
import { countCitations } from '@/lib/citations'
import { getPageOrigin } from '@/lib/pageOrigin'
import { replyShareText, shareOrCopy } from '@/lib/replyShare'
import { canReportAbuse, getSpamReportUrl } from '@/lib/spamReport'
import { cn } from '@/lib/utils'
import { formatDate, formatDateTime } from '@/lib/timeAgo'
import { cofactsExec } from '@/server/cofacts.server'
import { graphql } from '@/server/gql'

/**
 * /article/:id — 單一訊息 (Penpot MessagePage-1440 / MessagePage-原始訊息).
 * This is the page skeleton of Track 2: the data path, the sections and their
 * anchors (Phase 3 design doc §2.4), and 本頁索引. Each section is filled in by
 * a later PR (cofacts/ai#184).
 */

const getArticle = createServerFn({ method: 'GET' })
  .validator((id: string) => {
    if (typeof id !== 'string' || !id) throw new Error('id must be text')
    return id
  })
  .handler(({ data: id }) =>
    cofactsExec(
      graphql(`
        query GetArticle($id: String!) {
          GetArticle(id: $id) {
            id
            text
            articleType
            status
            createdAt
            replyRequestCount
            attachmentUrl(variant: PREVIEW)
            thumbnailUrl: attachmentUrl(variant: THUMBNAIL)
            # Null until rumors-api has read the file. A video is measured as displayed.
            attachmentMetadata {
              width
              height
            }
            # Only for logged-in website users; null otherwise.
            originalAttachmentUrl: attachmentUrl(variant: ORIGINAL)
            hyperlinks {
              url
              title
              summary
              topImageUrl
            }
            articleCategories(statuses: [NORMAL]) {
              categoryId
              category {
                title
                description
              }
              positiveFeedbackCount
              negativeFeedbackCount
              ownVote
              canUpdateStatus
            }
            # The author, for 檢舉 on the message: one can't report one's own.
            user {
              id
            }
            # 網友補充. rumors-site also lists BLOCKED ones to a blocked user, so
            # they don't notice; not done here, like articleCategories.
            replyRequests(statuses: [NORMAL]) {
              id
              reason
              positiveFeedbackCount
              negativeFeedbackCount
              ownVote
              createdAt
              updatedAt
              user {
                id
                name
                avatarUrl
                avatarType
                avatarData
              }
            }
            # DELETED too, for 「有 N 則回應被作者自行刪除」 (rumors-site). rumors-site
            # also shows a blocked user their BLOCKED ones; not done here.
            articleReplies(statuses: [NORMAL, DELETED]) {
              replyId
              replyType
              status
              createdAt
              # Only the reply's author may delete or restore it here.
              canUpdateStatus
              positiveFeedbackCount
              negativeFeedbackCount
              ownVote
              user {
                id
                name
                avatarUrl
                avatarType
                avatarData
              }
              reply {
                id
                text
                reference
                hyperlinks {
                  url
                  title
                  summary
                  topImageUrl
                }
                # 被引用 N 次: the messages that use this reply. Every status, to
                # tell when rumors-api cut the list short: see countCitations.
                articleReplies(statuses: [NORMAL, DELETED, BLOCKED]) {
                  status
                }
              }
            }
          }
        }
      `),
      { id },
    ),
  )

// queryKey = [GraphQL operation name, variables]; key and queryFn live together.
const articleQuery = (id: string) =>
  queryOptions({
    queryKey: ['GetArticle', id],
    queryFn: () => getArticle({ data: id }),
    staleTime: 60_000,
  })

/**
 * The last 30 days of views, or null when they can't be loaded: the page reads fine
 * without the chart. The days are worked out here, so SSR and the browser draw the same
 * ones even when the visitor's clock is off. (A query streamed while pending gets its
 * `dataUpdatedAt` from the browser's clock.)
 */
export const getArticleViewTrend = createServerFn({ method: 'GET' })
  .validator((id: string) => {
    if (typeof id !== 'string' || !id) throw new Error('id must be text')
    return id
  })
  .handler(async ({ data: id }) => {
    try {
      const { GetArticle: article } = await cofactsExec(
        graphql(`
          query GetArticleStats($id: String!) {
            GetArticle(id: $id) {
              stats {
                date
                webVisit
                lineVisit
                liffVisit
                liff {
                  source
                  visit
                }
              }
            }
          }
        `),
        { id },
      )
      return buildViewTrend(article?.stats, new Date())
    } catch (error) {
      console.error('GetArticleStats failed', error)
      return null
    }
  })

const viewTrendQuery = (id: string) =>
  queryOptions({
    queryKey: ['GetArticleStats', id],
    queryFn: () => getArticleViewTrend({ data: id }),
    staleTime: 60_000,
    // Only a lost request fails; hide the chart then, rather than hold its space to retry.
    retry: false,
  })

const TITLE_LENGTH = 60
const DESCRIPTION_LENGTH = 160

export const Route = createFileRoute('/article/$id/')({
  // Awaited so a failed query reaches the router (500 + error component). rumors-api
  // answers an unknown id with null, which is a 404 here. Only head()'s fields and
  // `now` are returned: the page reads the rest from the cache.
  loader: async ({ context, params }) => {
    // Started early but not awaited: the article doesn't wait for its chart.
    context.queryClient
      .ensureQueryData(viewTrendQuery(params.id))
      .catch(() => {}) // ArticleViewTrend's boundary handles it
    // AI 自動分析 and the right column, asked for alongside the message and
    // awaited: matching by text is quick, and the server render then has the
    // links between messages for crawlers. The page renders without them (the
    // browser asks again), so a failure here doesn't fail the page. The slower
    // kNN search waits for the browser (ArticleRelatedSection).
    const related = context.queryClient
      .ensureQueryData(articleRelatedQuery(params.id))
      .catch(() => undefined)
    const { GetArticle: article } = await context.queryClient.ensureQueryData(
      articleQuery(params.id),
    )
    if (!article) throw notFound()
    await related
    // NORMAL only, as og[.]png.ts counts them: GetArticle also has the DELETED ones, and
    // counting those would give og:image a ?v= the card doesn't have.
    const replyTypes = splitArticleReplies(article.articleReplies).normal.map(
      (reply) => reply.replyType,
    )
    const url = `${getPageOrigin()}/article/${encodeURIComponent(params.id)}`
    const version = ogImageVersion({
      status: article.status,
      replyTypes,
      replyRequestCount: article.replyRequestCount,
    })
    return {
      title: summarizeText(article.text, TITLE_LENGTH),
      description: summarizeText(article.text, DESCRIPTION_LENGTH),
      url,
      imageUrl: `${url}/og.png?v=${version}`,
      replyTypeCounts: ogReplyTypeCounts(replyTypes),
      blocked: article.status === 'BLOCKED',
      // Taken once, on the server for the first render, so the server and the
      // browser write 「3 小時前」 alike (FactCheckReply `now`).
      now: new Date().toISOString(),
    }
  },
  head: ({ loaderData }) => (loaderData ? getArticleHead(loaderData) : {}),
  // Start afresh on another message opened from the page: the router keeps the component
  // mounted, and an unsent 補充 or vote reason would carry over to it.
  remountDeps: ({ params }) => params,
  component: ArticlePage,
})

function ArticlePage() {
  const { id } = Route.useParams()
  const { data } = useSuspenseQuery(articleQuery(id))
  // The loader threw notFound() when there was no article.
  const article = data.GetArticle!
  const { now } = Route.useLoaderData()
  const { normal: replies, deleted: deletedReplies } = splitArticleReplies(
    article.articleReplies,
  )
  const { data: related } = useQuery(articleRelatedQuery(id))
  const quickNavItems = getQuickNavItems({
    replyCount: replies.length,
    hasAiReply: !!related?.GetArticle?.aiReplies.length,
  })
  const { user, login } = useAuth()
  const location = useLocation()
  const replySubmitted = useReplySubmittedNotice(article.id)

  return (
    // Penpot MessagePage-1440: 快速索引 on the left, the message in the middle and
    // 訊息組合 / 相似可疑訊息 on the right. Below xl the right column moves under
    // the middle one; on mobile everything is one column. Its bottom padding
    // there keeps the end of the page clear of the floating reply button.
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-spacing-32 px-spacing-20 pt-spacing-32 pb-[96px] lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start lg:gap-x-spacing-20 lg:px-spacing-48 lg:pb-spacing-32 xl:grid-cols-[238px_minmax(0,1fr)_298px] xl:px-spacing-64">
      {/* The design shows no page title; the h1 is for screen readers and outlines. */}
      <h1 className="sr-only">可疑訊息</h1>

      {/* First in the DOM so the mobile row sits at the top; the left column on desktop. */}
      <ArticleQuickNav
        items={quickNavItems}
        replyHref={newReplyHref(article.id)}
        className="lg:row-span-2"
      />

      <div className="flex flex-col gap-spacing-48">
        <ArticleSection id={ARTICLE_SECTION_IDS.original} title="原始訊息">
          <ArticleOriginal
            text={article.text}
            articleType={article.articleType}
            attachmentUrl={article.attachmentUrl}
            thumbnailUrl={article.thumbnailUrl}
            // GetArticle stays cached for a while after logout, so the original
            // file's URL counts only while someone is logged in.
            originalAttachmentUrl={user ? article.originalAttachmentUrl : null}
            attachmentMetadata={article.attachmentMetadata}
            // The schema lets both a hyperlink and its url be null; a card needs a url.
            hyperlinks={article.hyperlinks?.flatMap((link) =>
              link?.url ? [{ ...link, url: link.url }] : [],
            )}
            replyRequestCount={article.replyRequestCount}
            createdAt={article.createdAt}
            onLogin={() => login(location.pathname)}
          />
          <ArticleCategoriesPanel
            articleId={article.id}
            articleCategories={article.articleCategories}
          />
          <CatchBoundary getResetKey={() => id} errorComponent={() => null}>
            <Suspense
              fallback={<ViewChartPlaceholder className={VIEW_CHART_MARGIN} />}
            >
              <ArticleViewTrend articleId={id} />
            </Suspense>
          </CatchBoundary>
          <ReplyRequestsPanel
            articleId={article.id}
            replyRequests={article.replyRequests}
          />
          {/* Under the 補充, right above the replies, where a new reply shows up
              (rumors-site's 我要查核闢謠 sits there too). */}
          <ArticleActionsPanel
            articleId={article.id}
            authorId={article.user?.id}
          />
        </ArticleSection>

        {/* Above the banner, not under it: the replies hang from the banner with no gap. */}
        {replySubmitted && <ReplySubmittedNotice />}

        <ArticleSection
          id={ARTICLE_SECTION_IDS.replies}
          title={`本訊息有${replies.length}則查核回應`}
          // Penpot MessagePage: the heading is a yellow banner, and the replies
          // hang from it with no gap.
          className="gap-0"
          headingClassName="rounded-t-radius-10 border border-border-accent bg-surface-accent-subtle p-spacing-20 text-type-heading-xs text-text-on-accent md:px-spacing-32 md:text-type-heading-s"
        >
          <ArticleRepliesPanel
            articleId={article.id}
            replies={replies}
            deletedReplies={deletedReplies}
            now={now}
          />
        </ArticleSection>

        <AiAnalysisSection
          articleId={article.id}
          defaultExpanded={replies.length === 0}
        />
      </div>

      <ArticleRelatedSection articleId={article.id} />
    </main>
  )
}

// With the section's gap, Penpot's 20px (mobile) and 48px above the chart.
const VIEW_CHART_MARGIN = 'mt-spacing-4 lg:mt-spacing-32'

/**
 * Suspends instead of using useQuery: the data often reaches the browser before it
 * hydrates the server's loading state, and useQuery would then render the chart over
 * HTML that has none (a hydration error).
 */
function ArticleViewTrend({ articleId }: { articleId: string }) {
  const { data: trend } = useSuspenseQuery(viewTrendQuery(articleId))
  return trend && <ViewChart trend={trend} className={VIEW_CHART_MARGIN} />
}

/**
 * AI 自動分析, rumors-api's AI reply with 👍 / 👎. As on rumors-site, it is
 * there whenever there is an AI reply, folded once the message has fact-check
 * replies, and left out when there is none: many messages predate AI replies
 * and will never get one. Renders nothing until the reply has loaded, and after
 * a failure.
 */
function AiAnalysisSection({
  articleId,
  defaultExpanded,
}: {
  articleId: string
  defaultExpanded: boolean
}) {
  const { data } = useQuery(articleRelatedQuery(articleId))
  const [vote, setVote] = useState<AiReplyVote>(0)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const send = useMutation({
    mutationFn: (input: {
      aiReplyId: string
      vote: AiReplyVote
      comment?: string
    }) => voteAiReply({ data: { ...input, voterId: aiReplyVoterId } }),
    onMutate: () => setStatusMessage(null),
    onSuccess: (_, input) => {
      if (input.comment) setStatusMessage('感謝你的回饋。')
    },
    onError: () => setStatusMessage('沒有成功，請稍後再試。'),
  })

  // rumors-site shows the first one; rumors-api keeps the latest successful reply there.
  const aiReply = data?.GetArticle?.aiReplies[0]
  if (!data || !aiReply?.text) return null
  return (
    <AiAnalysisPanel
      id={ARTICLE_SECTION_IDS.aiAnalysis}
      text={aiReply.text}
      discussHref={aiCheckHref(articleId)}
      defaultExpanded={defaultExpanded}
      voting={
        data.aiReplyVoting
          ? {
              vote,
              onVote: (next) => {
                setVote(next)
                send.mutate({ aiReplyId: aiReply.id, vote: next })
              },
              onComment: (comment) =>
                send.mutate({ aiReplyId: aiReply.id, vote, comment }),
              statusMessage,
            }
          : undefined
      }
    />
  )
}

/**
 * One voter per page load, as on rumors-site: the Langfuse score id is
 * `${aiReplyId}__${voter}`, so a second vote on the same load replaces the first.
 */
const aiReplyVoterId = Math.random().toString(36).slice(2, 12) || 'voter'

/**
 * #similar: 訊息組合 (rumors-site CooccurrenceSection) and 相似可疑訊息, the
 * right column on desktop and the end of the page on mobile.
 */
function ArticleRelatedSection({ articleId }: { articleId: string }) {
  const { data } = useQuery(articleRelatedQuery(articleId))
  const related = data?.GetArticle
  // Logged in: 相似可疑訊息 by kNN too, asked for by the browser after the page is
  // up, and swapped in for the text matches when it answers.
  const { user } = useAuth()
  const { data: knnRelated } = useQuery({
    ...articleRelatedKnnQuery(articleId),
    enabled: !!user,
  })
  // A cached answer stays after logout; it counts only while logged in.
  const relatedArticles = (user && knnRelated) || related?.relatedArticles
  const toItem = (article: RelatedArticleItemFragment) => ({
    ...article,
    text: article.text ?? '',
    replyRequestCount: article.replyRequestCount ?? 0,
  })
  const groups = groupCooccurrences(related?.cooccurrences ?? [], articleId)

  return (
    <section
      id={ARTICLE_SECTION_IDS.similar}
      aria-labelledby={`${ARTICLE_SECTION_IDS.similar}-heading`}
      className="flex scroll-mt-[124px] flex-col gap-spacing-12 lg:col-start-2 lg:scroll-mt-[88px] xl:col-start-3 xl:row-start-1"
    >
      {/* Penpot shows no title over the column; each card has its own. */}
      <h2 id={`${ARTICLE_SECTION_IDS.similar}-heading`} className="sr-only">
        相似可疑訊息與組合
      </h2>
      {groups.map((group) => (
        <RelatedArticles
          key={group.key}
          title={`${group.count}人回報以下訊息組合變體`}
          articles={group.articles.map(toItem)}
          footer={
            <>
              最後回報於{' '}
              <time
                dateTime={group.lastCooccurredAt}
                title={formatDateTime(group.lastCooccurredAt)}
              >
                {/* The answer's own time, so SSR and the browser agree. */}
                {formatDate(group.lastCooccurredAt, new Date(data!.now))}
              </time>
            </>
          }
        />
      ))}
      {data && (
        <RelatedArticles
          title="相似可疑訊息"
          articles={(relatedArticles?.edges ?? []).map(({ node }) =>
            toItem(node),
          )}
          emptyText="找不到相似的訊息。"
        />
      )}
    </section>
  )
}

type ArticleCategoryRow = NonNullable<
  GetArticleQuery['GetArticle']
>['articleCategories'][number]

type CategoryWrite =
  | { kind: 'mark' | 'unmark'; categoryId: string }
  | { kind: 'vote'; categoryId: string; vote: CategoryVote; comment?: string }

const WRITE_DONE: Record<CategoryWrite['kind'], string> = {
  mark: '已標記分類。',
  unmark: '已取消標記。',
  vote: '感謝你的回饋。',
}

/**
 * 訊息分類 and its dialog. Holds the queries and writes so the components stay
 * presentational. Marking and voting need a login, so a logged-out visitor's
 * 分類建議 opens the login dialog instead.
 */
function ArticleCategoriesPanel({
  articleId,
  articleCategories,
}: {
  articleId: string
  articleCategories: Array<ArticleCategoryRow>
}) {
  const { user, login } = useAuth()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [disagreeingId, setDisagreeingId] = useState<string | null>(null)
  // 看理由: the category whose reasons are open.
  const [reasonsId, setReasonsId] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const allCategories = useQuery({ ...categoriesQuery, enabled: open })
  const disagreements = useQuery({
    ...categoryDisagreementsQuery({
      articleId,
      categoryId: disagreeingId ?? '',
    }),
    enabled: open && disagreeingId !== null,
  })
  // Its own query: 看理由 can be open on one category and the form on another.
  const reasons = useQuery({
    ...categoryDisagreementsQuery({ articleId, categoryId: reasonsId ?? '' }),
    enabled: open && reasonsId !== null,
  })

  const write = useMutation({
    mutationFn: async (input: CategoryWrite) => {
      const ids = { articleId, categoryId: input.categoryId }
      switch (input.kind) {
        case 'mark':
          await addArticleCategory({ data: ids })
          return
        case 'unmark':
          await removeArticleCategory({ data: ids })
          return
        case 'vote':
          await voteArticleCategory({
            data: { ...ids, vote: input.vote, comment: input.comment },
          })
      }
    },
    onMutate: () => setStatusMessage(null),
    onSuccess: async (_, input) => {
      setStatusMessage(WRITE_DONE[input.kind])
      setDisagreeingId(null)
      // Keep the buttons disabled until the page shows the new counts.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['GetArticle', articleId] }),
        queryClient.invalidateQueries({
          queryKey: ['ListArticleCategoryDisagreements'],
        }),
      ])
    },
    onError: () => setStatusMessage('沒有成功，請稍後再試。'),
  })

  // categoryId is nullable in the schema, but an article category always has one.
  const rows = articleCategories.flatMap((row) =>
    row.categoryId ? [{ ...row, categoryId: row.categoryId }] : [],
  )
  const byCategoryId = new Map(rows.map((row) => [row.categoryId, row]))
  const options: Array<CategoryOptionData> | undefined =
    allCategories.data?.ListCategories?.edges.map(({ node }) => {
      const row = byCategoryId.get(node.id)
      return {
        id: node.id,
        title: node.title ?? '',
        description: node.description,
        marked: row !== undefined,
        // Like the original file's URL: a cached GetArticle may still hold the
        // previous user's vote and marks after logout.
        canUnmark: !!user && (row?.canUpdateStatus ?? false),
        ownVote: user ? row?.ownVote : null,
        positiveFeedbackCount: row?.positiveFeedbackCount,
        negativeFeedbackCount: row?.negativeFeedbackCount,
      }
    })

  return (
    <>
      <ArticleCategories
        categories={rows.map((row) => ({
          categoryId: row.categoryId,
          title: row.category?.title ?? '',
          positiveFeedbackCount: row.positiveFeedbackCount,
          negativeFeedbackCount: row.negativeFeedbackCount,
        }))}
        onSuggest={() => (user ? setOpen(true) : login(location.pathname))}
      />
      <CategoryDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) {
            setDisagreeingId(null)
            setReasonsId(null)
            setStatusMessage(null)
          }
        }}
        categories={options}
        loadFailed={allCategories.isError}
        busyCategoryId={write.isPending ? write.variables.categoryId : null}
        statusMessage={statusMessage}
        statusFailed={write.isError}
        disagreeingId={disagreeingId}
        reasonsId={reasonsId}
        disagreements={disagreements.data}
        reasons={reasons.data}
        onShowReasons={setReasonsId}
        onMark={(categoryId) => write.mutate({ kind: 'mark', categoryId })}
        onUnmark={(categoryId) => write.mutate({ kind: 'unmark', categoryId })}
        onAgree={(categoryId) =>
          write.mutate({ kind: 'vote', categoryId, vote: 'UPVOTE' })
        }
        onStartDisagree={setDisagreeingId}
        onCancelDisagree={() => setDisagreeingId(null)}
        onDisagree={(categoryId, comment) =>
          write.mutate({ kind: 'vote', categoryId, vote: 'DOWNVOTE', comment })
        }
      />
    </>
  )
}

type ArticleReplyRow = NonNullable<
  GetArticleQuery['GetArticle']
>['articleReplies'][number]

const REPLY_TYPES: ReadonlyArray<string> = [
  'RUMOR',
  'NOT_RUMOR',
  'OPINIONATED',
  'NOT_ARTICLE',
] satisfies ReadonlyArray<ReplyType>

const isReplyType = (type: string | null | undefined): type is ReplyType =>
  !!type && REPLY_TYPES.includes(type)

/** The page's address without its query or #anchor, for a reply's 分享 and 檢舉. */
const articleUrl = () => window.location.origin + window.location.pathname

/**
 * 查核回應: the replies, the ones their authors deleted, and the license notice.
 * Holds the writes so FactCheckReply stays presentational. A message to the
 * user (shared, copied, deleted, a failure) goes to one status line.
 */
function ArticleRepliesPanel({
  articleId,
  replies,
  deletedReplies,
  now,
}: {
  articleId: string
  replies: Array<ArticleReplyRow>
  deletedReplies: Array<ArticleReplyRow>
  now: string
}) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [deletedOpen, setDeletedOpen] = useState(false)

  const updateStatus = useMutation({
    mutationFn: (input: { replyId: string; status: 'NORMAL' | 'DELETED' }) =>
      updateArticleReplyStatus({ data: { articleId, ...input } }),
    onMutate: () => setStatusMessage(null),
    onSuccess: async (_, { status }) => {
      // Keep the button disabled until the page shows the change.
      await queryClient.invalidateQueries({
        queryKey: ['GetArticle', articleId],
      })
      setStatusMessage(
        status === 'DELETED' ? '已刪除這則回應。' : '已恢復這則回應。',
      )
      if (status === 'NORMAL') setDeletedOpen(false)
    },
    onError: () => setStatusMessage('沒有成功，請稍後再試。'),
  })

  const statusButton = (articleReply: ArticleReplyRow) =>
    // A cached GetArticle may still say so after logout; rumors-api would refuse.
    user &&
    articleReply.canUpdateStatus && (
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        disabled={updateStatus.isPending}
        onClick={() =>
          updateStatus.mutate({
            replyId: articleReply.replyId,
            status: articleReply.status === 'DELETED' ? 'NORMAL' : 'DELETED',
          })
        }
      >
        {articleReply.status === 'DELETED' ? '恢復這則回應' : '刪除這則回應'}
      </Button>
    )

  return (
    // Penpot: the license sits 12px (mobile) / 20px (desktop) under the replies.
    <div className="flex flex-col gap-spacing-12 md:gap-spacing-20">
      {replies.length === 0 ? (
        // Not in Penpot: framed like a reply so the banner above does not hang open.
        <p className="border border-t-0 border-border-accent bg-surface-base p-spacing-20 text-type-body-m text-text-secondary md:px-spacing-32">
          目前沒有已撰寫的回應，建議對其抱持健康的懷疑。
        </p>
      ) : (
        // Penpot: the replies are stacked with no gap, under the banner.
        <ul className="flex flex-col">
          {replies.map((articleReply) => {
            // A cached GetArticle may still say so after logout; rumors-api would refuse.
            const canDelete = !!user && articleReply.canUpdateStatus
            return (
              <li
                key={articleReply.replyId}
                id={replyAnchorId(articleReply.replyId)}
                className="flex scroll-mt-[124px] flex-col lg:scroll-mt-[88px]"
              >
                <ArticleReplyItem
                  articleId={articleId}
                  articleReply={articleReply}
                  now={now}
                  onStatusMessage={setStatusMessage}
                  // On one's own reply: 刪除這則回應, in the flag button's place.
                  deleteAction={
                    canDelete
                      ? {
                          label: '刪除這則回應',
                          disabled: updateStatus.isPending,
                          onClick: () =>
                            updateStatus.mutate({
                              replyId: articleReply.replyId,
                              status: 'DELETED',
                            }),
                        }
                      : undefined
                  }
                />
              </li>
            )
          })}
        </ul>
      )}

      {deletedReplies.length > 0 && (
        <p className="text-type-body-m text-text-secondary">
          有{' '}
          <button
            type="button"
            className="cursor-pointer text-text-link underline"
            onClick={() => setDeletedOpen(true)}
          >
            {deletedReplies.length} 則回應
          </button>
          被作者自行刪除。
        </p>
      )}

      {/* Always in the page, so a screen reader announces the text when it changes. */}
      <p
        role="status"
        className={cn(
          'text-type-body-s text-text-secondary',
          !statusMessage && 'sr-only',
        )}
      >
        {statusMessage}
      </p>

      {replies.length > 0 && <LicenseNotice />}

      <Dialog open={deletedOpen} onOpenChange={setDeletedOpen}>
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-spacing-16 overflow-hidden md:max-w-[720px]">
          <div className="flex items-start justify-between gap-spacing-12">
            <DialogTitle>已刪除的回應</DialogTitle>
            <DialogCloseButton className="shrink-0" />
          </div>
          <div className="-mx-spacing-24 overflow-y-auto overscroll-contain px-spacing-24">
            <ul className="flex flex-col gap-spacing-24">
              {deletedReplies.map((articleReply) => (
                <li
                  key={articleReply.replyId}
                  className="flex flex-col gap-spacing-8"
                >
                  <ArticleReplyItem
                    articleId={articleId}
                    articleReply={articleReply}
                    now={now}
                    onStatusMessage={setStatusMessage}
                    readOnly
                  />
                  {statusButton(articleReply)}
                </li>
              ))}
            </ul>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/**
 * One reply on this message: FactCheckReply (with-link) with its votes,
 * reasons, 分享 and 檢舉. `readOnly` (a deleted reply) takes no votes.
 */
function ArticleReplyItem({
  articleId,
  articleReply,
  now,
  onStatusMessage,
  readOnly = false,
  deleteAction,
}: {
  articleId: string
  articleReply: ArticleReplyRow
  now: string
  onStatusMessage: (message: string) => void
  readOnly?: boolean
  deleteAction?: FactCheckReplyProps['deleteAction']
}) {
  const { user, login } = useAuth()
  const location = useLocation()
  const queryClient = useQueryClient()
  const { replyId, reply } = articleReply
  const ids = { articleId, replyId }
  const [reasonsWanted, setReasonsWanted] = useState(false)
  const feedbacks = useQuery({
    ...articleReplyFeedbacksQuery(ids),
    enabled: reasonsWanted,
  })

  if (!isReplyType(articleReply.replyType)) return null
  const replyType = articleReply.replyType
  const author = articleReply.user
  // A cached GetArticle may still hold the previous user's vote after logout.
  const ownVote = user ? articleReply.ownVote : null

  const reasons: Array<ReplyFeedbackReason> | undefined = feedbacks.data?.map(
    (feedback) => ({
      id: feedback.id,
      vote: feedback.vote,
      comment: feedback.comment,
      createdAt: feedback.createdAt ?? '',
      user: feedback.user,
      reportHref:
        feedback.user && canReportAbuse(user?.id, feedback.user.id)
          ? getSpamReportUrl({
              itemType: 'articleReplyFeedback',
              itemId: `${articleId},${replyId}`,
              userId: feedback.user.id,
              pageUrl: articleUrl(),
            })
          : undefined,
    }),
  )

  return (
    <FactCheckReply
      variant="with-link"
      replyType={replyType}
      author={{
        name: author?.name ?? null,
        avatarUrl: author?.avatarUrl ?? null,
        avatarType: author?.avatarType ?? null,
        avatarData: author?.avatarData ?? null,
      }}
      text={reply?.text ?? ''}
      createdAt={articleReply.createdAt ?? ''}
      now={now}
      // 「回應於 …」 opens the reply's own page, as on rumors-site.
      replyHref={`/reply/${encodeURIComponent(replyId)}`}
      {...countCitations(reply?.articleReplies ?? [])}
      reference={reply?.reference}
      // The schema lets both a hyperlink and its url be null; a card needs a url.
      hyperlinks={reply?.hyperlinks?.flatMap((link) =>
        link?.url ? [{ ...link, url: link.url }] : [],
      )}
      feedback={{
        positiveCount: articleReply.positiveFeedbackCount,
        negativeCount: articleReply.negativeFeedbackCount,
        ownVote:
          ownVote === 'UPVOTE' || ownVote === 'DOWNVOTE' ? ownVote : null,
        voteDisabled: readOnly,
      }}
      onSubmitVote={async (input) => {
        await voteArticleReply({ data: { ...ids, ...input } })
        // Resolve once the page shows the new vote: FactCheckReply shows ownVote, not the press.
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: ['GetArticle', articleId],
          }),
          queryClient.invalidateQueries({
            queryKey: articleReplyFeedbacksQuery(ids).queryKey,
          }),
        ])
      }}
      reasons={{
        status: feedbacks.status === 'pending' ? 'loading' : feedbacks.status,
        feedbacks: reasons ?? [],
      }}
      onLoadReasons={() => {
        if (reasonsWanted) void feedbacks.refetch()
        else setReasonsWanted(true)
      }}
      onLoginRequired={user ? undefined : () => login(location.pathname)}
      // A deleted reply is not shared.
      onShare={
        readOnly
          ? undefined
          : async () => {
              const text = replyShareText({
                type: replyType,
                text: reply?.text,
                reference: reply?.reference,
                articleUrl: articleUrl(),
              })
              try {
                const result = await shareOrCopy(text)
                if (result === 'shared') onStatusMessage('分享成功！')
                if (result === 'copied') onStatusMessage('已複製到剪貼簿！')
              } catch {
                onStatusMessage('沒有成功，請稍後再試。')
              }
            }
      }
      onReport={
        author && canReportAbuse(user?.id, author.id)
          ? () =>
              openSpamReport({
                itemType: 'reply',
                itemId: replyId,
                userId: author.id,
                pageUrl: articleUrl(),
              })
          : undefined
      }
      deleteAction={deleteAction}
    />
  )
}

/** The page's address without the #anchor, for 分享 and the 檢舉 form. */
function pageUrl() {
  const url = new URL(window.location.href)
  url.hash = ''
  return url.toString()
}

function openSpamReport(item: Parameters<typeof getSpamReportUrl>[0]) {
  window.open(getSpamReportUrl(item), '_blank', 'noopener,noreferrer')
}

/** 我要回應此訊息, 分享 and 檢舉 for the message (rumors-site; not in Penpot). */
function ArticleActionsPanel({
  articleId,
  authorId,
}: {
  articleId: string
  authorId: string | null | undefined
}) {
  const { user } = useAuth()
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const share = async () => {
    setStatusMessage(null)
    const url = pageUrl()
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ url })
      } else {
        await navigator.clipboard.writeText(url)
        setStatusMessage('已複製這則訊息的連結。')
      }
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (error instanceof DOMException && error.name === 'AbortError') return
      setStatusMessage('沒有成功，請稍後再試。')
    }
  }

  return (
    <ArticleActions
      replyHref={newReplyHref(articleId)}
      onShare={() => void share()}
      onReport={
        authorId && canReportAbuse(user?.id, authorId)
          ? () =>
              openSpamReport({
                itemType: 'article',
                itemId: articleId,
                userId: authorId,
                pageUrl: pageUrl(),
              })
          : undefined
      }
      statusMessage={statusMessage}
    />
  )
}

type ReplyRequestRows = NonNullable<
  GetArticleQuery['GetArticle']
>['replyRequests']

/**
 * 網友回報補充 and the 補充 form. A logged-out visitor sees only the 補充 that more people
 * found helpful than not; voting, reporting and writing need a login.
 */
function ReplyRequestsPanel({
  articleId,
  replyRequests,
}: {
  articleId: string
  replyRequests: ReplyRequestRows
}) {
  const { user, login } = useAuth()
  const location = useLocation()
  const queryClient = useQueryClient()
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ['GetArticle', articleId] })
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const vote = useMutation({
    mutationFn: (input: { replyRequestId: string; vote: ReplyRequestVote }) =>
      voteReplyRequest({ data: input }),
    onMutate: () => setStatusMessage(null),
    // Keep the votes disabled until the page shows the new counts: the buttons show ownVote.
    onSuccess: refresh,
    onError: () => setStatusMessage('沒有成功，請稍後再試。'),
  })

  // A 補充 that could not be sent because the session had expired. Logging in leaves the page,
  // so the text waits in sessionStorage until the visitor is back.
  const draftId = `reply-request.${articleId}`
  const [draft, setDraft] = useState<string | null>(null)
  // null, not '', when there is none, so the form falls back to the saved 補充.
  useEffect(() => setDraft(readDraft(draftId) || null), [draftId])
  // A mutation, so an expired session reaches the router's handler, which opens the login dialog.
  const save = useMutation({
    mutationFn: (reason: string) =>
      saveReplyRequest({ data: { articleId, reason } }),
    onSuccess: async () => {
      clearSessionStorageDraft(draftId)
      // First the saved 補充, then drop the draft, so the form never goes back to the old text.
      await refresh()
      setDraft(null)
    },
    onError: (error, reason) => {
      if (isAuthExpiredError(error)) writeDraft(draftId, reason)
    },
  })

  const visible = visibleReplyRequests(replyRequests, { loggedIn: !!user })
  const own = findOwnReplyRequest(visible, user?.id)

  return (
    <ReplyRequests
      replyRequests={visible.map((request) => {
        const author = request.user
        const isOwn = !!user && author?.id === user.id
        return {
          id: request.id,
          user: author ?? null,
          // Some end with many blank lines, which whitespace-pre-wrap would show.
          reason: (request.reason ?? '').trim(),
          date: request.updatedAt ?? request.createdAt,
          positiveCount: request.positiveFeedbackCount ?? 0,
          negativeCount: request.negativeFeedbackCount ?? 0,
          // A cached GetArticle may still hold the previous user's vote after logout.
          ownVote:
            user &&
            (request.ownVote === 'UPVOTE' || request.ownVote === 'DOWNVOTE')
              ? request.ownVote
              : null,
          isOwn,
          voteDisabled:
            vote.isPending && vote.variables.replyRequestId === request.id,
          onVote: (value) =>
            user
              ? vote.mutate({ replyRequestId: request.id, vote: value })
              : login(location.pathname),
          onReport:
            author && canReportAbuse(user?.id, author.id)
              ? () =>
                  openSpamReport({
                    // rumors-site reports a 補充 by its article.
                    itemType: 'replyRequest',
                    itemId: articleId,
                    userId: author.id,
                    pageUrl: pageUrl(),
                  })
              : undefined,
        }
      })}
      statusMessage={statusMessage}
      form={
        <ReplyRequestForm
          user={user}
          ownReason={own?.reason}
          draft={draft}
          onSubmit={async (reason) => {
            await save.mutateAsync(reason)
          }}
          onLogin={() => login(location.pathname)}
        />
      }
    />
  )
}
