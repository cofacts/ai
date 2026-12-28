import { useEffect, useRef, useState } from 'react'
import { useLingui } from '@lingui/react/macro'

import { CopyFeedDialog } from './CopyFeedDialog'
import { IFTTT_PLATFORMS, IftttDialog, iftttPlatforms } from './IftttDialog'

// rumors-site's icons (components/Subscribe/images). Its mail, rss, telegram and slack files are
// PNGs inside an SVG, so they are kept as PNGs, at twice the size they show at.
import mailIcon from './subscribe-icons/mail.png'
import feedlyIcon from './subscribe-icons/feedly.svg'
import rssIcon from './subscribe-icons/rss.png'
import lineIcon from './subscribe-icons/line.svg'
import telegramIcon from './subscribe-icons/telegram.png'
import slackIcon from './subscribe-icons/slack.png'
import type { IftttPlatform } from './IftttDialog'
import { cn } from '@/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { buttonVariants } from '@/components/ui/button'
import { MaterialIcon } from '@/components/icons/MaterialIcon'

const IFTTT_ICONS: Record<IftttPlatform, string> = {
  line: lineIcon,
  telegram: telegramIcon,
  slack: slackIcon,
}

/** rumors-site's list item: a 28px icon, 28px to the text, 25px from each side. */
const itemClassName =
  'min-h-[56px] gap-[28px] px-[25px] py-spacing-8 text-type-body-m'

function ItemIcon({ src }: { src: string }) {
  return <img src={src} alt="" width={28} height={28} className="shrink-0" />
}

/** Which way of subscribing the feed is for; the feed's article links carry it as `utm_source`. */
function withSource(feedUrl: string, source: string) {
  return `${feedUrl}&source=${source}`
}

type SubscribeMenuProps = {
  /** The page's RSS feed. Undefined until it is loaded, which the page starts with the page itself. */
  feedUrl: string | undefined
  /**
   * Set when loading the feed failed. The menu then says so and offers 重試 instead of looking
   * like it is still loading. `retrying` is true while 重試 is loading it again.
   */
  feedError?: { retrying: boolean; onRetry: () => void }
}

/**
 * 訂閱本頁 on the list pages: Penpot `Base/Button` (Medium / Outline, rss icon in front), icon only
 * on mobile. The menu it opens is not in Penpot, so it follows rumors-site's FeedDisplay, icons
 * and layout included: email through Feedrabbit, Feedly and copying the feed link as a list, then
 * LINE, Telegram and Slack through IFTTT as a row of logos, each of which opens IftttDialog. The
 * two links open in a new tab.
 */
