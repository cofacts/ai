// Server functions for the 網友補充 of /article/:id (rumors-site's
// CreateReplyRequestForm and ReplyRequestReason): writing one's own 補充 and
// voting on someone else's. Both need a logged-in user; rumors-api rejects them
// otherwise. The 補充 themselves come with GetArticle (index.tsx).

import { createServerFn } from '@tanstack/react-start'

import { MIN_REPLY_REQUEST_REASON_LENGTH } from './-lib'
import { cofactsExec } from '@/server/cofacts.server'
import { graphql } from '@/server/gql'

function requireText(value: unknown, name: string): string {
  if (typeof value !== 'string' || !value)
    throw new Error(`${name} must be text`)
  return value
}

/**
 * Creates the user's 補充, or replaces its text: rumors-api keeps one per user
 * and article. The first one also counts the user as reporting the message.
 */
export const saveReplyRequest = createServerFn({ method: 'POST' })
  .validator((input: { articleId: string; reason: string }) => {
    // Checked at runtime: the RPC body comes from the browser, whatever the type says.
    const { articleId, reason } =
      (input as Record<string, unknown> | null | undefined) ?? {}
    const trimmed = requireText(reason, 'reason').trim()
    // rumors-site asks for this much before 送出 works. rumors-api would take
    // less, but ignores an empty reason, so an update could silently do nothing.
    if (Array.from(trimmed).length < MIN_REPLY_REQUEST_REASON_LENGTH) {
      throw new Error(
        `reason must be at least ${MIN_REPLY_REQUEST_REASON_LENGTH} characters`,
      )
    }
    return { articleId: requireText(articleId, 'articleId'), reason: trimmed }
  })
  .handler(({ data }) =>
    cofactsExec(
      graphql(`
        mutation SaveReplyRequest($articleId: String!, $reason: String!) {
          CreateOrUpdateReplyRequest(articleId: $articleId, reason: $reason) {
            id
          }
        }
      `),
      data,
    ),
  )

/** rumors-api `FeedbackVote`. NEUTRAL takes a vote back. */
export type ReplyRequestVote = 'UPVOTE' | 'DOWNVOTE' | 'NEUTRAL'

const VOTES: ReadonlyArray<ReplyRequestVote> = ['UPVOTE', 'DOWNVOTE', 'NEUTRAL']

/** 有幫助 / 沒幫助 on someone else's 補充. rumors-site disables it on your own. */
export const voteReplyRequest = createServerFn({ method: 'POST' })
  .validator((input: { replyRequestId: string; vote: ReplyRequestVote }) => {
    const { replyRequestId, vote } =
      (input as Record<string, unknown> | null | undefined) ?? {}
    if (!VOTES.includes(vote as ReplyRequestVote)) {
      throw new Error('vote must be UPVOTE, DOWNVOTE or NEUTRAL')
    }
    return {
      replyRequestId: requireText(replyRequestId, 'replyRequestId'),
      vote: vote as ReplyRequestVote,
    }
  })
  .handler(({ data }) =>
    cofactsExec(
      graphql(`
        mutation VoteReplyRequest(
          $replyRequestId: String!
          $vote: FeedbackVote!
        ) {
          CreateOrUpdateReplyRequestFeedback(
            replyRequestId: $replyRequestId
            vote: $vote
          ) {
            id
            positiveFeedbackCount
            negativeFeedbackCount
            ownVote
          }
        }
      `),
      data,
    ),
  )
