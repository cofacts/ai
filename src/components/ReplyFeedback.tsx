import { useEffect, useId, useRef, useState } from 'react'
import { msg } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'

import type { ReactionGroupProps, ReplyVote } from '@/components/ReactionGroup'
import type { CofactsUser } from '@/lib/auth'
import type { ReactNode } from 'react'
import { ReactionGroup } from '@/components/ReactionGroup'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTitle } from '@/components/ui/popover'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { UserAvatar } from '@/components/UserAvatar'
import { cn } from '@/lib/utils'

/** One user's feedback on a reply: the vote and, usually, why. */
export type ReplyFeedbackReason = {
  id: string
  vote: 'UPVOTE' | 'DOWNVOTE'
  comment?: string | null
  /** ISO 8601. Only used for ordering. */
  createdAt: string
  user: Pick<
    CofactsUser,
    'name' | 'avatarUrl' | 'avatarType' | 'avatarData'
  > | null
  /** Link that reports this comment as abuse. Leave it out when the viewer can't report it. */
  reportHref?: string
}

/** What `onSubmitVote` receives. NEUTRAL takes a vote back. */
export type ReplyFeedbackVote =
  | { vote: 'UPVOTE' | 'DOWNVOTE'; comment: string }
  | { vote: 'NEUTRAL' }

export type ReplyFeedbackProps = Pick<
  ReactionGroupProps,
  | 'type'
  | 'positiveCount'
  | 'negativeCount'
  | 'ownVote'
  | 'voteDisabled'
  | 'onReport'
> & {
  /**
   * Sends the vote. Resolve when it is saved: the reason form then closes and the thanks shows.
   * Reject when it fails: the form stays open with the comment, so the user can send again.
   * The parent owns the vote: `ownVote` changes only once it is saved.
   */
  onSubmitVote: (input: ReplyFeedbackVote) => Promise<void>
  /**
   * What 看理由 lists. The parent fetches it: `onLoadReasons` is called each time the list opens
   * (and on 重試), and `reasons` follows the request. Only feedbacks with a comment are worth
   * fetching, but those without are shown too, as rumors-site does, after the ones with.
   */
  reasons?: {
    status: 'idle' | 'loading' | 'error' | 'success'
    feedbacks: Array<ReplyFeedbackReason>
  }
  onLoadReasons?: () => void
  /**
   * For a logged-out visitor: pressing 有幫助 or 沒幫助 calls this (e.g. to open the login dialog)
   * instead of asking for a reason that could not be sent. 看理由 still works.
   */
  onLoginRequired?: () => void
  className?: string
}

const hasComment = (reason: ReplyFeedbackReason) =>
  !!reason.comment && reason.comment.trim() !== ''

/**
 * The feedbacks of one vote, in the order rumors-site lists them: those with a comment first,
 * then the newest first. A comment of only whitespace counts as no comment.
 */
export function sortReasons(
  reasons: Array<ReplyFeedbackReason>,
  vote: ReplyFeedbackReason['vote'],
): Array<ReplyFeedbackReason> {
  return reasons
    .filter((reason) => reason.vote === vote)
    .sort(
      (a, b) =>
        Number(!hasComment(a)) - Number(!hasComment(b)) ||
        Date.parse(b.createdAt) - Date.parse(a.createdAt),
    )
}

// Module-level text is a message descriptor, translated when it renders (`t(descriptor)`).
const REASON_TITLE = {
  UPVOTE: msg`Anything else you'd like to add?`,
  DOWNVOTE: msg`Why do you think it is not useful?`,
} as const

const THANKS_MS = 4000

/** rumors-site lists 10 reasons per vote, then 載入更多. */
const REASONS_PAGE = 10

const VOTE_LABEL = { UPVOTE: msg`Helpful`, DOWNVOTE: msg`Not helpful` } as const

/** One message per vote, not a label spliced into a sentence, so each language can word it. */
const REASONS_LABEL = {
  UPVOTE: msg`Reasons it is helpful`,
  DOWNVOTE: msg`Reasons it is not helpful`,
} as const
const NO_REASONS = {
  UPVOTE: msg`No one has said why it is helpful yet.`,
  DOWNVOTE: msg`No one has said why it is not helpful yet.`,
} as const

/** Report links come from the parent; only http(s) is ever a link. */
const isHttpUrl = (value: string) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}