export function SubscribeMenu({ feedUrl, feedError }: SubscribeMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  // The browser would not copy: CopyFeedDialog shows the link to copy by hand.
  const [copyFailed, setCopyFailed] = useState(false)
  // 重試 was pressed since the menu opened: a new failure is then read out, since focus stays on
  // 重試 and nothing else would say it failed again.
  const [retried, setRetried] = useState(false)
  const firstItemRef = useRef<HTMLAnchorElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  // The platform stays set after closing, so the dialog keeps its content while it fades out.
  const [ifttt, setIfttt] = useState<{
    platform: IftttPlatform
    open: boolean
  }>({ platform: 'line', open: false })

  const { t } = useLingui()
  // The first three items need the feed URL, which loads with the page, so only a slow connection sees it missing. While it loads they
  // only look unavailable (opacity) and are not disabled or aria-disabled: both make the menu skip
  // them when it picks the item to focus on opening, so the first open would land on LINE. Without
  // the URL they have no href and the copy does nothing, so a click does nothing either; aria-busy tells screen readers why.
  // Once loading failed they are disabled instead, and 重試 above them takes the focus.
  const failed = !feedUrl && !!feedError
  const loading = !feedUrl && !feedError
  const unavailable = !feedUrl

  // 重試 is removed once the URL loads; focus moves to the first item instead of being lost.
  useEffect(() => {
    if (feedUrl && retried) firstItemRef.current?.focus()
  }, [feedUrl, retried])

  const copyLink = () => {
    if (!feedUrl) return
    // `clipboard` is missing outside a secure context, so a throw is caught too.
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(withSource(feedUrl, 'Others')))
      .then(
        () => setCopied(true),
        () => {
          setMenuOpen(false)
          setCopyFailed(true)
        },
      )
  }

  return (
    <>
      <DropdownMenu
        open={menuOpen}
        onOpenChange={(open) => {
          setMenuOpen(open)
          if (!open) {
            setCopied(false)
            setRetried(false)
          }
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
        <DropdownMenuContent align="end" className="w-[300px] px-0">
          {failed && (
            // Not in Penpot. The group is named by the message, so a screen reader
            // says why when focus lands on 重試.
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-[25px] pt-spacing-8 text-type-body-s text-text-secondary">
                {t`Couldn't load the subscription link.`}
              </DropdownMenuLabel>
              <DropdownMenuItem
                // Stays open, so the items can be used once the link loads.
                closeOnClick={false}
                onClick={() => {
                  if (feedError.retrying) return
                  setRetried(true)
                  feedError.onRetry()
                }}
                aria-busy={feedError.retrying}
                className={cn(
                  itemClassName,
                  feedError.retrying && 'opacity-50',
                )}
              >
                <MaterialIcon name="refresh" size={28} />
                {t`Retry`}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          )}
          <DropdownMenuItem
            render={
              <a
                ref={firstItemRef}
                href={
                  feedUrl &&
                  `https://feedrabbit.com/?url=${encodeURIComponent(withSource(feedUrl, 'Feedrabbit'))}`
                }
                target="_blank"
                rel="noopener noreferrer"
              />
            }
            aria-busy={loading}
            disabled={failed}
            className={cn(itemClassName, unavailable && 'opacity-50')}
          >
            <ItemIcon src={mailIcon} />
            <span className="flex flex-col gap-spacing-4">
              <span>{t`Email`}</span>
              <span className="text-type-ui-xs text-text-secondary">
                {t`Via Feedrabbit`}
              </span>
            </span>
            <span className="sr-only">{t` (opens in a new tab)`}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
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
            aria-busy={loading}
            disabled={failed}
            className={cn(itemClassName, unavailable && 'opacity-50')}
          >
            <ItemIcon src={feedlyIcon} />
            {t`Feedly`}
            <span className="sr-only">{t` (opens in a new tab)`}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            // Stays open, so the item itself can say it was copied.
            closeOnClick={false}
            onClick={copyLink}
            aria-busy={loading}
            disabled={failed}
            className={cn(itemClassName, unavailable && 'opacity-50')}
          >
            <ItemIcon src={rssIcon} />
            {copied ? t`Copied to clipboard!` : t`Get RSS Feed Link`}
          </DropdownMenuItem>
          <DropdownMenuGroup>
            {/* A line on each side of the label, as rumors-site's DividerWithText. */}
            <DropdownMenuLabel className="flex items-center gap-spacing-12 py-spacing-12 text-type-ui-s text-text-secondary before:h-px before:flex-1 before:bg-border-subtle after:h-px after:flex-1 after:bg-border-subtle">
              {t`Through IFTTT to`}
            </DropdownMenuLabel>
            <div className="flex justify-center gap-spacing-8 px-spacing-20 pb-spacing-4">
              {iftttPlatforms.map((platform) => (
                <DropdownMenuItem
                  key={platform}
                  aria-haspopup="dialog"
                  onClick={() => setIfttt({ platform, open: true })}
                  className="w-[72px] flex-col gap-spacing-4 px-spacing-4 py-spacing-8"
                >
                  <img
                    src={IFTTT_ICONS[platform]}
                    alt=""
                    width={44}
                    height={44}
                    // Telegram's PNG has white corners, which show on a dark menu.
                    className="rounded-radius-10"
                  />
                  <span className="text-type-ui-xs text-text-secondary">
                    {IFTTT_PLATFORMS[platform].name}
                  </span>
                </DropdownMenuItem>
              ))}
            </div>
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
      {feedUrl && (
        <CopyFeedDialog
          open={copyFailed}
          onOpenChange={setCopyFailed}
          feedUrl={withSource(feedUrl, 'Others')}
          finalFocus={triggerRef}
        />
      )}
      {/* Read out by screen readers too, since the focused item's new text may not be. */}
      <span role="status" className="sr-only">
        {copied
          ? t`Copied to clipboard!`
          : retried && failed && !feedError.retrying
            ? t`Couldn't load the subscription link.`
            : ''}
      </span>
    </>
  )
}
