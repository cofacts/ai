import { useId } from 'react'
import { Link } from '@tanstack/react-router'
import { Plural, Trans, useLingui } from '@lingui/react/macro'

import { ExpandableText } from './ExpandableText'
import { FactCheckReplyTitle, REFERENCE_TITLE } from './FactCheckReplyTitle'
import { HyperlinkPreview } from './HyperlinkPreview'
import { ReactionGroup } from './ReactionGroup'
import { ReplyFeedback } from './ReplyFeedback'
import { UserAvatar } from './UserAvatar'
import type { ReactNode } from 'react'
import type { ReplyType } from './FactCheckReplyTitle'
import type { Hyperlink } from './HyperlinkPreview'
import type { ReactionGroupProps, ReplyVote } from './ReactionGroup'
import type { ReplyFeedbackProps } from './ReplyFeedback'
import type { CofactsUser } from '@/lib/auth'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Button } from '@/components/ui/button'
import { splitLinks } from '@/lib/linkify'
import { useLocale } from '@/lib/i18n/useLocale'
import { formatDate, formatDateTime } from '@/lib/timeAgo'
import { cn } from '@/lib/utils'

export type FactCheckReplyProps = {
  /**
   * Penpot Type, chosen by the page, not by the data. List pages (/replies, the report flow)
   * use `default`; the article and reply pages use `with-link`, which adds the brand-yellow
   * border, the references section, and 分享 / 檢舉 on desktop, and drops the avatar's level.
   * The references are titled by `replyType` (資料佐證, or 不同意見出處 for OPINIONATED), show
   * only when there is a `reference` or `hyperlinks`, and never for NOT_ARTICLE (rumors-site).
   */
  variant?: 'default' | 'with-link'
  replyType: ReplyType
  /** The reply's author. `level` shows as「Lv N」under the avatar in the default variant. */
  author: Pick<
    CofactsUser,
    'name' | 'avatarUrl' | 'avatarType' | 'avatarData'
  > & {
    level?: number | null
  }
  /** The reply text. Collapsed to a few lines behind 閱讀全文 when it's long. */
  text: string
  /**
   * When the reply was written (rumors-api `createdAt`, ISO string). 「回應於 3 小時前」 within
   * 48 hours, the date after that (「回應於 11月4日」), and the full time on hover.
   */
  createdAt: string | Date
  /**
   * The current time, passed in instead of read from the clock. `formatDate` uses it to decide
   * between 「3 小時前」 and a date, and whether the date needs a year. The route loader takes it
   * once and passes it down, so the server render and the browser agree; `new Date()` here would
   * differ between them.
   */
  now: string | Date
  /**
   * The reply's own page, `/reply/:id`. When given, 「回應於 …」 links to it, as rumors-site's
   * ReplyInfo does. Leave it out on that page itself.
   */
  replyHref?: string
  /** How many messages use this reply. 「被引用 N 次」. */
  citationCount: number
  /**
   * The count may be short: rumors-api returned its maximum of links (see `countCitations`).
   * Shows 「被引用 N 次以上」.
   */
  citationCountCapped?: boolean
  /** with-link: the reference text. URLs in it become links. */
  reference?: string | null
  /** with-link: previews of the links in `reference`. */
  hyperlinks?: ReadonlyArray<Hyperlink> | null
  /** Counts and the current user's vote for the ReactionGroup. */
  feedback: Pick<
    ReactionGroupProps,
    'positiveCount' | 'negativeCount' | 'ownVote' | 'voteDisabled'
  >
  /** See ReactionGroup: pressing your own vote again sends NEUTRAL. */
  onVote?: (vote: ReplyVote) => void
  /**
   * Shown in place of the ReactionGroup, for a page that takes votes with reasons: a
   * ReplyFeedback. `feedback`, `onVote`, `onShowReasons` and the `onSubmitVote` props are then
   * unused.
   */
  feedbackSlot?: ReactNode
  /** 看理由. */
  onShowReasons?: () => void
  /**
   * Takes votes the way rumors-site does (ReplyFeedback): a vote asks for a reason before it is
   * sent, and 看理由 lists everyone's. When given, `onVote` and `onShowReasons` are not used.
   */
  onSubmitVote?: ReplyFeedbackProps['onSubmitVote']
  /** With `onSubmitVote`: what 看理由 lists. See ReplyFeedback. */
  reasons?: ReplyFeedbackProps['reasons']
  /** With `onSubmitVote`: called each time 看理由 opens. */
  onLoadReasons?: () => void
  /** With `onSubmitVote`: a logged-out visitor's vote calls this instead. See ReplyFeedback. */
  onLoginRequired?: () => void
  /** with-link: 分享. Without it, there is no 分享 button. */
  onShare?: () => void
  /**
   * with-link: the flag button, 檢舉. Without it, there is no flag button, e.g. for a logged-out
   * visitor or on one's own reply, which one can't report.
   */
  onReport?: () => void
  /**
   * with-link: on one's own reply, a trash button in the flag button's place (one can't report
   * one's own reply). `label` is its accessible name and tooltip, e.g. 刪除這則回應.
   */
  deleteAction?: { label: string; onClick: () => void; disabled?: boolean }
  className?: string
}

