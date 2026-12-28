import { Link } from '@tanstack/react-router'
import { Trans, useLingui } from '@lingui/react/macro'

import { ArticleStats } from './ArticleStats'
import {
  ArticleMedia,
  mediaFallbackText,
  useArticleThumbnail,
} from './ArticleMedia'
import type { ArticleTypeEnum } from '@/server/gql/graphql'
import { useLocale } from '@/lib/i18n/useLocale'
import { formatDate, formatDateTime } from '@/lib/timeAgo'
import { cn } from '@/lib/utils'

export type DisputedMessageProps = {
  /** rumors-api `articleType`. Decides what shows next to the text. */
  articleType: ArticleTypeEnum
  /** The message text. Clamped to 6 lines on mobile and 4 on desktop. */
  text: string
  /**
   * IMAGE and VIDEO: the thumbnail, as in ArticleCard. Until rumors-api#326, don't pass one for
   * VIDEO (see ArticleCard's `thumbnailUrl`).
   */
  thumbnailUrl?: string | null
  /** How many replies the message has (rumors-api `replyCount`). 「回應」. */
  replyCount: number
  /** How many times the message was reported (rumors-api `replyRequestCount`). 「回報」. */
  replyRequestCount: number
  /**
   * When the message was first reported (rumors-api `createdAt`, ISO string). 「首次回報於 3 小時前」
   * within 48 hours, the date after that, and the full time on hover.
   */
  createdAt: string | Date
  /**
   * The current time, passed in instead of read from the clock, so the server render and the
   * browser agree. See FactCheckReply.
   */
  now: string | Date
  /** The message's page, `/article/:id`. The whole card links there. */
  href: string
  /**
   * Draws Penpot `State = read` whatever the browser's history says. For Storybook and tests
   * only: in the app, a card looks read when its link is `:visited`.
   */
  forceRead?: boolean
  className?: string
}

/**
 * [Penpot Content/DisputedMessage](https://design.penpot.app/?screen=workspace&team-id=1710bc7f-8249-8127-8007-d006475d6947&file-id=81f57451-85cc-819d-8008-71f291481dd2&page-id=86907e95-1cb8-8122-8008-4f4d51befa98&layout=layers&board-id=dcb2533c-c18c-80be-8008-68fe12c3bcb5) (desktop) and
 * [Content/DisputedMessage-Mobile](https://design.penpot.app/?screen=workspace&team-id=1710bc7f-8249-8127-8007-d006475d6947&file-id=81f57451-85cc-819d-8008-71f291481dd2&page-id=86907e95-1cb8-8122-8008-4f4d51befa98&layout=layers&board-id=4a16248d-0aca-8082-8008-72329db359be) as one responsive
 * component: one message in the /articles list, with when it was first reported, how many
 * replies and reports it has, its image and its text. rumors-site's
 * `ListPageDisplays/ArticleCard`.
 *
 * The whole card is the link to the message's page, as on rumors-site. The card has no
 * 閱讀全文: a long text is clamped and the page shows it whole, so nothing interactive sits
 * inside the link, and a keyboard reaches only the link. Its name is the card's whole text, as
 * on rumors-site: a shorter name would leave out text that shows inside the link (WCAG 2.5.3).
 *
 * Read (Penpot `State = read`) is the link's `:visited`, so the browser's history decides it:
 * no script, no storage, and the server render already shows it. `:visited` may only change
 * colors, and only opaque ones, so the read outline is a real border whose color changes,
 * white on an unread card, `border-subtle` on a read one. An inset ring can't be used there.
 *
 * It only shows what it's given: data comes in through props.
 */
