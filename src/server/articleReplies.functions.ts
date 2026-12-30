// Deleting or restoring one's own reply on a message, used by /article/:id and /reply/:id
// (rumors-site's ReplyActions). It needs a logged-in user; rumors-api rejects it otherwise. The
// votes on a reply are in replyFeedback.functions.ts.

import { createServerFn } from '@tanstack/react-start'

import { cofactsExec } from '@/server/cofacts.server'
import { graphql } from '@/server/gql'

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