/**
 * [Penpot Content/FactCheckReply](https://design.penpot.app/?screen=workspace&team-id=1710bc7f-8249-8127-8007-d006475d6947&file-id=81f57451-85cc-819d-8008-71f291481dd2&page-id=86907e95-1cb8-8122-8008-4f4d51befa98&layout=layers&board-id=f402ced6-616c-80b4-8008-6d27620b7d42) (desktop) and
 * [Content/ReplyCard-Mobile](https://design.penpot.app/?screen=workspace&team-id=1710bc7f-8249-8127-8007-d006475d6947&file-id=81f57451-85cc-819d-8008-71f291481dd2&page-id=86907e95-1cb8-8122-8008-4f4d51befa98&layout=layers&board-id=4a16248d-0aca-8082-8008-724112c375ea) as one responsive
 * component: one reply with its result, text, author, and feedback. Mobile drops the avatar and
 * stacks the date line over a full-width ReactionGroup.
 *
 * It only shows what it's given: data comes in through props, and actions go out through the
 * callbacks.
 */
export function FactCheckReply({
  variant = 'default',
  replyType,
  author,
  text,
  createdAt,
  now,
  replyHref,
  citationCount,
  citationCountCapped = false,
  reference,
  hyperlinks,
  feedback,
  onVote,
  onShowReasons,
  feedbackSlot,
  onSubmitVote,
  reasons,
  onLoadReasons,
  onLoginRequired,
  onShare,
  onReport,
  deleteAction,
  className,
}: FactCheckReplyProps) {
  const { t } = useLingui()
  const locale = useLocale()
  const withLink = variant === 'with-link'
  const titleId = useId()
  const referenceTitle = REFERENCE_TITLE[replyType]
  const hasReferences = Boolean(
    referenceTitle && (reference || hyperlinks?.length),
  )
  // An unparseable date drops the date line instead of throwing while rendering.
  const created = new Date(createdAt)
  const hasCreatedAt = !Number.isNaN(created.getTime())
  const replied = hasCreatedAt && (
    <Trans>
      Replied{' '}
      <time
        dateTime={created.toISOString()}
        title={formatDateTime(created, locale)}
      >
        {formatDate(created, new Date(now), locale)}
      </time>
    </Trans>
  )

  const footer = (
    <div className="flex flex-col gap-spacing-16 md:flex-row md:items-center md:justify-between">
      <p className="text-type-body-s text-text-secondary md:text-type-body-m">
        {hasCreatedAt && (
          <>
            {replyHref ? (
              <Link to={replyHref} className="underline">
                {replied}
              </Link>
            ) : (
              replied
            )}
            ｜
          </>
        )}
        {citationCountCapped ? (
          <Plural
            value={citationCount}
            one="Used # time or more"
            other="Used # times or more"
          />
        ) : (
          <Plural
            value={citationCount}
            one="Used # time"
            other="Used # times"
          />
        )}
      </p>
      <div className="flex w-full gap-spacing-8 md:w-auto">
        {feedbackSlot ??
          (onSubmitVote ? (
            <ReplyFeedback
              {...feedback}
              onSubmitVote={onSubmitVote}
              reasons={reasons}
              onLoadReasons={onLoadReasons}
              onLoginRequired={onLoginRequired}
              className="w-full md:w-auto"
            />
          ) : (
            <ReactionGroup
              {...feedback}
              onVote={onVote}
              onShowReasons={onShowReasons}
            />
          ))}
        {/* Not in Penpot: ReplyCard-Mobile has no 分享 or 檢舉; they show on mobile too, and the buttons are 8px apart (Penpot desktop: 20px). */}
        {withLink && onShare && (
          <>
            {/* Mobile: the share icon only, like the flag and trash buttons. */}
            <Button
              variant="outline"
              iconStart="share"
              aria-label={t`Share`}
              className="shrink-0 md:hidden"
              onClick={onShare}
            />
            <Button
              variant="outline"
              className="hidden shrink-0 md:inline-flex"
              onClick={onShare}
            >
              {t`Share`}
            </Button>
          </>
        )}
        {withLink && onReport && (
          /*
                Base/Button Icon = Only with Penpot's solid flag (flag_2, filled). Button's
                iconStart has no filled option, so the icon is a child and the classes are
                the ones Button uses for an icon-only md button.
              */
          <Button
            variant="outline"
            aria-label={t`Report this reply`}
            className="size-[36px] shrink-0 p-spacing-8"
            onClick={onReport}
          >
            <MaterialIcon name="flag_2" filled />
          </Button>
        )}
        {withLink && deleteAction && (
          <Button
            variant="outline"
            aria-label={deleteAction.label}
            title={deleteAction.label}
            className="size-[36px] shrink-0 p-spacing-8"
            disabled={deleteAction.disabled}
            onClick={deleteAction.onClick}
          >
            <MaterialIcon name="delete" />
          </Button>
        )}
      </div>
    </div>
  )

  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        'flex w-full flex-col gap-spacing-16 bg-surface-base p-spacing-20 md:px-spacing-32 md:py-spacing-24',
        withLink
          ? // Penpot's mobile with-link has gray 1px lines above and below the yellow frame.
            'border border-border-accent shadow-[0_-1px_0_var(--color-border-control),0_1px_0_var(--color-border-control)] md:shadow-none'
          : 'border-y border-border-control',
        className,
      )}
    >
      <div className="flex md:gap-spacing-48">
        <div className="hidden shrink-0 md:block">
          <UserAvatar
            user={author}
            size={withLink ? 60 : 68}
            level={withLink ? undefined : (author.level ?? undefined)}
          />
        </div>

        <div
          className={cn(
            'flex min-w-0 flex-1 flex-col gap-spacing-16',
            withLink && 'md:gap-spacing-12',
          )}
        >
          <div className="flex flex-col gap-spacing-16">
            <div id={titleId}>
              <FactCheckReplyTitle
                type={replyType}
                author={author.name ?? ''}
              />
            </div>
            {/* Penpot: desktop with-link has 16px above 閱讀全文; the other three variants have none. */}
            {/* Clamped like Penpot's text box: 8 lines on mobile, 3 on desktop. */}
            <ExpandableText
              clampClassName="line-clamp-8 md:line-clamp-3"
              className={withLink ? 'md:gap-spacing-16' : undefined}
            >
              {text}
            </ExpandableText>
          </div>

          {withLink && referenceTitle && hasReferences && (
            <>
              <hr className="border-t border-dashed border-border-control" />
              <p className="text-type-heading-xs text-text-primary">
                {t(referenceTitle)}
              </p>
              {reference && (
                <p className="text-type-body-m whitespace-pre-line wrap-anywhere text-text-primary">
                  {linkify(reference)}
                </p>
              )}
              {hyperlinks?.map((hyperlink, i) => (
                <HyperlinkPreview
                  key={`${i}:${hyperlink.url}`}
                  hyperlink={hyperlink}
                />
              ))}
            </>
          )}

          {!withLink && footer}
        </div>
      </div>
      {withLink && (
        // Not in Penpot: a dashed line from the avatar's edge, then the date line and the
        // buttons, aligned with the avatar instead of the text.
        <>
          <hr className="border-t border-dashed border-border-control" />
          {footer}
        </>
      )}
    </article>
  )
}

/** Plain text with each http(s) URL turned into a link that opens in a new tab. */
function linkify(text: string): Array<ReactNode> {
  return splitLinks(text).map((part, i) =>
    part.type === 'link' ? (
      <a
        key={i}
        href={part.value}
        target="_blank"
        rel="noopener noreferrer"
        className="text-text-link"
      >
        {part.value}
      </a>
    ) : (
      part.value
    ),
  )
}
