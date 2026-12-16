import { Plural, useLingui } from '@lingui/react/macro'

import type { ArticleCardProps } from '@/components/ArticleCard'
import type { ReplyRequestItemProps } from '@/components/ReplyRequestItem'
import { ArticleCard } from '@/components/ArticleCard'
import { ReplyRequestItem } from '@/components/ReplyRequestItem'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type CommentListItem = {
  id: string
  /** What the user wrote when reporting the message; empty when they wrote nothing. */
  reason: string
  /** When it was last written. */
  date: string | null
  positiveCount: number
  negativeCount: number
  article: Pick<
    ArticleCardProps,
    | 'articleType'
    | 'text'
    | 'thumbnailUrl'
    | 'replyRequestCount'
    | 'replyCount'
    | 'createdAt'
  > & { id: string }
}

/**
 * A user page's 回報補充 tab: each message the user reported, as an ArticleCard, with what they wrote
 * under it in the same card (ReplyRequestItem), and 查看更多. Not in Penpot: the list is spaced like
 * /replies, the card is rumors-site's. A report without a reason shows the message alone, as on rumors-site.
 *
 * Votes are not taken here: the counts show, and the buttons are disabled.
 */
export function CommentList({
  items,
  filtered,
  user,
  totalCount,
  now,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  items: ReadonlyArray<CommentListItem>
  /** 時間 is set: with no items, the text says the range is empty, not the whole tab. */
  filtered: boolean
  /** The page's user, who wrote every comment. */
  user: NonNullable<ReplyRequestItemProps['user']>
  /** All the comments that match, not only the loaded ones. */
  totalCount: number
  /** The time the first page was loaded (see ArticleCard `now`). */
  now: string
  hasMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
}) {
  const { t } = useLingui()
  const shown = items.length
  const empty = !shown

  return (
    <section
      aria-label={t`Comment list`}
      className={
        empty
          ? 'py-spacing-48'
          : 'flex flex-col pt-spacing-8 pb-spacing-48 md:pt-0'
      }
    >
      {/* One live region whether or not anything matches, as in ReplyList. */}
      <p
        aria-live="polite"
        className={
          empty ? 'text-center text-type-body-m text-text-secondary' : 'sr-only'
        }
      >
        {empty ? (
          filtered ? (
            t`No comments in this time range.`
          ) : (
            t`No comments yet.`
          )
        ) : (
          <Plural
            value={totalCount}
            one={`# comment, ${shown} shown`}
            other={`# comments, ${shown} shown`}
          />
        )}
      </p>
      {!empty && (
        <>
          <ul className="flex flex-col">
            {items.map(({ article, ...comment }) => (
              <li key={comment.id} className="py-spacing-16 md:py-spacing-32">
                <ArticleCard
                  {...article}
                  now={now}
                  href={`/article/${article.id}`}
                  // Nothing under it, so the card ends here.
                  className={cn(!comment.reason && 'rounded-b-radius-10')}
                />
                {comment.reason && (
                  // One card with the message, a dashed line between them, as on rumors-site.
                  <div className="rounded-b-radius-10 bg-surface-base px-spacing-20 pb-spacing-20 md:px-spacing-32 md:pb-spacing-32">
                    <div className="border-t border-dashed border-border-control pt-spacing-20 md:pt-spacing-24">
                      <ReplyRequestItem
                        user={user}
                        reason={comment.reason}
                        date={comment.date}
                        positiveCount={comment.positiveCount}
                        negativeCount={comment.negativeCount}
                        voteDisabled
                      />
                    </div>
                  </div>
                )}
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
