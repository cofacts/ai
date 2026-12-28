import { useId, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import type { RefObject } from 'react'

import { DialogCloseButton } from '@/components/DialogCloseButton'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs'

/**
 * rumors-site's IFTTT applets and tutorial videos, from its production `PUBLIC_*_IFTTT_APPLET_URL`
 * and `PUBLIC_*_IFTTT_TUTORIAL_YOUTUBEID`. Each applet sends 等你來答's feed, whatever page it is
 * opened from; `source` marks the copied feed link, as on rumors-site.
 */
export const IFTTT_PLATFORMS = {
  line: {
    name: 'LINE',
    source: 'IFTTT_Line',
    appletUrl: 'https://ifttt.com/applets/VrzvihCR-cofacts-rss-line',
    youtubeId: 'kT7jKzWTxZs',
  },
  telegram: {
    name: 'Telegram',
    source: 'IFTTT_Telegram',
    appletUrl: 'https://ifttt.com/applets/WRuZeP36-cofacts-rss-telegram',
    youtubeId: 'yPC8_utcd-4',
  },
  slack: {
    name: 'Slack',
    source: 'IFTTT_Slack',
    appletUrl: 'https://ifttt.com/applets/H4Sm5LDF-cofacts-rss-slack',
    youtubeId: 'xIfDtVz_LUM',
  },
} as const

export type IftttPlatform = keyof typeof IFTTT_PLATFORMS

export const iftttPlatforms = Object.keys(
  IFTTT_PLATFORMS,
) as Array<IftttPlatform>

type IftttDialogProps = {
  platform: IftttPlatform
  open: boolean
  onOpenChange: (open: boolean) => void
  /** This page's feed with the platform's `source`. Undefined while it loads. */
  feedUrl: string | undefined
  /** Where focus goes when the dialog closes: the menu item that opened it is gone by then. */
  finalFocus?: RefObject<HTMLElement | null>
}

/**
 * rumors-site's IFTTTItem dialog, not in Penpot: 快速訂閱 has the tutorial video and the button to
 * the ready-made applet; 進階設定 has the steps to build one from this page's feed.
 */
export function IftttDialog({
  platform,
  open,
  onOpenChange,
  feedUrl,
  finalFocus,
}: IftttDialogProps) {
  const { t } = useLingui()
  const { name } = IFTTT_PLATFORMS[platform]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The title row stays put and only what is below it scrolls, so ✕ shows on a short phone
          screen too (designer, cofacts/ai#227), as in /article/:id's dialogs. */}
      <DialogContent
        finalFocus={finalFocus}
        className="flex max-h-[calc(100dvh-2rem)] max-w-[600px] flex-col gap-spacing-16 overflow-hidden"
      >
        <div className="flex items-start justify-between gap-spacing-12">
          <DialogTitle>{t`Subscribe to ${name} through IFTTT`}</DialogTitle>
          <DialogCloseButton className="shrink-0" />
        </div>
        <div className="-mx-spacing-24 overflow-y-auto overscroll-contain px-spacing-24">
          <IftttTabs platform={platform} feedUrl={feedUrl} />
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Its own component, so the tab and the copied state start over each time the dialog opens. */
function IftttTabs({
  platform,
  feedUrl,
}: Pick<IftttDialogProps, 'platform' | 'feedUrl'>) {
  const { t } = useLingui()
  const { name, appletUrl, youtubeId } = IFTTT_PLATFORMS[platform]
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')

  const copyLink = () => {
    if (!feedUrl) return
    // `clipboard` is missing outside a secure context, so a throw is caught too.
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(feedUrl))
      .then(
        () => setCopy('copied'),
        () => {
          // The browser would not copy: select the link in its field, to copy by hand.
          setCopy('failed')
          inputRef.current?.focus()
        },
      )
  }
  const copied = copy === 'copied'

  return (
    <Tabs defaultValue="quick">
      <TabsList>
        <TabsTab value="quick">{t`Quick setup`}</TabsTab>
        <TabsTab value="advanced">{t`Advanced`}</TabsTab>
      </TabsList>

      {/* tabIndex -1 on both panels: each has a link or button to land on, so the panel itself
          needn't be a tab stop, which would ring the whole panel. */}
      <TabsPanel
        value="quick"
        tabIndex={-1}
        className="flex flex-col items-center gap-spacing-16 text-center"
      >
        <iframe
          title={t`Video: subscribe to ${name} through IFTTT`}
          // rumors-site's player parameters.
          src={`https://www.youtube.com/embed/${youtubeId}?rel=0&modestbranding=1`}
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="aspect-video w-full rounded-radius-5 border-0"
        />
        <p className="text-type-heading-xs">
          {t`Subscribe to Hoax for you on ${name}`}
        </p>
        <a
          href={appletUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ size: 'lg' })}
        >
          {t`Subscribe to Hoax for you`}
          <span className="sr-only">{t` (opens in a new tab)`}</span>
        </a>
      </TabsPanel>

      <TabsPanel
        value="advanced"
        tabIndex={-1}
        className="flex flex-col gap-spacing-12 text-type-body-m text-text-primary"
      >
        <p>
          {t`IFTTT (If this then that) links a trigger (this) to an action (that). You can set it up to send what is new in Cofacts' Dubious Messages, Latest replies or Hoax for you, filtered as you like, to LINE, Slack or Telegram.`}
        </p>
        <ol className="flex list-decimal flex-col gap-spacing-12 pl-spacing-20">
          <li>
            <label htmlFor={inputId}>{t`Copy this list's RSS URL`}</label>
            <div className="mt-spacing-8 flex gap-spacing-8">
              <Input
                ref={inputRef}
                id={inputId}
                readOnly
                value={feedUrl ?? ''}
                placeholder={t`Loading…`}
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button
                variant="outline"
                iconStart={copied ? 'check' : 'content_copy'}
                disabled={!feedUrl}
                onClick={copyLink}
              >
                {copied ? t`Copied` : t`Copy`}
              </Button>
            </div>
            {/* Shown only when copying failed; read out for both outcomes. */}
            <p
              role="status"
              className={
                copy === 'failed'
                  ? 'mt-spacing-8 text-type-body-s text-text-secondary'
                  : 'sr-only'
              }
            >
              {copied ? t`Copied to clipboard!` : ''}
              {copy === 'failed'
                ? t`Couldn't copy. Copy the link yourself.`
                : ''}
            </p>
          </li>
          <li>
            <Trans>
              Go to{' '}
              <a
                href="https://ifttt.com/create/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-text-link underline"
              >
                https://ifttt.com/create/
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Trans>
          </li>
          <li>
            {t`For "If this", choose RSS Feed, and paste the Feed URL you copied when it asks for one.`}
          </li>
          <li>
            {t`For "Then that", choose where the news should go. IFTTT will walk you through signing in and setting it up.`}
          </li>
        </ol>
      </TabsPanel>
    </Tabs>
  )
}
