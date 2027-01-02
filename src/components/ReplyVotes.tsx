// Used by /replies, /search, the user page, /article/:id and /reply/:id. An exception to "only route
// components call query hooks": each reply loads its own reasons and saves its own vote, the same
// way on every route.

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { ReplyFeedbackVote } from '@/components/ReplyFeedback'
import type { ArticleReplyVote } from '@/lib/articleReplyVote'
import type {
  ArticleReplyKey,
  listReplyFeedbacks,
} from '@/server/replyFeedback.functions'
import { ReplyFeedback } from '@/components/ReplyFeedback'
import { useAuth } from '@/lib/auth'
import { invalidateContributions } from '@/lib/contributionCache'
import { canReportAbuse, getSpamReportUrl } from '@/lib/spamReport'
import {
  replyFeedbacksQuery,
  voteOnReply,
} from '@/server/replyFeedback.functions'
import {
  useArticleReplyVote,
  writeArticleReplyVote,
} from '@/lib/articleReplyVote'

type ReplyReason = Awaited<ReturnType<typeof listReplyFeedbacks>>[number]

/**
 * Gives each reason a 檢舉 link, as rumors-site does: only for a logged-in viewer, and never on
 * the viewer's own reason or one whose author is unknown. ReplyFeedback shows it only on a reason with a comment.
 */
export function withReportLinks(
  feedbacks: ReadonlyArray<ReplyReason>,
  {
    viewerId,
    articleId,
    replyId,
    url,
  }: ArticleReplyKey & { viewerId: string | undefined; url: string },
): Array<ReplyReason & { reportHref?: string }> {
  return feedbacks.map((feedback) =>
    feedback.userId && canReportAbuse(viewerId, feedback.userId)
      ? {
          ...feedback,
          reportHref: getSpamReportUrl({
            userId: feedback.userId,
            itemType: 'articleReplyFeedback',
            itemId: `${articleId},${replyId}`,
            pageUrl: url,
          }),
        }
      : feedback,
  )
}

/**
 * The votes under one reply: ReplyFeedback, saving votes to rumors-api and loading the reasons
 * when 看理由 opens. Nobody logged in: a vote opens the login, which comes back to this page.
 * You can't vote on a reply you added yourself, as on rumors-site.
 */
export function ReplyVotes({
  articleId,
  reply,
  disabled = false,
}: {
  articleId: string
  /** `id` is the reply's; the votes are those the page loaded, shown until the cache has them. */
  reply: ArticleReplyVote & {
    id: string
    /** The user who added the reply to this message. */
    authorId: string | null | undefined
  }
  /** No voting, as on a deleted reply. 看理由 still works. */
  disabled?: boolean
}) {
  const { user, login } = useAuth()
  const queryClient = useQueryClient()
  const key = { articleId, replyId: reply.id }
  const vote = useMutation({
    mutationFn: (input: ReplyFeedbackVote) =>
      voteOnReply({ data: { ...key, ...input } }),
    onSuccess: (saved) => {
      writeArticleReplyVote(queryClient, key, saved)
      invalidateContributions(queryClient, user?.id)
      void queryClient.invalidateQueries({
        queryKey: replyFeedbacksQuery(key).queryKey,
      })
    },
  })
  // Every list showing this reply shares these, and a vote changes only them.
  const votes = useArticleReplyVote(key, reply)
  const [reasonsWanted, setReasonsWanted] = useState(false)
  const reasons = useQuery({
    ...replyFeedbacksQuery(key),
    enabled: reasonsWanted,
  })

  return (
    <ReplyFeedback
      className="w-full md:w-auto"
      positiveCount={votes.positiveCount}
      negativeCount={votes.negativeCount}
      // Data the page loaded before a logout may still hold the previous user's vote.
      ownVote={user ? votes.ownVote : null}
      voteDisabled={disabled || (!!user && user.id === reply.authorId)}
      onSubmitVote={async (input) => {
        await vote.mutateAsync(input)
      }}
      onLoginRequired={user ? undefined : () => login()}
      reasons={{
        status: !reasonsWanted
          ? 'idle'
          : // 重試 after a failure: still an error until the new answer comes.
            reasons.isPending || (reasons.isError && reasons.isFetching)
            ? 'loading'
            : reasons.isError
              ? 'error'
              : 'success',
        // Reasons load only in the browser, after 看理由 opens, so location is there.
        feedbacks: reasons.data
          ? withReportLinks(reasons.data, {
              ...key,
              viewerId: user?.id,
              url: location.href,
            })
          : [],
      }}
      onLoadReasons={() => {
        // Reopened (or 重試): loads again only if the reasons are stale or the last load failed.
        if (reasonsWanted) {
          if (reasons.isStale || reasons.isError) void reasons.refetch()
        } else setReasonsWanted(true)
      }}
    />
  )
}
