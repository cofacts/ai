import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Button, buttonVariants } from '@/components/ui/button'

/**
 * 我要回應此訊息, 分享 and 檢舉 for the message itself (rumors-site
 * CreateReplyRequestForm's 我要查核闢謠, 分享 and ⋮ → 檢舉). The page puts them under
 * the 補充, right above the replies, where a new reply shows up. Not in Penpot:
 * the designer settled the place on cofacts/ai#241, next to the same reply button
 * in ArticleQuickNav.
 */
export function ArticleActions({
  replyHref,
  onShare,
  onReport,
  statusMessage,
}: {
  /** The editor for a new reply. A link for everyone: the editor asks for the login. */
  replyHref: string
  onShare: () => void
  /** Left out when the viewer can't report the message: logged out, or their own. */
  onReport?: () => void
  /** The result of 分享 (「已複製連結」…), announced to screen readers. */
  statusMessage?: string | null
}) {
  const { t } = useLingui()
  return (
    <div className="flex flex-col gap-spacing-4">
      <div className="flex flex-wrap gap-spacing-8">
        <Link to={replyHref} className={buttonVariants({ variant: 'primary' })}>
          {t`Reply to this message`}
        </Link>
        <Button variant="outline" iconStart="share" onClick={onShare}>
          分享
        </Button>
        {onReport && (
          <Button
            variant="outline"
            className="px-spacing-12"
            onClick={onReport}
          >
            <MaterialIcon name="flag_2" />
            檢舉這則訊息
          </Button>
        )}
      </div>
      <p role="status" className="text-type-caption text-text-secondary">
        {statusMessage}
      </p>
    </div>
  )
}
