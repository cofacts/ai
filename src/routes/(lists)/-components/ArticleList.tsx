import { Plural, useLingui } from '@lingui/react/macro'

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
  const { t } = useLingui()
  const shown = items.length

  if (!items.length)
    return (
      // Not in Penpot. rumors-site shows an empty list; a sentence says why the page is empty.
      <p className="py-spacing-48 text-center text-type-body-m text-text-secondary">
        {t`No messages match these filters.`}
      </p>
    )

  return (
    <section
      aria-label={t`Message list`}
      className="flex flex-col pt-spacing-24 pb-spacing-48 md:pt-spacing-32"
    >
      {/* Screen readers hear the count; the design shows none. */}
      <p className="sr-only" aria-live="polite">
        <Plural
          value={totalCount}
          one={`# message, ${shown} shown`}
          other={`# messages, ${shown} shown`}
        />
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
          {loadingMore
            ? t`Loading…`
            : // Penpot says 查看更多 here; master's other Load More says 載入更多.
              t({ message: 'Load More', context: 'message list' })}
        </Button>
      )}
    </section>
  )
}
