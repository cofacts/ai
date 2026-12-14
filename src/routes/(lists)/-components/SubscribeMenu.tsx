import { useRef, useState } from 'react'
import { useLingui } from '@lingui/react/macro'

import { IFTTT_PLATFORMS, IftttDialog, iftttPlatforms } from './IftttDialog'
import type { IftttPlatform } from './IftttDialog'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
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
 * Feedrabbit, Feedly, copying the feed link, and LINE, Telegram and Slack through IFTTT, each of
 * which opens IftttDialog. The two links open in a new tab.
 */
export function SubscribeMenu({ feedUrl, onOpenChange }: SubscribeMenuProps) {
  const [copied, setCopied] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  // The platform stays set after closing, so the dialog keeps its content while it fades out.
  const [ifttt, setIfttt] = useState<{
    platform: IftttPlatform
    open: boolean
  }>({ platform: 'line', open: false })

  const { t } = useLingui()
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
          ref={triggerRef}
          // The text shows from md up; below it the icon alone, so the name comes from here.
          aria-label={t`Subscribe`}
          // 36px tall as in Penpot, which draws the 1px stroke inside the box: CSS adds the
          // border outside the padding, so the padding is 7px, not 8px, around the 20px icon.
          className={cn(
            buttonVariants({ variant: 'outline', withIcon: true }),
            'size-[36px] shrink-0 p-spacing-8 md:size-auto md:px-spacing-12 md:py-[7px]',
          )}
        >
          <MaterialIcon name="rss_feed" />
          <span className="hidden md:inline">{t`Subscribe`}</span>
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
            <span>{t`Email`}</span>
            <span className="text-type-ui-xs text-text-secondary">
              {t`Via Feedrabbit`}
            </span>
            <span className="sr-only">{t` (opens in a new tab)`}</span>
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
            {t`Feedly`}
            <span className="sr-only">{t` (opens in a new tab)`}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!feedUrl}
            // Stays open, so the item itself can say it was copied.
            closeOnClick={false}
            onClick={copyLink}
          >
            <MaterialIcon name={copied ? 'check' : 'content_copy'} size={16} />
            {copied ? t`Copied to clipboard!` : t`Get RSS Feed Link`}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t`Through IFTTT to`}</DropdownMenuLabel>
            {iftttPlatforms.map((platform) => (
              <DropdownMenuItem
                key={platform}
                aria-haspopup="dialog"
                onClick={() => setIfttt({ platform, open: true })}
              >
                {IFTTT_PLATFORMS[platform].name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <IftttDialog
        platform={ifttt.platform}
        open={ifttt.open}
        onOpenChange={(open) => setIfttt((prev) => ({ ...prev, open }))}
        feedUrl={
          feedUrl && withSource(feedUrl, IFTTT_PLATFORMS[ifttt.platform].source)
        }
        finalFocus={triggerRef}
      />
      {/* Read out by screen readers too, since the focused item's new text may not be. */}
      <span role="status" className="sr-only">
        {copied ? t`Copied to clipboard!` : ''}
      </span>
    </>
  )
}
