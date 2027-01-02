// /article/:id/reply/new — 撰寫新回應 (Penpot Message-editor-Write Response…), a full page of its
// own: the article page has no layout route, so nothing of it renders around this one.

import { useState } from 'react'
import { createFileRoute, notFound, useLocation } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import {
  queryOptions,
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { msg } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'

import { ArticleBody } from './-components/ArticleOriginal'
import { EditorTabs } from './-components/EditorTabs'
import { OriginalMessage } from './-components/OriginalMessage'
import { ReplyForm } from './-components/ReplyForm'
import { replyAnchorId, summarizeText } from './-lib'
import { REPLY_TYPES } from './-replyDraft'
import type { ReplyInput } from './-replyDraft'

import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth'
import { getI18n } from '@/lib/i18n/i18n'
import { getPageTitle } from '@/lib/i18n/pageMeta'
import { resolveAdkUserIdOrThrow } from '@/server/adkUser'
import { cofactsExec } from '@/server/cofacts.server'
import { graphql } from '@/server/gql'

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Set by the reply editor: /article/:id says the reply is in. */
    replySubmitted?: boolean
  }
}

const getArticleToReply = createServerFn({ method: 'GET' })
  .validator((id: string) => {
    if (typeof id !== 'string' || !id) throw new Error('id must be text')
    return id
  })
  .handler(({ data: id }) =>
    cofactsExec(
      graphql(`
        query GetArticleToReply($id: String!) {
          GetArticle(id: $id) {
            id
            text
            articleType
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
            articleReplies(statuses: [NORMAL]) {
              replyId
            }
          }
        }
      `),
      { id },
    ),
  )

const articleToReplyQuery = (id: string) =>
  queryOptions({
    queryKey: ['GetArticleToReply', id],
    queryFn: () => getArticleToReply({ data: id }),
    staleTime: 60_000,
  })

/** Creates a reply and attaches it to the article; a public write, as the logged-in user. */
export const createReply = createServerFn({ method: 'POST' })
  .validator((input: ReplyInput & { articleId: string }) => {
    // Checked at runtime: the RPC body comes from the browser, whatever the type says.
    const { articleId, type, text, reference } =
      (input as Record<string, unknown> | null | undefined) ?? {}
    if (typeof articleId !== 'string' || !articleId) {
      throw new Error('articleId must be text')
    }
    const replyType = REPLY_TYPES.find((value) => value === type)
    if (!replyType) throw new Error(`type must be ${REPLY_TYPES.join(', ')}`)
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('text must not be empty')
    }
    if (typeof reference !== 'string') throw new Error('reference must be text')
    // rumors-api's rule too, but it takes a reference of only spaces.
    if (replyType !== 'NOT_ARTICLE' && !reference.trim()) {
      throw new Error('reference is required unless type is NOT_ARTICLE')
    }
    return {
      articleId,
      type: replyType,
      text: text.trim(),
      reference: reference.trim(),
    }
  })
  .handler(async ({ data }) => {
    // With an expired session, cofactsExec would retry logged out and rumors-api would refuse the
    // write with an error like any other. This one opens the login dialog instead.
    await resolveAdkUserIdOrThrow()
    const { CreateReply } = await cofactsExec(
      graphql(`
        mutation CreateReply(
          $articleId: String!
          $type: ReplyTypeEnum!
          $text: String!
          $reference: String
        ) {
          CreateReply(
            articleId: $articleId
            type: $type
            text: $text
            reference: $reference
          ) {
            id
          }
        }
      `),
      data,
    )
    return { replyId: CreateReply?.id ?? null }
  })

const EXCERPT_LENGTH = 100

export const Route = createFileRoute('/article/$id/reply/new')({
  staticData: { hideGlobalFooter: true },
  loader: async ({ context, params }) => {
    const { GetArticle: article } = await context.queryClient.ensureQueryData(
      articleToReplyQuery(params.id),
    )
    if (!article) throw notFound()
    const i18n = await getI18n(context.locale)
    return {
      title: getPageTitle(context.locale, i18n._(msg`Compose a new reply`)),
    }
  },
  head: ({ loaderData }) =>
    loaderData ? { meta: [{ title: loaderData.title }] } : {},
  component: NewReplyPage,
})

