import { useRef, useState } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import { viewportOptions } from '../../../../.storybook/viewports'
import { SubscribeMenu } from './SubscribeMenu'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const FEED_URL =
  'https://cofacts.tw/api/articles/rss2?json=XQAAAAJAAAAAAAAAAABBKYjG'

// The menu is in a portal, outside the canvas.
const menuOf = (canvasElement: HTMLElement) =>
  within(canvasElement.ownerDocument.body)

const meta = {
  title: 'lists/SubscribeMenu',
  component: SubscribeMenu,
  parameters: {
    penpot: { component: 'Base/Button' },
    viewport: { options: viewportOptions },
    docs: {
      description: {
        component:
          "訂閱本頁 is Penpot `Base/Button` (Medium / Outline, rss icon in front) on `Doubious Message-1440` and `Latest replies`, icon only on their mobile boards. **The menu is not in Penpot**: its choices are rumors-site's FeedDisplay.",
      },
    },
  },
  args: { feedUrl: FEED_URL },
} satisfies Meta<typeof SubscribeMenu>

export default meta
type Story = StoryObj<typeof meta>

/** Penpot: the button on the desktop boards. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: '訂閱本頁' }),
    ).toHaveTextContent('訂閱本頁')
  },
}

/** Penpot: the icon-only button on the mobile boards keeps the name. */
export const Mobile: Story = {
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', {
      name: '訂閱本頁',
    })
    await expect(button.getBoundingClientRect().width).toBe(36)
  },
}

/**
 * Not in Penpot. The two links carry the feed with their `source` and open in a new tab; copying
 * keeps the menu open and says so, also to screen readers.
 */
export const Open: Story = {
  tags: ['not-in-penpot'],
  beforeEach: () => {
    const writeText = fn().mockResolvedValue(undefined)
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    return () => {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard)
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = menuOf(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: '訂閱本頁' }))
    const email = await body.findByRole('menuitem', { name: /電子郵件訂閱/ })
    await expect(email).toHaveAccessibleName(/（另開新分頁）/)
    await expect(email).toHaveAttribute(
      'href',
      `https://feedrabbit.com/?url=${encodeURIComponent(`${FEED_URL}&source=Feedrabbit`)}`,
    )
    await expect(email).toHaveAttribute('target', '_blank')
    const feedly = body.getByRole('menuitem', { name: /Feedly 訂閱/ })
    await expect(feedly).toHaveAttribute(
      'href',
      `https://feedly.com/i/discover/sources/search/feed/${encodeURIComponent(`${FEED_URL}&source=Feedly`)}`,
    )

    await userEvent.click(
      body.getByRole('menuitem', { name: '取得 RSS Feed 連結' }),
    )
    await expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      `${FEED_URL}&source=Others`,
    )
    // The menu fades in: wait for the item to be visible, not just present.
    await waitFor(() =>
      expect(
        body.getByRole('menuitem', { name: '已複製到剪貼簿！' }),
      ).toBeVisible(),
    )
    await expect(canvas.getByRole('status')).toHaveTextContent('已複製到剪貼簿')

    // Closing forgets the copy, so the next opening offers it again.
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull())
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
  },
}

/**
 * Not in Penpot. The feed link is still loading: the three choices that need it are there but
 * look unavailable. The IFTTT ones still open their dialog, whose ready-made applet needs no feed link.
 */
export const Loading: Story = {
  tags: ['not-in-penpot'],
  args: { feedUrl: undefined },
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole('button', {
      name: '訂閱本頁',
    })
    // Opened by keyboard before the feed has loaded, focus still lands on the first item.
    trigger.focus()
    await userEvent.keyboard('{Enter}')
    const body = menuOf(canvasElement)
    await waitFor(() =>
      expect(
        body.getByRole('menuitem', { name: /電子郵件訂閱/ }),
      ).toHaveFocus(),
    )
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull())

    await userEvent.click(trigger)
    const items = await body.findAllByRole('menuitem')
    // They only look unavailable: a disabled item would be skipped when the menu opens.
    for (const item of items.slice(0, 3)) {
      await expect(item).toHaveClass('opacity-50')
      await expect(item).not.toHaveAttribute('href')
    }
    for (const item of items.slice(3)) {
      await expect(item).not.toHaveClass('opacity-50')
    }

    await userEvent.click(body.getByRole('menuitem', { name: 'Slack' }))
    const dialog = await body.findByRole('dialog', {
      name: '透過 IFTTT 訂閱到 Slack',
    })
    await userEvent.click(within(dialog).getByRole('tab', { name: '進階設定' }))
    await expect(
      within(dialog).getByRole('textbox', { name: '複製這個列表的 RSS URL' }),
    ).toHaveValue('')
    await expect(
      within(dialog).getByRole('button', { name: '複製' }),
    ).toBeDisabled()
  },
}

