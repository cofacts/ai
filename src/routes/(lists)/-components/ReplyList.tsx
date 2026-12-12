import type { ReactNode } from 'react'
import type { ArticleCardProps } from '@/components/ArticleCard'
import type { FactCheckReplyProps } from '@/components/FactCheckReply'
import { ArticleCard } from '@/components/ArticleCard'
import { FactCheckReply } from '@/components/FactCheckReply'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type ReplyListReply = Pick<
  FactCheckReplyProps,
  'replyType' | 'author' | 'text' | 'createdAt' | 'citationCount'
> & {
  id: string
  positiveCount: number
  negativeCount: number
  /** The logged-in user's vote. */
  ownVote: 'UPVOTE' | 'DOWNVOTE' | null
  /** The user who added the reply to this message. */
  authorId: string
}

export type ReplyListItem = Pick<
  ArticleCardProps,
  'articleType' | 'text' | 'thumbnailUrl' | 'replyRequestCount' | 'createdAt'
> & {
  id: string
  replies: ReadonlyArray<ReplyListReply>
}

/**
 * The messages of /replies with their replies, and 查看更多 (Penpot `Latest replies` and `Latest
 * replies / Mobile`): each message is an ArticleCard with its FactCheckReply cards right under
 * it, 64px between messages on desktop and 32px on mobile.
 *
 * Each reply's votes come from `renderFeedback`, which the route fills with a ReplyFeedback
 * wired to rumors-api.
 */
export function ReplyList({
  items,
  totalCount,
  now,
  hasMore,
  loadingMore,
  onLoadMore,
  renderFeedback,
}: {
  items: ReadonlyArray<ReplyListItem>
  /** All the messages that match, not only the loaded ones. */
  totalCount: number
  /** The time the first page was loaded (see ArticleCard `now`). */
  now: string
  hasMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
  /** The votes under one reply of the message `articleId`. */
  renderFeedback: (articleId: string, reply: ReplyListReply) => ReactNode
}) {
  if (!items.length)
    return (
      // Not in Penpot. rumors-site shows an empty list; a sentence says why the page is empty.
      <p className="py-spacing-48 text-center text-type-body-m text-text-secondary">
        沒有符合條件的訊息。
      </p>
    )

  return (
    <section
      aria-label="訊息列表"
      className="flex flex-col pt-spacing-8 pb-spacing-48 md:pt-0"
    >
      {/* Screen readers hear the count; the design shows none. */}
      <p className="sr-only" aria-live="polite">
        共 {totalCount} 則訊息，已顯示 {items.length} 則
      </p>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li key={item.id} className="py-spacing-16 md:py-spacing-32">
            <ArticleCard {...item} now={now} href={`/article/${item.id}`} />
            {item.replies.map((reply, i) => (
              <FactCheckReply
                key={reply.id}
                {...reply}
                now={now}
                feedback={{
                  positiveCount: reply.positiveCount,
                  negativeCount: reply.negativeCount,
                  ownVote: reply.ownVote,
                }}
                feedbackSlot={renderFeedback(item.id, reply)}
                // One line between two replies, not two.
                className={cn(i > 0 && 'border-t-0')}
              />
            ))}
          </li>
        ))}
      </ul>
      {hasMore && (
        <Button
          variant="outline"
          size="lg"
          className="mt-spacing-48 self-center"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? '載入中…' : '查看更多'}
        </Button>
      )}
    </section>
  )
}
