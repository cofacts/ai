// The votes on one reply to one message, kept apart from the queries that load them, so a vote
// changes one cache entry instead of every page of every list that shows the reply.

import { queryOptions, skipToken, useQuery } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'

/** Which reply, on which message. */
export type ArticleReplyKey = { articleId: string; replyId: string }

export type ArticleReplyVote = {
  positiveCount: number
  negativeCount: number
  /** The logged-in user's vote. */
  ownVote: 'UPVOTE' | 'DOWNVOTE' | null
}

/** The votes of an ArticleReply as rumors-api returns it. */
export const toArticleReplyVote = (articleReply: {
  positiveFeedbackCount: number
  negativeFeedbackCount: number
  ownVote?: string | null
}): ArticleReplyVote => ({
  positiveCount: articleReply.positiveFeedbackCount,
  negativeCount: articleReply.negativeFeedbackCount,
  ownVote:
    articleReply.ownVote === 'UPVOTE' || articleReply.ownVote === 'DOWNVOTE'
      ? articleReply.ownVote
      : null,
})

/**
 * One article reply's votes, shared by every page with feedback buttons. Not a GraphQL
 * operation, so its key is not one either: queries that load replies seed it in the browser,
 * and a vote writes it. Never fetched by itself.
 */
export const articleReplyVoteQuery = (key: ArticleReplyKey) =>
  queryOptions<ArticleReplyVote>({
    queryKey: ['ArticleReplyVote', key],
    queryFn: skipToken,
    staleTime: Infinity,
  })

/**
 * Called by a query that loaded replies, with the time its request started. A value written
 * after that (a vote saved while the request was out) is newer than the answer, so it is kept.
 */
export function seedArticleReplyVote(
  client: QueryClient,
  key: ArticleReplyKey,
  { positiveCount, negativeCount, ownVote }: ArticleReplyVote,
  startedAt: number,
) {
  const { queryKey } = articleReplyVoteQuery(key)
  if ((client.getQueryState(queryKey)?.dataUpdatedAt ?? 0) < startedAt)
    client.setQueryData(queryKey, { positiveCount, negativeCount, ownVote })
}

/**
 * Seeds the votes of every reply in a loaded page of a list, whose items are messages. Only in
 * the browser: the server's cache is serialized into the HTML, where a copy per reply would
 * carry each vote twice; until a list seeds them, the page reads the list's.
 */
export function seedListVotes(
  client: QueryClient,
  items: ReadonlyArray<{
    id: string
    replies: ReadonlyArray<ArticleReplyVote & { id: string }>
  }>,
  startedAt: number,
) {
  if (typeof window === 'undefined') return
  for (const item of items)
    for (const reply of item.replies)
      seedArticleReplyVote(
        client,
        { articleId: item.id, replyId: reply.id },
        reply,
        startedAt,
      )
}

/** Puts a saved vote, as rumors-api returned it, on every page that shows the reply. */
export function writeArticleReplyVote(
  client: QueryClient,
  key: ArticleReplyKey,
  vote: ArticleReplyVote,
) {
  client.setQueryData(articleReplyVoteQuery(key).queryKey, vote)
}

/**
 * The reply's votes from the cache, or `fallback` (the votes in the loaded list) before anything
 * seeded them, as after the server rendered the page. Not initialData: that would date the entry now, newer than a list refetch that
 * started earlier, and the refetch's answer would be dropped.
 */
export const useArticleReplyVote = (
  key: ArticleReplyKey,
  fallback: ArticleReplyVote,
) => useQuery(articleReplyVoteQuery(key)).data ?? fallback