/** A browser that won't copy: no clipboard permission, or not a secure context. */
const rejectClipboard = () => {
  const writeText = fn().mockRejectedValue(
    new DOMException('', 'NotAllowedError'),
  )
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
  return () => {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard)
  }
}

/**
 * Not in Penpot. The browser won't copy: the menu closes and a dialog shows the link selected in a
 * field, to copy by hand. Closing it brings the focus back to 訂閱本頁.
 */
export const CopyFailed: Story = {
  tags: ['not-in-penpot'],
  beforeEach: rejectClipboard,
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole('button', {
      name: '訂閱本頁',
    })
    const body = menuOf(canvasElement)
    await userEvent.click(trigger)
    await userEvent.click(
      await body.findByRole('menuitem', { name: '取得 RSS Feed 連結' }),
    )
    const dialog = await body.findByRole('dialog', { name: 'RSS Feed 連結' })
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull())
    await expect(dialog).toHaveAccessibleDescription(/無法自動複製/)
    const field = within(dialog).getByRole('textbox', { name: 'RSS Feed 連結' })
    const link = `${FEED_URL}&source=Others`
    await expect(field).toHaveValue(link)
    await waitFor(() => expect(field).toHaveFocus())
    await expect(field).toHaveProperty('selectionStart', 0)
    await expect(field).toHaveProperty('selectionEnd', link.length)

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(trigger).toHaveFocus())
  },
}

/**
 * Not in Penpot. In the IFTTT dialog's 進階設定, a browser that won't copy selects the link in its
 * field and says to copy it by hand.
 */
export const IftttCopyFailed: Story = {
  tags: ['not-in-penpot'],
  beforeEach: rejectClipboard,
  play: async ({ canvasElement }) => {
    const body = menuOf(canvasElement)
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: '訂閱本頁' }),
    )
    await userEvent.click(await body.findByRole('menuitem', { name: 'Slack' }))
    const dialog = within(
      await body.findByRole('dialog', { name: '透過 IFTTT 訂閱到 Slack' }),
    )
    await userEvent.click(dialog.getByRole('tab', { name: '進階設定' }))
    await userEvent.click(dialog.getByRole('button', { name: '複製' }))
    const field = dialog.getByRole('textbox', {
      name: '複製這個列表的 RSS URL',
    })
    await waitFor(() => expect(field).toHaveFocus())
    const link = `${FEED_URL}&source=IFTTT_Slack`
    await expect(field).toHaveProperty('selectionEnd', link.length)
    const status = dialog.getByRole('status')
    await expect(status).toHaveTextContent('無法複製，請手動複製。')
    await expect(status).not.toHaveClass('sr-only')
    // The dialog fades in: wait for the button to be visible, not just present.
    await waitFor(() =>
      expect(dialog.getByRole('button', { name: '複製' })).toBeVisible(),
    )
  },
}

/** Plays the page: loading the feed failed, the first 重試 fails again, the second loads it. */
function FailingFeed() {
  const [feed, setFeed] = useState<{
    url?: string
    failed: boolean
    retrying: boolean
  }>({ failed: true, retrying: false })
  const attempts = useRef(0)
  const retry = () => {
    setFeed((prev) => ({ ...prev, retrying: true }))
    const loads = attempts.current++ > 0
    setTimeout(
      () =>
        setFeed(
          loads
            ? { url: FEED_URL, failed: false, retrying: false }
            : { failed: true, retrying: false },
        ),
      50,
    )
  }
  return (
    <SubscribeMenu
      feedUrl={feed.url}
      feedError={
        feed.failed ? { retrying: feed.retrying, onRetry: retry } : undefined
      }
    />
  )
}

/**
 * Not in Penpot. Loading the feed link failed: the menu says so above 重試, which takes the focus,
 * and the three choices that need the link are disabled. A 重試 that fails again is read out; one
 * that loads the link enables them and moves the focus to the first. The IFTTT ones still work,
 * as while loading.
 */
