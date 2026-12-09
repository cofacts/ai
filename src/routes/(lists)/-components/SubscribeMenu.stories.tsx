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
  args: { feedUrl: FEED_URL, onOpenChange: fn() },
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
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const body = menuOf(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: '訂閱本頁' }))
    const email = await body.findByRole('menuitem', { name: /電子郵件訂閱/ })
    // The page loads the feed link only once the menu opens.
    await waitFor(() => expect(args.onOpenChange).toHaveBeenCalledWith(true))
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
    await expect(
      await body.findByRole('menuitem', { name: '已複製到剪貼簿！' }),
    ).toBeVisible()
    await expect(canvas.getByRole('status')).toHaveTextContent('已複製到剪貼簿')

    // Closing forgets the copy, so the next opening offers it again.
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull())
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
  },
}

/** Not in Penpot. The feed link is still loading: the choices are there but disabled. */
export const Loading: Story = {
  tags: ['not-in-penpot'],
  args: { feedUrl: undefined },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: '訂閱本頁' }),
    )
    const body = menuOf(canvasElement)
    for (const item of await body.findAllByRole('menuitem')) {
      await expect(item).toHaveAttribute('aria-disabled', 'true')
    }
  },
}
