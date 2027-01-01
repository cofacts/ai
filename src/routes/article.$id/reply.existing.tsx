// /article/:id/reply/existing — 使用既有回應 (Penpot Message-editor-Use Existing Response): reuse a
// reply written for another message. A full page of its own, like reply.new.tsx.

import { useState } from 'react'
import { createFileRoute, notFound, useLocation } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import {
  queryOptions,
  useMutation,
  useQuery,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { useLingui } from '@lingui/react/macro'

import { ExistingReplies } from './-components/ExistingReplies'
import { ReplyEditorLayout } from './-components/ReplyEditorLayout'
import { REPLY_SOURCES, collectExistingReplies } from './-existingReplies'
import { articleToReplyQuery } from './-replyEditor.functions'
import { useOpenSubmittedReply } from './-useOpenSubmittedReply'
import type { ReplySource } from './-existingReplies'

import { useAuth } from '@/lib/auth'
import { MAX_KEYWORD_LENGTH } from '@/lib/search-params/values'
import { resolveAdkUserIdOrThrow } from '@/server/adkUser'
import { cofactsExec } from '@/server/cofacts.server'
import { graphql } from '@/server/gql'

function requireText(value: unknown, name: string): string {
  if (typeof value !== 'string' || !value.trim())
    throw new Error(`${name} must be text`)
  return value.trim()
}

/**
 * Before a search: the replies to the messages people sent together with this one
 * (`cooccurrences`), then those to similar messages (cofacts/rumors-site#635).
 */
export const getReplySuggestions = createServerFn({ method: 'GET' })
  .validator((id: unknown) => requireText(id, 'id'))
  .handler(async ({ data: id }) => {
    const { GetArticle: article } = await cofactsExec(
      graphql(`
        query GetReplySuggestions($id: String!) {
          GetArticle(id: $id) {
            id
            cooccurrences {
              articles {
                articleReplies(statuses: [NORMAL]) {
                  ...ExistingReplyItem
                }
              }
            }
            # By meaning too, which rumors-api does for logged-in users, as on the article page.
            relatedArticles(filter: { replyCount: { GTE: 1 }, embedding: {} }) {
              edges {
                node {
                  articleReplies(statuses: [NORMAL]) {
                    ...ExistingReplyItem
                  }
                }
              }
            }
          }
        }

        fragment ExistingReplyItem on ArticleReply {
          reply {
            id
            type
            text
          }
          article {
            id
            text
            articleType
            status
            thumbnailUrl: attachmentUrl(variant: THUMBNAIL)
          }
        }
      `),
      { id },
    )
    return collectExistingReplies([
      ...(article?.cooccurrences ?? []).flatMap(({ articles }) => articles),
      ...(article?.relatedArticles.edges ?? []).map(({ node }) => node),
    ])
  })

const replySuggestionsQuery = (id: string) =>
  queryOptions({
    queryKey: ['GetReplySuggestions', id],
    queryFn: () => getReplySuggestions({ data: id }),
    staleTime: 60_000,
  })

type ReplySearch = { q: string; source: ReplySource }

const SEARCH_SIZE = 25

/** Best match first, as on /search: messages by words and meaning, replies by words only. */
export const searchExistingReplies = createServerFn({ method: 'GET' })
  .validator((input: ReplySearch): ReplySearch => {
    // Checked at runtime: the RPC input comes from the browser, whatever the type says.
    const { q, source } = (input as Record<string, unknown> | undefined) ?? {}
    const found = REPLY_SOURCES.find((value) => value === source)
    if (!found) throw new Error(`source must be ${REPLY_SOURCES.join(', ')}`)
    return {
      q: requireText(q, 'q').slice(0, MAX_KEYWORD_LENGTH),
      source: found,
    }
  })
  .handler(async ({ data: { q, source } }) => {
    if (source === 'replies') {
      const { ListReplies } = await cofactsExec(
        graphql(`
          query ListRepliesToReuse($q: String!, $first: Int!) {
            ListReplies(
              filter: { moreLikeThis: { like: $q, minimumShouldMatch: "1" } }
              orderBy: [{ _score: DESC }]
              first: $first
            ) {
              edges {
                node {
                  articleReplies(statuses: [NORMAL]) {
                    ...ExistingReplyItem
                  }
                }
              }
            }
          }
        `),
        { q, first: SEARCH_SIZE },
      )
      return collectExistingReplies(
        (ListReplies?.edges ?? []).map(({ node }) => node),
      )
    }
    const { ListArticles } = await cofactsExec(
      graphql(`
        query ListArticlesWithRepliesToReuse($q: String!, $first: Int!) {
          ListArticles(
            filter: {
              moreLikeThis: { like: $q, minimumShouldMatch: "1" }
              embedding: {}
              replyCount: { GTE: 1 }
            }
            orderBy: [{ _score: DESC }]
            first: $first
          ) {
            edges {
              node {
                articleReplies(statuses: [NORMAL]) {
                  ...ExistingReplyItem
                }
              }
            }
          }
        }
      `),
      { q, first: SEARCH_SIZE },
    )
    return collectExistingReplies(
      (ListArticles?.edges ?? []).map(({ node }) => node),
    )
  })

const replySearchQuery = ({ q, source }: ReplySearch) =>
  queryOptions({
    queryKey: [
      source === 'replies'
        ? 'ListRepliesToReuse'
        : 'ListArticlesWithRepliesToReuse',
      q,
    ],
    queryFn: () => searchExistingReplies({ data: { q, source } }),
    staleTime: 60_000,
  })

/** Adds an existing reply to the article; a public write, as the logged-in user. */
export const connectReply = createServerFn({ method: 'POST' })
  .validator((input: { articleId: string; replyId: string }) => {
    const { articleId, replyId } =
      (input as Record<string, unknown> | undefined) ?? {}
    return {
      articleId: requireText(articleId, 'articleId'),
      replyId: requireText(replyId, 'replyId'),
    }
  })
  .handler(async ({ data }) => {
    // An expired session opens the login dialog, as in createReply.
    await resolveAdkUserIdOrThrow()
    await cofactsExec(
      graphql(`
        mutation ConnectReply($articleId: String!, $replyId: String!) {
          CreateArticleReply(articleId: $articleId, replyId: $replyId) {
            replyId
          }
        }
      `),
      data,
    )
  })

export const Route = createFileRoute('/article/$id/reply/existing')({
  staticData: { hideGlobalFooter: true },
  loader: async ({ context, params }) => {
    const { GetArticle: article } = await context.queryClient.ensureQueryData(
      articleToReplyQuery(params.id),
    )
    if (!article) throw notFound()
  },
  head: () => ({ meta: [{ title: '使用既有回應 | Cofacts 真的假的' }] }),
  component: ExistingReplyPage,
})

function ExistingReplyPage() {
  const { t } = useLingui()
  const { id } = Route.useParams()
  const { data } = useSuspenseQuery(articleToReplyQuery(id))
  // The loader threw notFound() when there was no article.
  const article = data.GetArticle!
  const { user, login } = useAuth()
  const { pathname } = useLocation()
  const openSubmittedReply = useOpenSubmittedReply(id)
  const [originalOpen, setOriginalOpen] = useState(false)
  const [search, setSearch] = useState<ReplySearch>({
    q: '',
    source: 'messages',
  })

  const suggestions = useQuery({
    ...replySuggestionsQuery(id),
    enabled: !!user && !search.q,
  })
  const results = useQuery({
    ...replySearchQuery(search),
    enabled: !!user && !!search.q,
  })
  const shown = search.q ? results : suggestions

  const connect = useMutation({
    mutationFn: (replyId: string) =>
      connectReply({ data: { articleId: id, replyId } }),
    onSuccess: (_, replyId) => openSubmittedReply(replyId),
  })

  const used = new Set(article.usedReplies.map(({ replyId }) => replyId))
  return (
    <ReplyEditorLayout
      title={t`Use existing replies`}
      tab="existing"
      article={article}
      loggedIn={!!user}
      onLogin={() => login(pathname)}
      originalOpen={originalOpen}
      onOriginalOpenChange={setOriginalOpen}
    >
      <ExistingReplies
        replies={shown.data?.filter((reply) => !used.has(reply.id))}
        // A refetch that fails keeps the list already on screen.
        failed={shown.isLoadingError}
        onRetry={() => void shown.refetch()}
        search={search}
        onSearch={setSearch}
        onUse={(replyId) => connect.mutate(replyId)}
        // Until the message's page opens, so the reply can't be sent twice.
        usingReplyId={
          connect.isPending || connect.isSuccess ? connect.variables : undefined
        }
        failedReplyId={connect.isError ? connect.variables : undefined}
      />
    </ReplyEditorLayout>
  )
}
