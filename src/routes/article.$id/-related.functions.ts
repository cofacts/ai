// Server functions for the parts of /article/:id around the message: AI 自動分析
// (rumors-api `aiReplies`), 訊息組合 (`cooccurrences`) and 相似可疑訊息
// (`relatedArticles`), and the 👍 / 👎 on an AI reply. They are a query of their
// own, not fields of GetArticle: the page renders without them when rumors-api
// fails to answer. The loader awaits GetArticleRelated, so the server render
// has the links between messages (for crawlers and AI) and 本頁索引 knows
// whether there is an AI reply. It matches by text only, which is quick; the
// slower kNN search is GetArticleRelatedKnn, which only the browser of a
// logged-in user asks for, after the page is up.

import { createServerFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { queryOptions } from '@tanstack/react-query'

import { cofactsExec } from '@/server/cofacts.server'
import { graphql } from '@/server/gql'
import { SESSION_COOKIE_NAME } from '@/server/sessionCookie'

function requireId(value: unknown, name: string): string {
  if (typeof value !== 'string' || !value)
    throw new Error(`${name} must be text`)
  return value
}

export const getArticleRelated = createServerFn({ method: 'GET' })
  .validator((id: unknown) => requireId(id, 'id'))
  .handler(async ({ data: id }) => {
    const result = await cofactsExec(
      graphql(`
        query GetArticleRelated($id: String!) {
          GetArticle(id: $id) {
            id
            aiReplies {
              id
              text
            }
            cooccurrences {
              createdAt
              articles {
                ...RelatedArticleItem
              }
            }
            relatedArticles {
              edges {
                node {
                  ...RelatedArticleItem
                }
              }
            }
          }
        }

        fragment RelatedArticleItem on Article {
          id
          text
          articleType
          replyRequestCount
          replyCount
          # A JPEG for IMAGE; for VIDEO rumors-api still answers with the
          # original file (rumors-api#326), so the page shows a video's text.
          thumbnailUrl: attachmentUrl(variant: THUMBNAIL)
        }
      `),
      { id },
    )
    return {
      ...result,
      // The time of the answer, for 「3 小時前」: the server render and the
      // browser count from the same moment, so they write the same text.
      now: new Date().toISOString(),
      // Voting on an AI reply needs rumors-api's Langfuse project; without its
      // key the buttons are left out instead of failing on click.
      aiReplyVoting: !!(
        process.env.RUMORS_LANGFUSE_BASE_URL &&
        process.env.RUMORS_LANGFUSE_PUBLIC_KEY
      ),
    }
  })

/** queryKey = [GraphQL operation name, variables]. */
export const articleRelatedQuery = (id: string) =>
  queryOptions({
    queryKey: ['GetArticleRelated', id],
    queryFn: () => getArticleRelated({ data: id }),
    staleTime: 5 * 60_000,
  })

/**
 * 相似可疑訊息 by embedding (kNN) as well as text. Like rumors-site, for
 * logged-in users only: it costs an Elasticsearch kNN query on every view, and
 * most views are anonymous. Null without a session, so a stale login in the
 * browser gets nothing instead of a second text match.
 */
export const getArticleRelatedKnn = createServerFn({ method: 'GET' })
  .validator((id: unknown) => requireId(id, 'id'))
  .handler(async ({ data: id }) => {
    if (!getCookie(SESSION_COOKIE_NAME)) return null
    const { GetArticle } = await cofactsExec(
      graphql(`
        query GetArticleRelatedKnn($id: String!) {
          GetArticle(id: $id) {
            id
            relatedArticles(filter: { embedding: {} }) {
              edges {
                node {
                  ...RelatedArticleItem
                }
              }
            }
          }
        }
      `),
      { id },
    )
    return GetArticle?.relatedArticles ?? null
  })

/**
 * The page asks for it in the browser only, once someone is logged in
 * (`enabled`); the key leaves the login out, as the page drops it on logout.
 */
export const articleRelatedKnnQuery = (id: string) =>
  queryOptions({
    queryKey: ['GetArticleRelatedKnn', id],
    queryFn: () => getArticleRelatedKnn({ data: id }),
    staleTime: 5 * 60_000,
  })

/** 1 = 👍, -1 = 👎, 0 = the vote taken back. */
export type AiReplyVote = 1 | -1 | 0

export type AiReplyVoteInput = {
  /** rumors-api `AIReply.id`, which is also its Langfuse trace id. */
  aiReplyId: string
  /** One voter per page load, as on rumors-site: see `aiReplyVoterId`. */
  voterId: string
  vote: AiReplyVote
  comment?: string
}

const COMMENT_MAX_LENGTH = 2000
const VOTER_ID = /^[a-z0-9]{1,32}$/

export function validateAiReplyVote(input: unknown): AiReplyVoteInput {
  const { aiReplyId, voterId, vote, comment } = (input ?? {}) as Record<
    string,
    unknown
  >
  if (typeof voterId !== 'string' || !VOTER_ID.test(voterId))
    throw new Error('voterId must be 1–32 lowercase letters or digits')
  if (vote !== 1 && vote !== -1 && vote !== 0)
    throw new Error('vote must be 1, -1 or 0')
  if (comment !== undefined && typeof comment !== 'string')
    throw new Error('comment must be text')
  const trimmed = comment?.trim()
  return {
    aiReplyId: requireId(aiReplyId, 'aiReplyId'),
    voterId,
    vote,
    comment: trimmed ? trimmed.slice(0, COMMENT_MAX_LENGTH) : undefined,
  }
}

/**
 * 👍 / 👎 on an AI reply, as rumors-site's AIReplySection/VoteButtons does it: a
 * Langfuse score named `user-feedback` on the reply's trace in rumors-api's
 * Langfuse project (not this repo's ADK project). The score id is
 * `${aiReplyId}__${voterId}`, so voting again or adding a comment updates the
 * same score. No login needed. Only the project's public key is used: it can
 * create scores and nothing else.
 */
export const voteAiReply = createServerFn({ method: 'POST' })
  .validator(validateAiReplyVote)
  .handler(async ({ data }) => {
    const baseUrl = process.env.RUMORS_LANGFUSE_BASE_URL
    const publicKey = process.env.RUMORS_LANGFUSE_PUBLIC_KEY
    if (!baseUrl || !publicKey) throw new Error('AI reply voting is off')

    const now = new Date().toISOString()
    const response = await fetch(new URL('/api/public/ingestion', baseUrl), {
      method: 'POST',
      headers: {
        // `Bearer` is Langfuse's scheme for a public key alone, as its web SDK
        // sends it; `Basic` needs the secret key too and gets a 401 without it.
        Authorization: `Bearer ${publicKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        batch: [
          {
            id: crypto.randomUUID(),
            type: 'score-create',
            timestamp: now,
            body: {
              id: `${data.aiReplyId}__${data.voterId}`,
              traceId: data.aiReplyId,
              name: 'user-feedback',
              value: data.vote,
              ...(data.comment ? { comment: data.comment } : {}),
            },
          },
        ],
      }),
    })
    // The ingestion API answers 207 with per-event errors in the body.
    const body = (await response.json().catch(() => null)) as {
      errors?: Array<unknown>
    } | null
    if (!response.ok || (body?.errors?.length ?? 0) > 0) {
      throw new Error(`Langfuse responded ${response.status}`)
    }
    return { ok: true as const }
  })
