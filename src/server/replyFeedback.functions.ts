// Votes on a message's reply (有幫助 / 沒幫助, with an optional reason) and the reasons others
// left, through rumors-api's ArticleReply feedback. A vote is the logged-in user's: cofactsExec
// sends the session token, and rumors-api rejects a vote without one.

import { createServerFn } from '@tanstack/react-start'
import { queryOptions } from '@tanstack/react-query'

import { graphql } from './gql'
import type { ArticleReplyKey } from '@/lib/articleReplyVote'
import { cofactsExec } from '@/server/cofacts.server'

export type { ArticleReplyKey }

const VOTES = ['UPVOTE', 'DOWNVOTE', 'NEUTRAL'] as const
export type FeedbackVote = (typeof VOTES)[number]

const readKey = (input: unknown): ArticleReplyKey => {
  const { articleId, replyId } = (input ?? {}) as Record<string, unknown>
  if (typeof articleId !== 'string' || !articleId)
    throw new Error('articleId must be text')
  if (typeof replyId !== 'string' || !replyId)
    throw new Error('replyId must be text')
  return { articleId, replyId }
}

/**
 * Votes on a reply, or takes the vote back (NEUTRAL). Returns the reply's counts and the user's
 * vote as rumors-api has them after the vote, so the page can show them without loading the
 * list again.
 */
export const voteOnReply = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const key = readKey(input)
    const { vote, comment } = (input ?? {}) as Record<string, unknown>
    if (!VOTES.includes(vote as FeedbackVote))
      throw new Error('vote must be UPVOTE, DOWNVOTE or NEUTRAL')
    return {
      ...key,
      vote: vote as FeedbackVote,
      // Taking a vote back has no reason.
      comment: vote !== 'NEUTRAL' && typeof comment === 'string' ? comment : '',
    }
  })
  .handler(async ({ data }) => {
    const { CreateOrUpdateArticleReplyFeedback: articleReply } =
      await cofactsExec(
        graphql(`
          mutation VoteOnReply(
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
              positiveFeedbackCount
              negativeFeedbackCount
              ownVote
            }
          }
        `),
        data,
      )
    if (!articleReply) throw new Error('The vote was not saved')
    return {
      positiveCount: articleReply.positiveFeedbackCount,
      negativeCount: articleReply.negativeFeedbackCount,
      ownVote:
        articleReply.ownVote === 'UPVOTE' || articleReply.ownVote === 'DOWNVOTE'
          ? articleReply.ownVote
          : null,
    }
  })

/**
 * The votes others left on a reply, for 看理由: all of them (rumors-site asks for up to 1000),
 * visible ones only.
 */
export const listReplyFeedbacks = createServerFn({ method: 'GET' })
  .validator(readKey)
  .handler(async ({ data }) => {
    const { ListArticleReplyFeedbacks: list } = await cofactsExec(
      graphql(`
        query ListReplyFeedbacks($articleId: String!, $replyId: String!) {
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
                userId
                user {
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
    return (list?.edges ?? []).flatMap(({ node }) =>
      node.vote === 'UPVOTE' || node.vote === 'DOWNVOTE'
        ? [
            {
              id: node.id,
              vote: node.vote,
              comment: node.comment,
              createdAt: node.createdAt ?? '',
              userId: node.userId,
              user: node.user
                ? {
                    name: node.user.name ?? null,
                    avatarUrl: node.user.avatarUrl ?? null,
                    avatarType: node.user.avatarType ?? null,
                    avatarData: node.user.avatarData ?? null,
                  }
                : null,
            },
          ]
        : [],
    )
  })

/** The reasons others left on one reply, for 看理由. */
export const replyFeedbacksQuery = ({ articleId, replyId }: ArticleReplyKey) =>
  queryOptions({
    queryKey: ['ListReplyFeedbacks', { articleId, replyId }],
    queryFn: () => listReplyFeedbacks({ data: { articleId, replyId } }),
    // Reasons change rarely, and a vote on the page reloads them, so reopening 看理由 within a
    // few minutes shows what it showed before.
    staleTime: 5 * 60_000,
  })
