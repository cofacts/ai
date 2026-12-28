import { Plural, useLingui } from '@lingui/react/macro'
import type { ReactNode } from 'react'

import type { ArticleCardProps } from '@/components/ArticleCard'
import type { FactCheckReplyProps } from '@/components/FactCheckReply'
import { ArticleCard } from '@/components/ArticleCard'
import { FactCheckReply } from '@/components/FactCheckReply'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type ReplyListReply = Pick<
  FactCheckReplyProps,
  | 'replyType'
  | 'author'
  | 'text'
  | 'createdAt'
  | 'citationCount'
  | 'citationCountCapped'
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
  /**
   * Unique in the list; the message's `id` when left out. /search lists one reply each, and two
   * of the replies found can answer the same message.
   */
  listKey?: string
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
  unit = 'message',
  items,
  totalCount,
  now,
  hasMore,
  loadingMore,
  onLoadMore,
  emptyText,
  renderFeedback,
}: {
  /**
   * What the list counts: messages (/replies), or replies, one per item (/search). Screen readers
   * hear the count in it, and the empty list says it.
   */
  unit?: 'message' | 'reply'
  items: ReadonlyArray<ReplyListItem>
  /** All the messages (or replies) that match, not only the loaded ones. */
  totalCount: number
  /** The time the first page was loaded (see ArticleCard `now`). */
  now: string
  hasMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
  /** Shown when there are no items, in place of 沒有符合條件的訊息. */
  emptyText?: string
  /** The votes under one reply of the message `articleId`. */
  renderFeedback: (articleId: string, reply: ReplyListReply) => ReactNode
}) {
  const { t } = useLingui()
  const shown = items.length
  // /search can drop every reply of a page (see searchReplies); with more to load, the list is
  // not empty yet and keeps 查看更多.
  const empty = !shown && !hasMore

  return (
    <section
      aria-label={unit === 'reply' ? t`Reply list` : t`Message list`}
      className={
        empty
          ? 'py-spacing-48'
          : 'flex flex-col pt-spacing-8 pb-spacing-48 md:pt-0'
      }
    >
      {/* One live region whether or not anything matches: removing it when the list empties
          would leave a screen reader silent. With results it holds the count, which the design
          doesn't show. With none it shows why the page is empty (not in Penpot; rumors-site
          shows an empty list). */}
      <p
        aria-live="polite"
        className={
          empty ? 'text-center text-type-body-m text-text-secondary' : 'sr-only'
        }
      >
        {empty ? (
          (emptyText ??
          (unit === 'reply'
            ? t`No replies match these filters.`
            : t`No messages match these filters.`))
        ) : unit === 'reply' ? (
          <Plural
            value={totalCount}
            one={`# reply, ${shown} shown`}
            other={`# replies, ${shown} shown`}
          />
        ) : (
          <Plural
            value={totalCount}
            one={`# message, ${shown} shown`}
            other={`# messages, ${shown} shown`}
          />
        )}
      </p>
      {!empty && (
        <>
          {shown > 0 && (
            <ul className="flex flex-col">
              {items.map((item) => (
                <li
                  key={item.listKey ?? item.id}
                  className="py-spacing-16 md:py-spacing-32"
                >
                  <ArticleCard
                    {...item}
                    now={now}
                    href={`/article/${item.id}`}
                  />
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
          )}
          {hasMore && (
            <Button
              variant="outline"
              size="lg"
              className="mt-spacing-48 self-center"
              disabled={loadingMore}
              onClick={onLoadMore}
            >
              {loadingMore
                ? t`Loading…`
                : t({ message: 'Load More', context: 'message list' })}
            </Button>
          )}
        </>
      )}
    </section>
  )
}