export function DisputedMessage({
  articleType,
  text,
  thumbnailUrl,
  replyCount,
  replyRequestCount,
  createdAt,
  now,
  href,
  forceRead = false,
  className,
}: DisputedMessageProps) {
  const { t } = useLingui()
  const locale = useLocale()
  // An unparseable date drops the date instead of throwing while rendering.
  const created = new Date(createdAt)
  const hasCreatedAt = !Number.isNaN(created.getTime())
  const { shownThumbnail, onThumbnailError } = useArticleThumbnail(
    articleType,
    thumbnailUrl,
  )
  const fallbackMessage = mediaFallbackText(articleType, text, shownThumbnail)
  const fallback = fallbackMessage && t(fallbackMessage)

  return (
    // The <article> stays put and takes the hover; the link inside it is the card and rises. A
    // pointer in the strip the risen card leaves is still on the <article>, so the card doesn't
    // drop and rise again under it.
    <article className={cn('group/item w-full', className)}>
      {/*
        <Link> navigates inside the app and keeps the Query cache, like ArticleCard's 查核闢謠.
        Focus is the global ring, around the card.
      */}
      <Link
        to={href}
        data-read={forceRead || undefined}
        className={cn(
          // Hover, anywhere on the card: it rises 2px and the 首次回報於 line darkens. A move,
          // not a shadow, so it shows in dark too; skipped under reduced motion.
          // Padding equals the gap between blocks: 20 on mobile, 24 on desktop. The 1px border
          // adds to it on both states alike.
          'group flex flex-col gap-spacing-20 rounded-radius-10 border bg-surface-base p-spacing-20 transition-[translate,border-color] motion-safe:group-hover/item:-translate-y-spacing-2 md:gap-spacing-24 md:p-spacing-24',
          // Unread: the border is the fill's white and doesn't show. Read: the fill is the
          // list's grey (opaque, since `:visited` keeps the unread alpha), and the border shows
          // as the outline, darker on hover as on small cards.
          'border-surface-base',
          'visited:border-border-subtle visited:bg-surface-raised visited:group-hover/item:border-border-control',
          'data-read:border-border-subtle data-read:bg-surface-raised data-read:group-hover/item:border-border-control',
        )}
      >
        <p className="text-type-heading-xs text-text-tertiary transition-colors group-hover/item:text-text-primary md:text-type-heading-s">
          {/*
            The same English as ArticleCard's line, but Penpot words this card 首次回報於 and
            ArticleCard 最初回報於, so the context keeps them two messages.
          */}
          {hasCreatedAt ? (
            <Trans context="disputed message">
              First reported{' '}
              <time
                dateTime={created.toISOString()}
                title={formatDateTime(created, locale)}
              >
                {formatDate(created, new Date(now), locale)}
              </time>
            </Trans>
          ) : (
            t({ message: 'First reported', context: 'disputed message' })
          )}
        </p>

        <div className="flex flex-col gap-spacing-20 md:flex-row md:items-start md:gap-spacing-24">
          <ArticleStats
            replyCount={replyCount}
            replyRequestCount={replyRequestCount}
            // The counts' grey box is the list's grey. On a read card, whose fill is that grey
            // too, it turns white so it doesn't vanish.
            className="group-visited:bg-surface-base group-data-read:bg-surface-base"
          />
          <ArticleMedia
            articleType={articleType}
            text={text}
            thumbnailUrl={shownThumbnail}
            onThumbnailError={onThumbnailError}
          />
          {fallback && (
            <p className="min-w-0 flex-1 text-type-body-s text-text-tertiary md:text-type-body-m">
              {fallback}
            </p>
          )}
          {text && (
            // Penpot's text box is 4 lines on desktop; 6 on mobile matches the mobile board and
            // ArticleCard. A list card doesn't expand: the whole text is on the message's page,
            // which the card opens. Line breaks read as spaces, so every clamped line holds text.
            <p className="line-clamp-6 min-w-0 flex-1 text-type-body-s wrap-anywhere text-text-primary md:line-clamp-4 md:text-type-body-m">
              {text}
            </p>
          )}
        </div>
      </Link>
    </article>
  )
}
