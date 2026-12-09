import { useState } from 'react'

import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

/** Which way of subscribing the feed is for; the feed's article links carry it as `utm_source`. */
function withSource(feedUrl: string, source: string) {
  return `${feedUrl}&source=${source}`
}

type SubscribeMenuProps = {
  /** The page's RSS feed. Undefined until it is loaded, which the page starts when the menu opens. */
  feedUrl: string | undefined
  onOpenChange?: (open: boolean) => void
}

/**
 * 訂閱本頁 on the list pages: Penpot `Base/Button` (Medium / Outline, rss icon in front), icon only
 * on mobile. The menu it opens is not in Penpot; its choices are rumors-site's: email through
 * Feedrabbit, Feedly, and copying the feed link. The two links open in a new tab.
 */
export function SubscribeMenu({ feedUrl, onOpenChange }: SubscribeMenuProps) {
  const [copied, setCopied] = useState(false)

  const copyLink = () => {
    if (!feedUrl) return
    void navigator.clipboard.writeText(withSource(feedUrl, 'Others')).then(
      () => setCopied(true),
      () => setCopied(false),
    )
  }

  return (
    <>
      <DropdownMenu
        onOpenChange={(open) => {
          if (!open) setCopied(false)
          onOpenChange?.(open)
        }}
      >
        <DropdownMenuTrigger
          // The text shows from md up; below it the icon alone, so the name comes from here.
          aria-label="訂閱本頁"
          // 36px tall as in Penpot, which draws the 1px stroke inside the box: CSS adds the
          // border outside the padding, so the padding is 7px, not 8px, around the 20px icon.
          className={cn(
            buttonVariants({ variant: 'outline', withIcon: true }),
            'size-[36px] shrink-0 p-spacing-8 md:size-auto md:px-spacing-12 md:py-[7px]',
          )}
        >
          <MaterialIcon name="rss_feed" />
          <span className="hidden md:inline">訂閱本頁</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[224px]">
          <DropdownMenuItem
            disabled={!feedUrl}
            render={
              <a
                href={
                  feedUrl &&
                  `https://feedrabbit.com/?url=${encodeURIComponent(withSource(feedUrl, 'Feedrabbit'))}`
                }
                target="_blank"
                rel="noopener noreferrer"
              />
            }
            className="flex-col items-start gap-0"
          >
            <span>電子郵件訂閱</span>
            <span className="text-type-ui-xs text-text-secondary">
              透過 Feedrabbit
            </span>
            <span className="sr-only">（另開新分頁）</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!feedUrl}
            render={
              <a
                href={
                  feedUrl &&
                  `https://feedly.com/i/discover/sources/search/feed/${encodeURIComponent(withSource(feedUrl, 'Feedly'))}`
                }
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            Feedly 訂閱
            <span className="sr-only">（另開新分頁）</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!feedUrl}
            // Stays open, so the item itself can say it was copied.
            closeOnClick={false}
            onClick={copyLink}
          >
            <MaterialIcon name={copied ? 'check' : 'content_copy'} size={16} />
            {copied ? '已複製到剪貼簿！' : '取得 RSS Feed 連結'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Read out by screen readers too, since the focused item's new text may not be. */}
      <span role="status" className="sr-only">
        {copied ? '已複製到剪貼簿' : ''}
      </span>
    </>
  )
}