function ReasonList({
  vote,
  reasons,
  expanded,
  onExpand,
  onRetry,
}: {
  vote: 'UPVOTE' | 'DOWNVOTE'
  reasons: ReplyFeedbackProps['reasons']
  expanded: boolean
  onExpand: () => void
  onRetry?: () => void
}) {
  const { t } = useLingui()
  // 載入更多 disappears once pressed, so its focus moves to the first reason it revealed.
  const firstMoreRef = useRef<HTMLLIElement>(null)
  const focusMore = useRef(false)
  useEffect(() => {
    if (!expanded || !focusMore.current) return
    focusMore.current = false
    firstMoreRef.current?.focus()
  }, [expanded])

  // The tab panel is a Tab stop of its own, so the content is reachable when it has nothing
  // focusable. The list's scrolling region is a Tab stop already, so there the panel is not.
  const panel = (children: ReactNode, hasList = false) => (
    <TabsPanel value={vote} tabIndex={hasList ? -1 : 0}>
      {children}
    </TabsPanel>
  )

  if (reasons?.status === 'error') {
    return panel(
      <div className="flex flex-col items-start gap-spacing-8">
        <p role="alert" className="text-type-body-s text-status-incorrect">
          {t`Failed to load.`}
        </p>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t`Retry`}
          </Button>
        )}
      </div>,
    )
  }
  // Without onRetry (the parent's onLoadReasons) nothing will ever load, so show what there is.
  if (
    reasons?.status === 'loading' ||
    (onRetry && reasons?.status !== 'success')
  ) {
    return panel(
      <p role="status" className="text-type-body-s text-text-secondary">
        {t`Loading…`}
      </p>,
    )
  }

  const sorted = sortReasons(reasons?.feedbacks ?? [], vote)
  if (sorted.length === 0) {
    return panel(
      <p className="text-type-body-s text-text-secondary">
        {t(NO_REASONS[vote])}
      </p>,
    )
  }
  const shown = expanded ? sorted : sorted.slice(0, REASONS_PAGE)

  return panel(
    <div className="flex flex-col gap-spacing-8">
      {/* A scrolling area has to be reachable by keyboard, so it is focusable. */}
      <div
        role="region"
        aria-label={t(REASONS_LABEL[vote])}
        tabIndex={0}
        className="max-h-[300px] overflow-y-auto overscroll-contain"
      >
        <ul className="flex flex-col">
          {shown.map((reason, index) => {
            const text = reason.comment?.trim()
            const firstMore = index === REASONS_PAGE
            return (
              <li
                key={reason.id}
                ref={firstMore ? firstMoreRef : undefined}
                tabIndex={firstMore ? -1 : undefined}
                className="flex gap-spacing-12 border-b border-border-subtle py-spacing-12 last:border-b-0"
              >
                {reason.user && <UserAvatar user={reason.user} size={36} />}
                <div className="flex min-w-0 flex-1 flex-col gap-spacing-4">
                  <span className="text-type-ui-s-bold text-text-primary">
                    {reason.user?.name || t`Anonymous user`}
                  </span>
                  {text && (
                    <p className="text-type-body-s [overflow-wrap:anywhere] whitespace-pre-wrap text-text-primary">
                      {text}
                    </p>
                  )}
                  {text &&
                    reason.reportHref &&
                    isHttpUrl(reason.reportHref) && (
                      <a
                        href={reason.reportHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t`Report this reason (opens in a new tab)`}
                        className="self-start text-type-ui-xs text-text-link underline"
                      >
                        {t`Report`}
                      </a>
                    )}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
      {!expanded && sorted.length > REASONS_PAGE && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            focusMore.current = true
            onExpand()
          }}
        >
          {t`Load More`}
        </Button>
      )}
    </div>,
    true,
  )
}

/**
 * Penpot [Feedback/ReactionGroup](https://design.penpot.app/?screen=workspace&team-id=1710bc7f-8249-8127-8007-d006475d6947&file-id=81f57451-85cc-819d-8008-71f291481dd2&page-id=86907e95-1cb8-8122-8008-4f4d51befa98&layout=layers&board-id=f402ced6-616c-80b4-8008-6d275a72b495)
 * with the behavior Penpot doesn't draw, ported from rumors-site's `ArticleReplyFeedbackControl`.
 * A vote asks for a reason before it is sent; pressing the vote you gave takes it back at once.
 *
 * Presentational: the parent saves the votes (`onSubmitVote`) and owns `ownVote`.
 */
