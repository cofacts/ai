import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import { MaterialIcon } from '@/components/icons/MaterialIcon'

/**
 * 「已經送出回應。」 above the replies, after /article/:id/reply/new sends the user back here. It
 * takes the focus, so a screen reader reads it and Tab goes on from the replies; the page itself
 * stays at the new reply, which the URL's hash points to.
 */
export function ReplySubmittedNotice() {
  const { t } = useLingui()
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return (
    <p
      ref={ref}
      tabIndex={-1}
      className="flex items-center gap-spacing-8 rounded-radius-5 bg-surface-raised p-spacing-16 text-type-body-m text-text-primary"
    >
      <MaterialIcon name="check_circle" className="text-status-correct" />
      {t`Your reply has been submitted.`}
    </p>
  )
}

/**
 * Whether to show ReplySubmittedNotice on /article/:id. The editor sets
 * `replySubmitted` in the history entry it sends the user back to; it is taken
 * out of the entry right away, keeping the URL and its hash, so a reload or a
 * return with Back doesn't announce the reply again. The notice stays for this
 * visit of the message, and not on another message opened from this page.
 */
export function useReplySubmittedNotice(articleId: string): boolean {
  const submitted = useLocation({
    select: (location) => !!location.state.replySubmitted,
  })
  const navigate = useNavigate()
  const [shownFor, setShownFor] = useState<string | null>(null)
  useEffect(() => {
    if (!submitted) return
    setShownFor(articleId)
    void navigate({
      to: '.',
      search: true,
      hash: true,
      state: (prev) => ({ ...prev, replySubmitted: undefined }),
      replace: true,
      resetScroll: false,
      hashScrollIntoView: false,
    })
  }, [submitted, articleId, navigate])
  return submitted || shownFor === articleId
}
