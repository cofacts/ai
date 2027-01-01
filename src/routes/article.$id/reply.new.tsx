// /article/:id/reply/new — 撰寫新回應 (Penpot Message-editor-Write Response…), a full page of its
// own: the article page has no layout route, so nothing of it renders around this one.

import { useState } from 'react'
import { createFileRoute, notFound, useLocation } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { useLingui } from '@lingui/react/macro'

import { ReplyEditorLayout } from './-components/ReplyEditorLayout'
import { ReplyForm } from './-components/ReplyForm'
import { REPLY_TYPES } from './-replyDraft'
import { articleToReplyQuery } from './-replyEditor.functions'
import { useOpenSubmittedReply } from './-useOpenSubmittedReply'
import type { ReplyInput } from './-replyDraft'

import { useAuth } from '@/lib/auth'
import { resolveAdkUserIdOrThrow } from '@/server/adkUser'
import { cofactsExec } from '@/server/cofacts.server'
import { graphql } from '@/server/gql'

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

export const Route = createFileRoute('/article/$id/reply/new')({
  staticData: { hideGlobalFooter: true },
  loader: async ({ context, params }) => {
    const { GetArticle: article } = await context.queryClient.ensureQueryData(
      articleToReplyQuery(params.id),
    )
    if (!article) throw notFound()
  },
  head: () => ({ meta: [{ title: '撰寫新回應 | Cofacts 真的假的' }] }),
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
  const openSubmittedReply = useOpenSubmittedReply(id)
  const [originalOpen, setOriginalOpen] = useState(false)

  const submit = useMutation({
    mutationFn: (input: ReplyInput) =>
      createReply({ data: { ...input, articleId: id } }),
    onSuccess: ({ replyId }) => openSubmittedReply(replyId),
  })

  return (
    <ReplyEditorLayout
      title={t`Compose a new reply`}
      tab="new"
      article={article}
      loggedIn={!!user}
      onLogin={() => login(pathname)}
      originalOpen={originalOpen}
      onOriginalOpenChange={setOriginalOpen}
    >
      {user && (
        <ReplyForm
          articleId={id}
          user={user}
          hasReplies={article.articleReplies.length > 0}
          onSubmit={async (input) => {
            await submit.mutateAsync(input)
          }}
          onCancel={() => void navigate({ to: '/article/$id', params: { id } })}
          onEditorFocus={() => setOriginalOpen(false)}
        />
      )}
    </ReplyEditorLayout>
  )
}
