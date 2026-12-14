import { useEffect, useRef } from 'react'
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
