import { useId, useState } from 'react'
import type { RefObject } from 'react'

import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'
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
  const { name } = IFTTT_PLATFORMS[platform]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        finalFocus={finalFocus}
        className="max-h-[calc(100dvh-2rem)] max-w-[600px] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-spacing-8">
          <DialogTitle>透過 IFTTT 訂閱到 {name}</DialogTitle>
          <DialogClose
            aria-label="關閉"
            className="-mt-spacing-4 -mr-spacing-8 flex size-spacing-32 shrink-0 items-center justify-center rounded-radius-5 text-text-primary hover:bg-surface-raised"
          >
            <MaterialIcon name="close" />
          </DialogClose>
        </div>
        <IftttTabs platform={platform} feedUrl={feedUrl} />
      </DialogContent>
    </Dialog>
  )
}

/** Its own component, so the tab and the copied state start over each time the dialog opens. */
function IftttTabs({
  platform,
  feedUrl,
}: Pick<IftttDialogProps, 'platform' | 'feedUrl'>) {
  const { name, appletUrl, youtubeId } = IFTTT_PLATFORMS[platform]
  const inputId = useId()
  const [copied, setCopied] = useState(false)

  const copy = () => {
    if (!feedUrl) return
    void navigator.clipboard.writeText(feedUrl).then(
      () => setCopied(true),
      () => setCopied(false),
    )
  }

  return (
    <Tabs defaultValue="quick">
      <TabsList>
        <TabsTab value="quick">快速訂閱</TabsTab>
        <TabsTab value="advanced">進階設定</TabsTab>
      </TabsList>

      {/* tabIndex -1 on both panels: each has a link or button to land on, so the panel itself
          needn't be a tab stop, which would ring the whole panel. */}
      <TabsPanel
        value="quick"
        tabIndex={-1}
        className="flex flex-col items-center gap-spacing-16 text-center"
      >
        <iframe
          title={`教學影片：用 IFTTT 訂閱到 ${name}`}
          // rumors-site's player parameters.
          src={`https://www.youtube.com/embed/${youtubeId}?rel=0&modestbranding=1`}
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="aspect-video w-full rounded-radius-5 border-0"
        />
        <p className="text-type-heading-xs">訂閱「等你來答」到 {name}</p>
        <a
          href={appletUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ size: 'lg' })}
        >
          快速訂閱等你來答
          <span className="sr-only">（另開新分頁）</span>
        </a>
      </TabsPanel>

      <TabsPanel
        value="advanced"
        tabIndex={-1}
        className="flex flex-col gap-spacing-12 text-type-body-m text-text-primary"
      >
        <p>
          IFTTT（If this then
          that）是能把觸發事件（this）與執行動作（that）串在一起的平台。您可以設定
          IFTTT，將您篩選過後
          Cofacts「可疑訊息」、「最新查核」或「等你來答」的新資訊，傳到指定的
          LINE、Slack 或 Telegram 中。
        </p>
        <ol className="flex list-decimal flex-col gap-spacing-12 pl-spacing-20">
          <li>
            <label htmlFor={inputId}>複製這個列表的 RSS URL</label>
            <div className="mt-spacing-8 flex gap-spacing-8">
              <Input
                id={inputId}
                readOnly
                value={feedUrl ?? ''}
                placeholder="載入中…"
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button
                variant="outline"
                iconStart={copied ? 'check' : 'content_copy'}
                disabled={!feedUrl}
                onClick={copy}
              >
                {copied ? '已複製' : '複製'}
              </Button>
            </div>
          </li>
          <li>
            進到{' '}
            <a
              href="https://ifttt.com/create/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-text-link underline"
            >
              https://ifttt.com/create/
              <span className="sr-only">（另開新分頁）</span>
            </a>
          </li>
          <li>
            「If this」選擇 RSS Feed，在要填入 Feed URL 的時候貼上剛才複製的
            Feed URL
          </li>
          <li>
            「Then that」選擇您要傳送新資訊的平台。IFTTT
            會指導您進行必要的登入與設定。
          </li>
        </ol>
        <span role="status" className="sr-only">
          {copied ? '已複製到剪貼簿' : ''}
        </span>
      </TabsPanel>
    </Tabs>
  )
}
