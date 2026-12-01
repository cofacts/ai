import { useId } from 'react'
import { Link } from '@tanstack/react-router'

import { ArticleStats } from './ArticleStats'
import {
  ArticleMedia,
  mediaFallbackText,
  useArticleThumbnail,
} from './ArticleMedia'
import type { ArticleTypeEnum } from '@/server/gql/graphql'
import { formatDate, formatDateTime } from '@/lib/timeAgo'
import { cn } from '@/lib/utils'

export type DisputedMessageProps = {
  /** rumors-api `articleType`. Decides what shows next to the text. */
  articleType: ArticleTypeEnum
  /** The message text. Collapsed to a few lines behind 閱讀全文 when it's long. */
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
   * Penpot `State = read`: the user has opened this message. The card loses its white fill and
   * keeps a `border-subtle` outline, so it reads as quieter than the unread cards on the grey
   * list. The counts' box turns white, since its grey is the list's grey. Where "read" comes from (this browser or the account) is up to the list page.
   */
  read?: boolean
  className?: string
}

/**
 * [Penpot Content/DisputedMessage](https://design.penpot.app/?screen=workspace&team-id=1710bc7f-8249-8127-8007-d006475d6947&file-id=81f57451-85cc-819d-8008-71f291481dd2&page-id=86907e95-1cb8-8122-8008-4f4d51befa98&layout=layers&board-id=dcb2533c-c18c-80be-8008-68fe12c3bcb5) (desktop) and
 * [Content/DisputedMessage-Mobile](https://design.penpot.app/?screen=workspace&team-id=1710bc7f-8249-8127-8007-d006475d6947&file-id=81f57451-85cc-819d-8008-71f291481dd2&page-id=86907e95-1cb8-8122-8008-4f4d51befa98&layout=layers&board-id=4a16248d-0aca-8082-8008-72329db359be) as one responsive
 * component: one message in the /articles list, with when it was first reported, how many
 * replies and reports it has, its image and its text. rumors-site's
 * `ListPageDisplays/ArticleCard`.
 *
 * The whole card opens the message's page, as on rumors-site. rumors-site wraps the card in the
 * `<a>`, which puts 閱讀全文 (a button) inside a link. Here the link is the 首次回報於 line, and
 * its `::before` covers the card, so a click anywhere opens the page. The card has no 閱讀全文:
 * a long text is clamped and the page shows it whole. A keyboard reaches only the link.
 *
 * The cover is `z-1` inside an `isolate` card, so it sits above every child, including ones
 * that are `relative` for their own reasons (the thumbnail, the 回報 divider). Only the date
 * is lifted above it, at `z-2`. The `isolate` keeps these z-indexes inside the
 * card.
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
  read = false,
  className,
}: DisputedMessageProps) {
  // An unparseable date drops the date instead of throwing while rendering.
  const created = new Date(createdAt)
  const hasCreatedAt = !Number.isNaN(created.getTime())
  const textId = useId()
  const { shownThumbnail, onThumbnailError } = useArticleThumbnail(
    articleType,
    thumbnailUrl,
  )
  const fallback = mediaFallbackText(articleType, text, shownThumbnail)
  const describedBy = text || fallback ? textId : undefined

  return (
    <article
      className={cn(
        // Hover, anywhere on the card: it rises 2px and the 首次回報於 line darkens (`group`). A
        // move, not a shadow, so it shows in dark too; skipped under reduced motion.
        // The `after` is an invisible 2px strip under the card, as tall as the rise. It moves with
        // the card, so after the rise it covers the strip the card left. Without it, a pointer in
        // that strip lifts the card, ends up outside it, and the card drops again, over and over.
        // Padding equals the gap between blocks: 20 on mobile, 24 on desktop.
        "group relative isolate flex w-full flex-col gap-spacing-20 rounded-radius-10 p-spacing-20 transition-[transform,box-shadow] after:absolute after:inset-x-0 after:top-full after:h-spacing-2 after:content-[''] motion-safe:hover:-translate-y-spacing-2 md:gap-spacing-24 md:p-spacing-24",
        // A read card has no fill, only an outline, which darkens on hover as on small cards. The
        // outline is an inset ring, not a border, so it takes no space and the padding stays
        // the same as on an unread card.
        read
          ? 'bg-transparent inset-ring inset-ring-border-subtle hover:inset-ring-border-control'
          : 'bg-surface-base',
        className,
      )}
    >
      <p className="text-type-heading-xs text-text-tertiary transition-colors group-hover:text-text-primary md:text-type-heading-s">
        {/*
          The card's link. <Link> navigates inside the app and keeps the Query cache, like
          ArticleCard's 查核闢謠. Its ::before stretches over the card (the <article> is
          `relative`), so the whole card is clickable. Every card in a list starts with
          首次回報於, so the message text (or the line standing in for it) describes which one
          the link opens.
        */}
        <Link
          to={href}
          aria-describedby={describedBy}
          // Focus: the designer asked for the ring around the whole card, since the whole card
          // is the link. The link's own ring is turned off and the same global ring (values from
          // global.css) is drawn on its cover instead, which already spans the card. The link's
          // name stays the short 首次回報於 line.
          className="before:absolute before:inset-0 before:z-1 before:rounded-radius-10 before:content-[''] focus-visible:shadow-none focus-visible:outline-none focus-visible:before:shadow-[0_0_0_2px_var(--color-surface-base),0_0_0_8px_var(--color-border-focus-outer)] focus-visible:before:outline-2 focus-visible:before:outline-offset-2 focus-visible:before:outline-border-focus focus-visible:before:outline-solid"
        >
          首次回報於
          {hasCreatedAt && (
            <>
              {' '}
              {/*
                The date sits above the link's cover (z-2 over z-1), so hovering it shows its
                title. Under the cover, the pointer would land on the <a>, which has no title.
                It is still inside the link, so a click on it opens the page.
              */}
              <time
                dateTime={created.toISOString()}
                title={formatDateTime(created)}
                className="relative z-2"
              >
                {formatDate(created, new Date(now))}
              </time>
            </>
          )}
        </Link>
      </p>

      <div className="flex flex-col gap-spacing-20 md:flex-row md:items-start md:gap-spacing-24">
        <ArticleStats
          replyCount={replyCount}
          replyRequestCount={replyRequestCount}
          // The counts' grey box is the list's grey. On a read card, which has no fill, it
          // turns white so it doesn't vanish into the page.
          className={read ? 'bg-surface-base' : undefined}
        />
        <ArticleMedia
          articleType={articleType}
          text={text}
          thumbnailUrl={shownThumbnail}
          onThumbnailError={onThumbnailError}
        />
        {fallback && (
          <p
            id={textId}
            className="min-w-0 flex-1 text-type-body-s text-text-tertiary md:text-type-body-m"
          >
            {fallback}
          </p>
        )}
        {text && (
          // Penpot's text box is 4 lines on desktop; 6 on mobile matches the mobile board and
          // ArticleCard. A list card doesn't expand: the whole text is on the message's page,
          // which the card opens. Line breaks read as spaces, so every clamped line holds text.
          <p
            id={textId}
            className="line-clamp-6 min-w-0 flex-1 text-type-body-s wrap-anywhere text-text-primary md:line-clamp-4 md:text-type-body-m"
          >
            {text}
          </p>
        )}
      </div>
    </article>
  )
}