export function ReplyFeedback({
  onSubmitVote,
  voteDisabled,
  reasons,
  onLoadReasons,
  onLoginRequired,
  className,
  ...groupProps
}: ReplyFeedbackProps) {
  const { t } = useLingui()
  const anchorRef = useRef<HTMLDivElement>(null)
  const textareaId = useId()
  const titleId = useId()

  /** The vote waiting for its reason. The form is open while this is set. */
  const [pending, setPending] = useState<'UPVOTE' | 'DOWNVOTE' | null>(null)
  /** The vote the form was last opened for. Kept after close so the form stays during the exit animation, and so its draft survives a reopen. */
  const [formVote, setFormVote] = useState<'UPVOTE' | 'DOWNVOTE' | null>(null)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [failed, setFailed] = useState(false)
  const [thanks, setThanks] = useState(false)
  const [reasonsOpen, setReasonsOpen] = useState(false)
  const [reasonsTab, setReasonsTab] = useState<'UPVOTE' | 'DOWNVOTE'>('UPVOTE')
  const [expanded, setExpanded] = useState({ UPVOTE: false, DOWNVOTE: false })

  useEffect(() => {
    if (!thanks) return
    const timer = setTimeout(() => setThanks(false), THANKS_MS)
    return () => clearTimeout(timer)
  }, [thanks])

  const submit = async (input: ReplyFeedbackVote) => {
    setSubmitting(true)
    setFailed(false)
    try {
      await onSubmitVote(input)
      setPending(null)
      setComment('')
      setThanks(input.vote !== 'NEUTRAL')
    } catch {
      setFailed(true)
    } finally {
      setSubmitting(false)
    }
  }

  const handleVote = (vote: ReplyVote) => {
    if (onLoginRequired) {
      setReasonsOpen(false)
      onLoginRequired()
      return
    }
    if (vote === 'NEUTRAL') {
      void submit({ vote })
      return
    }
    setFailed(false)
    setReasonsOpen(false)
    // Pressing the thumb whose form is open closes it.
    if (pending === vote) {
      setPending(null)
      return
    }
    if (formVote !== vote) setComment('')
    setThanks(false)
    setFormVote(vote)
    setPending(vote)
  }

  const handleShowReasons = () => {
    setPending(null)
    // Pressing 看理由 again closes the list.
    if (reasonsOpen) {
      setReasonsOpen(false)
      return
    }
    setExpanded({ UPVOTE: false, DOWNVOTE: false })
    setReasonsOpen(true)
    onLoadReasons?.()
  }

  const failedMessage = (
    <p role="alert" className="text-type-caption text-status-incorrect">
      {t`Failed to send. Please try again later.`}
    </p>
  )

  return (
    <div
      ref={anchorRef}
      className={cn('flex flex-col gap-spacing-4 md:items-start', className)}
    >
      <ReactionGroup
        {...groupProps}
        voteDisabled={voteDisabled || submitting}
        onVote={handleVote}
        onShowReasons={handleShowReasons}
      />
      {/* Always in the page, so that a screen reader announces the text when it appears. Hidden
          while empty so it adds no gap. */}
      <div
        role="status"
        className={cn(
          'text-type-caption text-text-secondary',
          !thanks && 'sr-only',
        )}
      >
        {thanks ? t`Thanks for your feedback` : null}
      </div>
      {failed && !pending && failedMessage}
      <Popover
        open={pending !== null}
        onOpenChange={(open, details) => {
          if (open) return
          // A press on the buttons is handled by handleVote / handleShowReasons.
          if (
            details.reason === 'outside-press' &&
            details.event.target instanceof Node &&
            anchorRef.current?.contains(details.event.target)
          ) {
            return
          }
          setPending(null)
          setFailed(false)
        }}
      >
        <PopoverContent anchor={anchorRef} align="start">
          {formVote && (
            <form
              className="flex flex-col gap-spacing-12"
              onSubmit={(event) => {
                event.preventDefault()
                void submit({ vote: formVote, comment })
              }}
            >
              <PopoverTitle
                id={titleId}
                className="text-type-heading-xs text-text-primary"
              >
                {t(REASON_TITLE[formVote])}
              </PopoverTitle>
              <Textarea
                id={textareaId}
                aria-labelledby={titleId}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
              />
              {failed && failedMessage}
              <Button type="submit" disabled={submitting}>
                {t`Submit`}
              </Button>
            </form>
          )}
        </PopoverContent>
      </Popover>
      <Popover
        open={reasonsOpen}
        onOpenChange={(open, details) => {
          if (
            !open &&
            details.reason === 'outside-press' &&
            details.event.target instanceof Node &&
            anchorRef.current?.contains(details.event.target)
          ) {
            return
          }
          setReasonsOpen(open)
        }}
      >
        <PopoverContent
          anchor={anchorRef}
          align="start"
          aria-label={t`Reasons people gave`}
          className="w-[420px] max-w-[90vw]"
        >
          <Tabs
            value={reasonsTab}
            onValueChange={(value) => setReasonsTab(value)}
          >
            <TabsList>
              <TabsTab value="UPVOTE">
                {t(VOTE_LABEL.UPVOTE)} {groupProps.positiveCount}
              </TabsTab>
              <TabsTab value="DOWNVOTE">
                {t(VOTE_LABEL.DOWNVOTE)} {groupProps.negativeCount}
              </TabsTab>
            </TabsList>
            {(['UPVOTE', 'DOWNVOTE'] as const).map((vote) => (
              <ReasonList
                key={vote}
                vote={vote}
                reasons={reasons}
                expanded={expanded[vote]}
                onExpand={() =>
                  setExpanded((current) => ({ ...current, [vote]: true }))
                }
                onRetry={onLoadReasons}
              />
            ))}
          </Tabs>
        </PopoverContent>
      </Popover>
    </div>
  )
}