function NewReplyPage() {
  const { t } = useLingui()
  const { id } = Route.useParams()
  const { data } = useSuspenseQuery(articleToReplyQuery(id))
  // The loader threw notFound() when there was no article.
  const article = data.GetArticle!
  const { user, login } = useAuth()
  const { pathname } = useLocation()
  const navigate = Route.useNavigate()
  const queryClient = useQueryClient()
  const [originalOpen, setOriginalOpen] = useState(false)

  const submit = useMutation({
    mutationFn: (input: ReplyInput) =>
      createReply({ data: { ...input, articleId: id } }),
    onSuccess: async ({ replyId }) => {
      // Dropped, not invalidated: the article page's loader takes cached data even when stale, and
      // the hash needs the new reply to be there.
      queryClient.removeQueries({ queryKey: ['GetArticle', id] })
      // This page's own query is still on screen: refetch it the next time it opens.
      await queryClient.invalidateQueries({
        queryKey: ['GetArticleToReply', id],
        refetchType: 'none',
      })
      await navigate({
        to: '/article/$id',
        params: { id },
        hash: replyId ? replyAnchorId(replyId) : 'replies',
        state: { replySubmitted: true },
        // Back then goes to where the user was before the editor, not to an empty form.
        replace: true,
      })
    },
  })

  return (
    <main className="flex flex-1 flex-col bg-surface-raised">
      <h1 className="sr-only">{t`Compose a new reply`}</h1>
      <OriginalMessage
        excerpt={summarizeText(article.text, EXCERPT_LENGTH)}
        open={originalOpen}
        onOpenChange={setOriginalOpen}
      >
        <ArticleBody
          text={article.text}
          articleType={article.articleType}
          attachmentUrl={article.attachmentUrl}
          thumbnailUrl={article.thumbnailUrl}
          // The query stays cached for a while after logout.
          originalAttachmentUrl={user ? article.originalAttachmentUrl : null}
          attachmentMetadata={article.attachmentMetadata}
          hyperlinks={article.hyperlinks?.flatMap((link) =>
            link?.url ? [{ ...link, url: link.url }] : [],
          )}
          onLogin={() => login(pathname)}
        />
        {/* A media message's transcript, which rumors-site's editor shows under the media. */}
        {article.articleType !== 'TEXT' && article.text && (
          <p className="text-type-body-m wrap-anywhere whitespace-pre-wrap text-text-primary">
            {article.text}
          </p>
        )}
      </OriginalMessage>

      <div className="mx-auto w-full max-w-[1136px] px-spacing-16 pt-spacing-20 pb-spacing-32 md:px-spacing-48 md:pt-spacing-32 md:pb-spacing-64">
        {/* 使用既有回應 gets its href with its page (cofacts/ai#184, PR 7). */}
        <EditorTabs selected="new" hrefs={{ new: pathname }}>
          {user ? (
            <ReplyForm
              articleId={id}
              user={user}
              hasReplies={article.articleReplies.length > 0}
              onSubmit={async (input) => {
                await submit.mutateAsync(input)
              }}
              onCancel={() =>
                void navigate({ to: '/article/$id', params: { id } })
              }
              onEditorFocus={() => setOriginalOpen(false)}
            />
          ) : (
            <div className="flex flex-col items-center gap-spacing-16 rounded-radius-10 bg-surface-base px-spacing-20 py-spacing-48">
              <p className="text-type-body-m text-text-primary">
                {t`Please login first.`}
              </p>
              <Button size="lg" onClick={() => login(pathname)}>
                {t`Login`}
              </Button>
            </div>
          )}
        </EditorTabs>
      </div>
    </main>
  )
}
