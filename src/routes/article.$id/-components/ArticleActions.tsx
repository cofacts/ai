import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * 我要回應此訊息 and 分享 for the message itself (rumors-site
 * CreateReplyRequestForm's 我要查核闢謠 and 分享; its ⋮ → 檢舉 is in ArticleQuickNav).
 * The page puts them under the message's card, right above the replies, where a new reply shows
 * up. The designer settled the place on cofacts/ai#241, next to the same reply button
 * in ArticleQuickNav; whether 分享 stays waits for how much the old site's is used.
 */
export function ArticleActions({
  replyHref,
  onShare,
  statusMessage,
}: {
  /** The editor for a new reply. A link for everyone: the editor asks for the login. */
  replyHref: string
  onShare: () => void
  /** The result of 分享 (「已複製連結」…), announced to screen readers. */
  statusMessage?: string | null
}) {
  const { t } = useLingui()
  return (
    <div className="flex flex-col gap-spacing-4">
      <div className="flex flex-wrap gap-spacing-8">
        <Link
          to={replyHref}
          className={cn(buttonVariants({ variant: 'primary' }), 'flex-1')}
        >
          {t`Reply to this message`}
        </Link>
        <Button
          variant="outline"
          iconStart="share"
          className="bg-surface-base"
          onClick={onShare}
        >
          分享
        </Button>
      </div>
      {/* Always in the page, so a screen reader announces the text when it changes. */}
      <p
        role="status"
        className={cn(
          'text-type-caption text-text-secondary',
          !statusMessage && 'sr-only',
        )}
      >
        {statusMessage}
      </p>
    </div>
  )
}
