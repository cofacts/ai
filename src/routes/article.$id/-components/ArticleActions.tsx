import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import { buttonVariants } from '@/components/ui/button'

/**
 * 我要回應此訊息 for the message itself (rumors-site CreateReplyRequestForm's
 * 我要查核闢謠; its ⋮ → 檢舉 is in ArticleQuickNav, its 分享 was dropped as in Penpot).
 * The page puts it under the message's card, right above the replies, where a new reply
 * shows up. The designer settled the place on cofacts/ai#241, next to the same reply
 * button in ArticleQuickNav.
 */
export function ArticleActions({
  replyHref,
}: {
  /** The editor for a new reply. A link for everyone: the editor asks for the login. */
  replyHref: string
}) {
  const { t } = useLingui()
  return (
    <Link to={replyHref} className={buttonVariants({ variant: 'primary' })}>
      {t`Reply to this message`}
    </Link>
  )
}
