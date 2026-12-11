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

import { AiAnalysisPanel } from './-components/AiAnalysisPanel'
import { ArticleCategories } from './-components/ArticleCategories'
import { ArticleOriginal } from './-components/ArticleOriginal'
import { ArticleQuickNav } from './-components/ArticleQuickNav'
import { ArticleSection } from './-components/ArticleSection'
import { CategoryDialog } from './-components/CategoryDialog'
import { RelatedArticles } from './-components/RelatedArticles'
import {
  addArticleCategory,
  categoriesQuery,
  categoryDisagreementsQuery,
  removeArticleCategory,
  voteArticleCategory,
} from './-categories.functions'
import { articleRelatedQuery, voteAiReply } from './-related.functions'
import {
  ARTICLE_SECTION_IDS,
  aiCheckHref,
  getArticleHead,
  getQuickNavItems,
  groupCooccurrences,
  ogImageVersion,
  ogReplyTypeCounts,
  replyAnchorId,
  summarizeText,
} from './-lib'
import type { CategoryVote } from './-categories.functions'
import type { AiReplyVote } from './-related.functions'
import type { CategoryOptionData } from './-components/CategoryDialog'
import type { ReplyType } from '@/components/FactCheckReplyTitle'
import type {
  GetArticleQuery,
  RelatedArticleItemFragment,
} from '@/server/gql/graphql'

import { FactCheckReplyTitle } from '@/components/FactCheckReplyTitle'
import { useAuth } from '@/lib/auth'
import { getPageOrigin } from '@/lib/pageOrigin'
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
            articleReplies(statuses: [NORMAL]) {
              replyId
              replyType
              reply {
                text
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
    // AI 自動分析 and the right column, asked for alongside the message. The
    // page renders without them (the browser asks again), so a failure here
    // doesn't fail the page.
    const related = context.queryClient
      .ensureQueryData(articleRelatedQuery(params.id))
      .catch(() => undefined)
    const { GetArticle: article } = await context.queryClient.ensureQueryData(
      articleQuery(params.id),
    )
    if (!article) throw notFound()
    await related
    const replyTypes = article.articleReplies.map((reply) => reply.replyType)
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
    }
  },
  head: ({ loaderData }) => (loaderData ? getArticleHead(loaderData) : {}),
  component: ArticlePage,
})

function ArticlePage() {
  const { id } = Route.useParams()
  const { data } = useSuspenseQuery(articleQuery(id))
  // The loader threw notFound() when there was no article.
  const article = data.GetArticle!
  const replies = article.articleReplies
  const quickNavItems = getQuickNavItems({ replyCount: replies.length })
  const { user, login } = useAuth()
  const location = useLocation()

  return (
    // Penpot MessagePage-1440: 快速索引 on the left, the message in the middle and
    // 訊息組合 / 相似可疑訊息 on the right. Below xl the right column moves under
    // the middle one; on mobile everything is one column.
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-spacing-32 px-spacing-20 py-spacing-32 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start lg:gap-x-spacing-20 lg:px-spacing-48 xl:grid-cols-[238px_minmax(0,1fr)_298px] xl:px-spacing-64">
      {/* The design shows no page title; the h1 is for screen readers and outlines. */}
      <h1 className="sr-only">可疑訊息</h1>

      {/* First in the DOM so the mobile row sits at the top; the left column on desktop. */}
      <ArticleQuickNav
        items={quickNavItems}
        checkHref={aiCheckHref(article.id)}
        className="lg:row-span-2"
      />

      <div className="flex flex-col gap-spacing-48">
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
          title={`查核回應 (${replies.length})`}
        >
          {replies.length === 0 ? (
            <p className="text-type-body-m text-text-secondary">
              這則訊息還沒有查核回應。
            </p>
          ) : (
            <ul className="flex flex-col gap-spacing-24">
              {replies.map((articleReply) => (
                <li
                  key={articleReply.replyId}
                  id={replyAnchorId(articleReply.replyId)}
                  className="flex scroll-mt-[124px] flex-col gap-spacing-8 lg:scroll-mt-[88px]"
                >
                  {articleReply.replyType && (
                    <FactCheckReplyTitle
                      type={articleReply.replyType as ReplyType}
                    />
                  )}
                  <p className="text-type-body-m whitespace-pre-wrap text-text-primary">
                    {articleReply.reply?.text}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </ArticleSection>

        {replies.length === 0 && <AiAnalysisSection articleId={article.id} />}
      </div>

      <ArticleRelatedSection articleId={article.id} />
    </main>
  )
}

/**
 * AI 自動分析, shown while no one has fact-checked the message (Penpot 開發 Note),
 * with rumors-api's AI reply and 👍 / 👎. Renders nothing until the reply has
 * loaded, and after a failure.
 */
function AiAnalysisSection({ articleId }: { articleId: string }) {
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

  if (!data) return null
  // rumors-site shows the first one; rumors-api keeps the latest successful reply there.
  const aiReply = data.GetArticle?.aiReplies[0]
  return (
    <AiAnalysisPanel
      id={ARTICLE_SECTION_IDS.aiAnalysis}
      text={aiReply?.text ?? null}
      discussHref={aiCheckHref(articleId)}
      voting={
        data.aiReplyVoting && aiReply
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
          articles={(related?.relatedArticles.edges ?? []).map(({ node }) =>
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
