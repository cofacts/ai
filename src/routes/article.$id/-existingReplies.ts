import type { ArticleTypeEnum, ReplyTypeEnum } from '@/server/gql/graphql'

/** A reply that can be reused, with the message it was written for. */
export type ExistingReply = {
  id: string
  type: ReplyTypeEnum
  text: string
  article: {
    id: string
    text: string
    articleType: ArticleTypeEnum
    thumbnailUrl?: string | null
  }
}

/** Where the keyword is looked for: in the messages that have replies, or in the replies. */
export const REPLY_SOURCES = ['messages', 'replies'] as const
export type ReplySource = (typeof REPLY_SOURCES)[number]

type SourceNode = {
  articleReplies: ReadonlyArray<{
    reply: { id: string; type: ReplyTypeEnum; text: string | null } | null
    article:
      | (Omit<ExistingReply['article'], 'text'> & {
          text: string | null
          status: string
        })
      | null
  }>
}

/**
 * The replies of `nodes` (messages or replies, best first), each once, at its first place. A
 * reply's use on a BLOCKED message (often a scam ad) is skipped, so that message isn't shown.
 */
export function collectExistingReplies(
  nodes: ReadonlyArray<SourceNode>,
): Array<ExistingReply> {
  const found = new Map<string, ExistingReply>()
  for (const { articleReplies } of nodes) {
    for (const { reply, article } of articleReplies) {
      if (!reply || !article || article.status === 'BLOCKED') continue
      if (found.has(reply.id)) continue
      const { status: _status, text, ...shown } = article
      found.set(reply.id, {
        ...reply,
        text: reply.text ?? '',
        article: { ...shown, text: text ?? '' },
      })
    }
  }
  return [...found.values()]
}
