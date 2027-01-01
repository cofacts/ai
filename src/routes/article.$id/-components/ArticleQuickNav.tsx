import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import type { QuickNavItem } from '../-lib'

import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * Penpot Layout/ActionPanel (快速索引). One `<nav aria-label="本頁索引">` of
 * anchor links: a column under a visible 「快速索引」 heading on desktop, a row
 * that scrolls sideways under the site nav on mobile. 「我要回應此訊息」 sits
 * outside the row: in the panel on desktop, floating at the bottom right on mobile
 * (the 開發 Note's 左下 is a slip; the designer, cofacts/ai#241). ArticleActions has
 * the same button above the replies; both say the same, as they go to the same page.
 * Dark in both themes, which sets it apart from the page's cards.
 * The flag, 檢舉, is beside that button on desktop and at the end of the row on mobile.
 */
export function ArticleQuickNav({
  items,
  replyHref,
  onReport,
  className,
}: {
  items: ReadonlyArray<QuickNavItem>
  /** The editor for a new reply. A link for everyone: the editor asks for the login. */
  replyHref: string
  /** Left out when the viewer can't report the message: logged out, or their own. */
  onReport?: () => void
  className?: string
}) {
  const { t } = useLingui()
  // In two places, one of them hidden: the row on mobile, the panel on desktop.
  const reportButton = (buttonClassName: string) =>
    onReport && (
      <Button
        variant="on-dark"
        aria-label={t`Report this message`}
        title={t`Report this message`}
        className={cn('size-[36px] p-spacing-8', buttonClassName)}
        onClick={onReport}
      >
        <MaterialIcon name="flag_2" filled />
      </Button>
    )
  return (
    <div
      data-surface="dark"
      className={cn(
        'sticky top-[60px] z-20 lg:top-[88px] lg:self-start lg:rounded-radius-10 lg:bg-surface-dark lg:p-spacing-20',
        className,
      )}
    >
      {/* Desktop only: the mobile row has no heading in Penpot. */}
      <h2 className="mb-spacing-8 hidden border-b border-border-control pb-spacing-16 text-type-ui-m-bold text-text-on-dark lg:block">
        快速索引
      </h2>
      <div className="-mx-spacing-20 flex items-center gap-spacing-20 overflow-x-auto overscroll-x-contain border-b border-border-on-dark bg-surface-dark px-spacing-20 lg:mx-0 lg:block lg:overflow-visible lg:border-b-0 lg:px-0">
        <nav aria-label="本頁索引">
          <ul className="flex gap-spacing-20 lg:flex-col lg:gap-spacing-4">
            {items.map((item) => (
              <li
                key={item.id}
                className={cn('shrink-0', item.mobileOnly && 'lg:hidden')}
              >
                <a
                  href={`#${item.id}`}
                  className="flex min-h-[44px] items-center text-type-ui-m whitespace-nowrap text-text-on-dark hover:underline lg:min-h-[36px]"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {reportButton('lg:hidden')}
      </div>
      <div className="flex flex-wrap gap-spacing-8 lg:mt-spacing-8 lg:border-t lg:border-dashed lg:border-border-control lg:pt-spacing-16">
        <Link
          to={replyHref}
          className={cn(
            buttonVariants({ variant: 'primary', size: 'lg', withIcon: true }),
            'fixed right-spacing-20 bottom-spacing-20 z-20 shadow-btn-shadow',
            'lg:static lg:min-h-[36px] lg:flex-1 lg:px-spacing-16 lg:py-spacing-8 lg:text-type-ui-m lg:shadow-none',
          )}
        >
          <MaterialIcon name="edit" className="lg:hidden" />
          {t`Reply to this message`}
        </Link>
        {reportButton('hidden lg:inline-flex')}
      </div>
    </div>
  )
}