export const Failed: Story = {
  tags: ['not-in-penpot'],
  render: () => <FailingFeed />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = menuOf(canvasElement)
    canvas.getByRole('button', { name: '訂閱本頁' }).focus()
    await userEvent.keyboard('{Enter}')
    const retry = await body.findByRole('menuitem', { name: '重試' })
    await waitFor(() => expect(retry).toHaveFocus())
    await expect(
      body.getByRole('group', { name: '訂閱連結載入失敗。' }),
    ).toContainElement(retry)
    const email = body.getByRole('menuitem', { name: /電子郵件訂閱/ })
    await expect(email).toHaveAttribute('aria-disabled', 'true')
    await expect(email).not.toHaveAttribute('aria-busy', 'true')
    await expect(
      body.getByRole('menuitem', { name: 'LINE' }),
    ).not.toHaveAttribute('aria-disabled')

    // The first 重試 fails again, and says so.
    await userEvent.keyboard('{Enter}')
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent('訂閱連結載入失敗'),
    )
    await expect(retry).toHaveFocus()

    // The second loads the link.
    await userEvent.keyboard('{Enter}')
    await waitFor(() =>
      expect(body.queryByRole('menuitem', { name: '重試' })).toBeNull(),
    )
    const loaded = body.getByRole('menuitem', { name: /電子郵件訂閱/ })
    await waitFor(() => expect(loaded).toHaveFocus())
    await expect(loaded).not.toHaveAttribute('aria-disabled')
    await expect(loaded).toHaveAttribute('href')
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
  },
}

/**
 * Not in Penpot: rumors-site's IFTTT dialog. 快速訂閱 has the tutorial and the ready-made applet
 * for 等你來答; 進階設定 copies this page's feed with the platform's `source`. Esc closes it and
 * focus goes back to 訂閱本頁.
 */
export const Ifttt: Story = {
  tags: ['not-in-penpot'],
  beforeEach: () => {
    const writeText = fn().mockResolvedValue(undefined)
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    return () => {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard)
    }
  },
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole('button', {
      name: '訂閱本頁',
    })
    const body = menuOf(canvasElement)
    await userEvent.click(trigger)
    const group = within(
      await body.findByRole('group', { name: '透過 IFTTT 訂閱到' }),
    )
    await expect(
      group.getAllByRole('menuitem').map((item) => item.textContent),
    ).toEqual(['LINE', 'Telegram', 'Slack'])
    await userEvent.click(group.getByRole('menuitem', { name: 'LINE' }))

    const dialog = within(
      await body.findByRole('dialog', { name: '透過 IFTTT 訂閱到 LINE' }),
    )
    await expect(dialog.getByRole('tab', { name: '快速訂閱' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(
      dialog.getByTitle('教學影片：用 IFTTT 訂閱到 LINE'),
    ).toHaveAttribute(
      'src',
      'https://www.youtube.com/embed/kT7jKzWTxZs?rel=0&modestbranding=1',
    )
    const applet = dialog.getByRole('link', { name: /快速訂閱等你來答/ })
    await expect(applet).toHaveAttribute(
      'href',
      'https://ifttt.com/applets/VrzvihCR-cofacts-rss-line',
    )
    await expect(applet).toHaveAccessibleName(/（另開新分頁）/)

    await userEvent.click(dialog.getByRole('tab', { name: '進階設定' }))
    const feedLink = `${FEED_URL}&source=IFTTT_Line`
    await expect(
      dialog.getByRole('textbox', { name: '複製這個列表的 RSS URL' }),
    ).toHaveValue(feedLink)
    await userEvent.click(dialog.getByRole('button', { name: '複製' }))
    await expect(navigator.clipboard.writeText).toHaveBeenCalledWith(feedLink)
    // The dialog fades in: wait for the button to be visible, not just present.
    await waitFor(() =>
      expect(dialog.getByRole('button', { name: '已複製' })).toBeVisible(),
    )
    await expect(dialog.getByRole('status')).toHaveTextContent('已複製到剪貼簿')

    // The title row stays put; only what is below it scrolls (designer, #227), so ✕ is never
    // scrolled away on a short phone screen.
    const scroller = dialog.getByRole('tablist').closest('.overflow-y-auto')
    await expect(scroller).not.toBeNull()
    await expect(scroller).not.toContainElement(
      dialog.getByRole('button', { name: '關閉' }),
    )
    await expect(scroller).not.toContainElement(
      dialog.getByRole('heading', { name: '透過 IFTTT 訂閱到 LINE' }),
    )

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(trigger).toHaveFocus())
  },
}
