import type { DisputedMessageProps } from '@/components/DisputedMessage'
import { DisputedMessage } from '@/components/DisputedMessage'
import { Button } from '@/components/ui/button'

export type ArticleListItem = Pick<
  DisputedMessageProps,
  | 'articleType'
  | 'text'
  | 'thumbnailUrl'
  | 'replyCount'
  | 'replyRequestCount'
  | 'createdAt'
> & { id: string }

/**
 * The messages of a list page, one Content/DisputedMessage each, and 查看更多 (Penpot
 * `Doubious Message-1440`: the cards 12px apart, the button centered 48px below them).
 */
export function ArticleList({
  items,
  totalCount,
  now,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  items: ReadonlyArray<ArticleListItem>
  /** All the messages that match, not only the loaded ones. */
  totalCount: number
  /** The time the first page was loaded, for 首次回報於 (see DisputedMessage `now`). */
  now: string
  hasMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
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
      className="flex flex-col pt-spacing-24 pb-spacing-48 md:pt-spacing-32"
    >
      {/* Screen readers hear the count; the design shows none. */}
      <p className="sr-only" aria-live="polite">
        共 {totalCount} 則訊息，已顯示 {items.length} 則
      </p>
      <ul className="flex flex-col gap-spacing-12">
        {items.map((item) => (
          <li key={item.id}>
            <DisputedMessage {...item} now={now} href={`/article/${item.id}`} />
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
