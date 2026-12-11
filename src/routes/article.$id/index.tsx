import { useState } from 'react'
import { createFileRoute, notFound, useLocation } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'

import { ArticleCategories } from './-components/ArticleCategories'
import { ArticleOriginal } from './-components/ArticleOriginal'
import { ArticleQuickNav } from './-components/ArticleQuickNav'
import { ArticleSection } from './-components/ArticleSection'
import { CategoryDialog } from './-components/CategoryDialog'
import {
  addArticleCategory,
  categoriesQuery,
  categoryDisagreementsQuery,
  removeArticleCategory,
  voteArticleCategory,
} from './-categories.functions'
import {
  articleReplyFeedbacksQuery,
  updateArticleReplyStatus,
  voteArticleReply,
} from './-replies.functions'
import {
  ARTICLE_SECTION_IDS,
  getQuickNavItems,
  replyAnchorId,
  replyShareText,
  splitArticleReplies,
} from './-lib'
import type { CategoryVote } from './-categories.functions'
import type { CategoryOptionData } from './-components/CategoryDialog'
import type { ReplyType } from '@/components/FactCheckReplyTitle'
import type { ReplyFeedbackReason } from '@/components/ReplyFeedback'
import type { GetArticleQuery } from '@/server/gql/graphql'

import { FactCheckReply } from '@/components/FactCheckReply'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuth } from '@/lib/auth'
import { canReportAbuse, getSpamReportUrl } from '@/lib/spamReport'
import { cn } from '@/lib/utils'
import {
  TERMS_AUTHOR,
  TERMS_AUTHOR_URL,
  TERMS_LICENSE,
  TERMS_LICENSE_URL,
  TERMS_SHORT_LICENSE,
} from '@/lib/terms'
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
            createdAt
            replyRequestCount
            attachmentUrl(variant: PREVIEW)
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
                # 被引用 N 次: the messages that use this reply.
                articleReplies(statuses: [NORMAL]) {
                  articleId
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

const TITLE_LENGTH = 60
const DESCRIPTION_LENGTH = 160

export const Route = createFileRoute('/article/$id/')({
  // Awaited so a failed query reaches the router (500 + error component). rumors-api
  // answers an unknown id with null, which is a 404 here. Only head()'s fields are returned:
  // the page reads the cache.
  loader: async ({ context, params }) => {
    const { GetArticle: article } = await context.queryClient.ensureQueryData(
      articleQuery(params.id),
    )
    if (!article) throw notFound()
    const text = article.text?.trim() ?? ''
    return {
      title: text.slice(0, TITLE_LENGTH),
      description: text.slice(0, DESCRIPTION_LENGTH),
      // Taken once, on the server for the first render, so the server and the
      // browser write 「3 小時前」 alike (FactCheckReply `now`).
      now: new Date().toISOString(),
    }
  },
  head: ({ loaderData }) => {
    const title = `${loaderData?.title || '可疑訊息'} | Cofacts 真的假的`
    return {
      meta: [
        { title },
        { property: 'og:title', content: title },
        ...(loaderData?.description
          ? [
              { name: 'description', content: loaderData.description },
              { property: 'og:description', content: loaderData.description },
            ]
          : []),
      ],
    }
  },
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
  const quickNavItems = getQuickNavItems({ replyCount: replies.length })
  const { user, login } = useAuth()
  const location = useLocation()

  return (
    <main className="mx-auto flex w-full max-w-[1136px] flex-1 flex-col gap-spacing-32 px-spacing-20 py-spacing-32 lg:grid lg:grid-cols-[minmax(0,1fr)_200px] lg:items-start lg:px-spacing-48">
      {/* The design shows no page title; the h1 is for screen readers and outlines. */}
      <h1 className="sr-only">可疑訊息</h1>

      {/* First in the DOM so the mobile row sits at the top; the second column on desktop. */}
      <ArticleQuickNav items={quickNavItems} className="lg:col-start-2" />

      <div className="flex flex-col gap-spacing-48 lg:col-start-1 lg:row-start-1">
        <ArticleSection id={ARTICLE_SECTION_IDS.original} title="原始訊息">
          <ArticleOriginal
            text={article.text}
            articleType={article.articleType}
            attachmentUrl={article.attachmentUrl}
            // GetArticle stays cached for a while after logout, so the original
            // file's URL counts only while someone is logged in.
            originalAttachmentUrl={user ? article.originalAttachmentUrl : null}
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
        </ArticleSection>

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

        {replies.length === 0 && (
          <ArticleSection
            id={ARTICLE_SECTION_IDS.aiAnalysis}
            title="AI 自動分析"
          >
            <p className="text-type-body-m text-text-secondary">準備中。</p>
          </ArticleSection>
        )}

        <ArticleSection
          id={ARTICLE_SECTION_IDS.similar}
          title="相似可疑訊息與組合"
        >
          <p className="text-type-body-m text-text-secondary">準備中。</p>
        </ArticleSection>
      </div>
    </main>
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
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const allCategories = useQuery({ ...categoriesQuery, enabled: open })
  const disagreements = useQuery({
    ...categoryDisagreementsQuery({
      articleId,
      categoryId: disagreeingId ?? '',
    }),
    enabled: open && disagreeingId !== null,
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
            setStatusMessage(null)
          }
        }}
        categories={options}
        loadFailed={allCategories.isError}
        busyCategoryId={write.isPending ? write.variables.categoryId : null}
        statusMessage={statusMessage}
        disagreeingId={disagreeingId}
        disagreements={disagreements.data}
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

/** This page without its query or hash: what 分享 and 檢舉 point to. */
const pageUrl = () => window.location.origin + window.location.pathname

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
            const button = statusButton(articleReply)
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
                />
                {button && (
                  // Not in Penpot: a strip under one's own reply, inside the same frame.
                  <div className="flex border border-t-0 border-border-accent bg-surface-base px-spacing-20 pb-spacing-20 md:px-spacing-32 md:pb-spacing-24">
                    {button}
                  </div>
                )}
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

      {replies.length > 0 && (
        <p className="text-type-caption text-text-secondary md:text-type-body-s">
          以上內容由
          <a href={TERMS_AUTHOR_URL} className="underline">
            {TERMS_AUTHOR}
          </a>
          提供，以{' '}
          <a href={TERMS_LICENSE_URL} className="underline">
            {TERMS_LICENSE} ({TERMS_SHORT_LICENSE})
          </a>{' '}
          釋出，於後續重製或散布時，原社群顯名及每一則查證的出處連結皆必須被完整引用。
        </p>
      )}

      <Dialog open={deletedOpen} onOpenChange={setDeletedOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto md:max-w-[720px]">
          <DialogHeader>
            <DialogTitle>已刪除的回應</DialogTitle>
          </DialogHeader>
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
          <DialogClose
            render={
              <Button variant="outline" className="self-end">
                關閉
              </Button>
            }
          />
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
}: {
  articleId: string
  articleReply: ArticleReplyRow
  now: string
  onStatusMessage: (message: string) => void
  readOnly?: boolean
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
              pageUrl: pageUrl(),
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
      citationCount={reply?.articleReplies.length ?? 0}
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
                articleUrl: pageUrl(),
              })
              try {
                if (typeof navigator.share === 'function') {
                  await navigator.share({ text })
                  onStatusMessage('分享成功！')
                } else {
                  await navigator.clipboard.writeText(text)
                  onStatusMessage('已複製到剪貼簿！')
                }
              } catch (error) {
                // Closing the share sheet is not a failure.
                if (
                  error instanceof DOMException &&
                  error.name === 'AbortError'
                )
                  return
                onStatusMessage('沒有成功，請稍後再試。')
              }
            }
      }
      onReport={
        author && canReportAbuse(user?.id, author.id)
          ? () =>
              window.open(
                getSpamReportUrl({
                  itemType: 'reply',
                  itemId: replyId,
                  userId: author.id,
                  pageUrl: pageUrl(),
                }),
                '_blank',
                'noopener,noreferrer',
              )
          : undefined
      }
    />
  )
}
