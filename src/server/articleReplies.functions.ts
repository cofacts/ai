// Server functions for one reply on a message, used by /article/:id and /reply/:id (rumors-site's
// ArticleReplyFeedbackControl and ReplyActions): voting on a reply with a reason,
// the reasons others gave, and deleting or restoring one's own reply. The writes
// need a logged-in user; rumors-api rejects them otherwise. The replies themselves
// come with GetArticle (/article/:id) and GetReply (/reply/:id).

import { createServerFn } from '@tanstack/react-start'
import { queryOptions } from '@tanstack/react-query'

import { cofactsExec } from '@/server/cofacts.server'
import { graphql } from '@/server/gql'

/** rumors-site has no limit; this keeps one reason from filling the list. */
const COMMENT_MAX_LENGTH = 1000

type ArticleReplyInput = { articleId: string; replyId: string }

function requireText(value: unknown, name: string): string {
  if (typeof value !== 'string' || !value)
    throw new Error(`${name} must be text`)
  return value
}

/** Checked at runtime: the RPC body comes from the browser, whatever the type says. */
function fields(input: unknown) {
  return (input as Record<string, unknown> | null | undefined) ?? {}
}

function validateArticleReply(input: unknown): ArticleReplyInput {
  const { articleId, replyId } = fields(input)
  return {
    articleId: requireText(articleId, 'articleId'),
    replyId: requireText(replyId, 'replyId'),
  }
}

/** rumors-api `FeedbackVote`. NEUTRAL takes a vote back. */
export type ArticleReplyVote = 'UPVOTE' | 'DOWNVOTE' | 'NEUTRAL'

const VOTES: ReadonlyArray<ArticleReplyVote> = ['UPVOTE', 'DOWNVOTE', 'NEUTRAL']

/** 有幫助 / 沒幫助 with an optional reason, or NEUTRAL to take the vote back. */
export const voteArticleReply = createServerFn({ method: 'POST' })
  .validator(
    (
      input: ArticleReplyInput & { vote: ArticleReplyVote; comment?: string },
    ) => {
      const ids = validateArticleReply(input)
      const { vote, comment } = fields(input)
      if (!VOTES.includes(vote as ArticleReplyVote)) {
        throw new Error('vote must be UPVOTE, DOWNVOTE or NEUTRAL')
      }
      if (comment !== undefined && typeof comment !== 'string') {
        throw new Error('comment must be text')
      }
      return {
        ...ids,
        vote: vote as ArticleReplyVote,
        // Taking a vote back carries no reason.
        comment:
          vote === 'NEUTRAL'
            ? undefined
            : Array.from(comment?.trim() ?? '')
                .slice(0, COMMENT_MAX_LENGTH)
                .join('') || undefined,
      }
    },
  )
  .handler(({ data }) =>
    cofactsExec(
      graphql(`
        mutation VoteArticleReply(
          $articleId: String!
          $replyId: String!
          $vote: FeedbackVote!
          $comment: String
        ) {
          CreateOrUpdateArticleReplyFeedback(
            articleId: $articleId
            replyId: $replyId
            vote: $vote
            comment: $comment
          ) {
            replyId
          }
        }
      `),
      data,
    ),
  )

/**
 * Everyone's votes on one reply, for 看理由: rumors-site lists those with a
 * comment and those without. Only NORMAL ones; rumors-site also shows a blocked
 * user their BLOCKED ones, which is not done here.
 */
export const listArticleReplyFeedbacks = createServerFn({ method: 'GET' })
  .validator(validateArticleReply)
  .handler(async ({ data }) => {
    const result = await cofactsExec(
      graphql(`
        query ListArticleReplyFeedbacks(
          $articleId: String!
          $replyId: String!
        ) {
          ListArticleReplyFeedbacks(
            filter: {
              articleId: $articleId
              replyId: $replyId
              statuses: [NORMAL]
            }
            first: 1000
          ) {
            edges {
              node {
                id
                vote
                comment
                createdAt
                user {
                  id
                  name
                  avatarUrl
                  avatarType
                  avatarData
                }
              }
            }
          }
        }
      `),
      data,
    )
    return (
      result.ListArticleReplyFeedbacks?.edges.flatMap(({ node }) =>
        node.vote === 'UPVOTE' || node.vote === 'DOWNVOTE'
          ? [{ ...node, vote: node.vote }]
          : [],
      ) ?? []
    )
  })

export const articleReplyFeedbacksQuery = (input: ArticleReplyInput) =>
  queryOptions({
    queryKey: ['ListArticleReplyFeedbacks', input],
    queryFn: () => listArticleReplyFeedbacks({ data: input }),
    staleTime: 60_000,
  })

export type ArticleReplyStatus = 'NORMAL' | 'DELETED'

/**
 * Deletes one's own reply from this message (DELETED), or restores it (NORMAL).
 * Only its author can (`canUpdateStatus`); the reply stays on other messages.
 */
export const updateArticleReplyStatus = createServerFn({ method: 'POST' })
  .validator((input: ArticleReplyInput & { status: ArticleReplyStatus }) => {
    const ids = validateArticleReply(input)
    const { status } = fields(input)
    if (status !== 'NORMAL' && status !== 'DELETED') {
      throw new Error('status must be NORMAL or DELETED')
    }
    return { ...ids, status: status as ArticleReplyStatus }
  })
  .handler(({ data }) =>
    cofactsExec(
      graphql(`
        mutation UpdateArticleReplyStatus(
          $articleId: String!
          $replyId: String!
          $status: ArticleReplyStatusEnum!
        ) {
          UpdateArticleReplyStatus(
            articleId: $articleId
            replyId: $replyId
            status: $status
          ) {
            replyId
            status
          }
        }
      `),
      data,
    ),
  )
