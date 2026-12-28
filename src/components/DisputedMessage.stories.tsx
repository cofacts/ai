import { expect, userEvent, within } from 'storybook/test'

import { viewportOptions } from '../../.storybook/viewports'
import { DisputedMessage } from './DisputedMessage'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-11-06T12:00:00+08:00')

/** Penpot's sample copy, plus two paragraphs so it is cut off at 375 and 1440. */
const longText =
  '這幾天會下雨，千萬不要被雨淋到，離雨水遠一點！ 今晚看氣象報告，這次下雨的雲層帶是從中國內陸漂過來的，也就是重慶、湖北一帶過來的，雲層可能會挾帶細菌、病毒過來，請小心心心心心心心心心心心心心心心心心心心心心心心心心心心心心心心心！\n\n轉傳給你關心的人，大家一起注意身體健康，出門記得帶傘，回家先洗手洗臉，避免接觸雨水。\n\n以上消息由氣象專家提供，請大家多多分享，讓更多親朋好友知道。下雨天記得關好門窗，衣服不要晾在外面，以免沾到雨水裡的細菌和病毒；小朋友和長輩的抵抗力比較弱，更要特別小心。'

const meta = {
  title: 'components/DisputedMessage',
  component: DisputedMessage,
  parameters: {
    layout: 'fullscreen',
    penpot: {
      component: 'Content/DisputedMessage',
      mobile: 'Content/DisputedMessage-Mobile',
    },
    viewport: { options: viewportOptions },
  },
  decorators: [
    (Story) => (
      // A page column on the list's grey background: 20px gutters on mobile (Penpot's 335 in
      // 375), 1040 max on desktop.
      <div className="min-h-screen bg-surface-raised p-spacing-20">
        <div className="mx-auto max-w-[1040px]">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    articleType: 'IMAGE',
    text: longText,
    thumbnailUrl: new URL('./__fixtures__/og-image.jpg', import.meta.url).href,
    replyCount: 0,
    replyRequestCount: 23,
    // Fixed, so 「1 天前」 doesn't change with the day the story is opened.
    createdAt: new Date(NOW - DAY - 60_000).toISOString(),
    now: new Date(NOW).toISOString(),
    href: '/article/AVqVwjqQyrCAoOCrjS5G',
  },
} satisfies Meta<typeof DisputedMessage>

export default meta
type Story = StoryObj<typeof meta>

// ── Penpot ──

/**
 * Penpot `State = default`: an image message. The whole card is the link to the message's page,
 * named by the card's whole text. Hovering the card raises it and darkens the 首次回報於 line;
 * keyboard focus rings the card.
 */
export const Default: Story = {
  parameters: { penpot: { variant: { State: 'default' } } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    // The link's name is the card's whole text, starting with 首次回報於.
    const link = canvas.getByRole('link', { name: /^首次回報於 1 天前/ })
    await expect(link).toHaveAttribute('href', args.href)
    // The link is the card, so a click anywhere on it, the thumbnail and the counts included,
    // lands inside the link. The date's title (the full time) shows on hover.
    const time = link.querySelector('time')!
    await expect(time).toHaveAttribute('title')
    const centerHit = (el: Element) => {
      const r = el.getBoundingClientRect()
      return canvasElement.ownerDocument.elementFromPoint(
        r.x + r.width / 2,
        r.y + r.height / 2,
      )
    }
    for (const el of [
      time,
      canvas.getByRole('presentation'),
      ...canvas.getAllByRole('term'),
      ...canvas.getAllByRole('definition'),
    ]) {
      await expect(link.contains(centerHit(el))).toBe(true)
    }
    // Every card starts with 首次回報於, so the message text in the name says which one this is.
    await expect(link).toHaveAccessibleName(/這幾天會下雨，千萬不要被雨淋到/)
    // The counts read label first: 「回應 0」「回報 23」.
    const terms = canvas.getAllByRole('term')
    await expect(terms.map((t) => t.textContent)).toEqual(['回應', '回報'])
    const counts = canvas.getAllByRole('definition')
    await expect(counts.map((d) => d.textContent)).toEqual(['0', '23'])
    // The text beside the image is its transcript, so the image is decorative.
    await expect(canvas.getByRole('presentation')).toHaveAttribute('alt', '')

    // A list card doesn't expand: no 閱讀全文, and the link is the card's only stop.
    await expect(
      canvas.queryByRole('button', { name: /閱讀全文|收合全文/ }),
    ).toBeNull()
    await userEvent.click(canvasElement.ownerDocument.body)
    await userEvent.tab()
    await expect(link).toHaveFocus()
  },
}

/**
 * Penpot `State = read`: a message the user has opened. No white fill, a `border-subtle`
 * outline instead, so it sits back on the grey list next to the unread cards. In the app the
 * link's `:visited` draws it; a story can't visit a link, so this one forces it.
 */
export const Read: Story = {
  parameters: { penpot: { variant: { State: 'read' } } },
  args: { forceRead: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const link = canvas.getByRole('link')
    const list = canvasElement.querySelector('.bg-surface-raised')!
    const stats = canvasElement.querySelector('dl')!
    // The card's fill is the list's grey, and the counts' box turns white against it.
    await expect(getComputedStyle(link).backgroundColor).toBe(
      getComputedStyle(list).backgroundColor,
    )
    await expect(getComputedStyle(stats).backgroundColor).not.toBe(
      getComputedStyle(list).backgroundColor,
    )
  },
}

/** Not in Penpot: an unread and a read card on the list, to compare. */
export const ReadAndUnread: Story = {
  tags: ['not-in-penpot'],
  render: (args) => (
    <div className="flex flex-col gap-spacing-20">
      <DisputedMessage {...args} />
      <DisputedMessage {...args} forceRead />
      <DisputedMessage {...args} articleType="TEXT" thumbnailUrl={null} />
    </div>
  ),
}

/** Penpot's middle card on both boards: the image hidden, a text message. */
export const Text: Story = {
  args: { articleType: 'TEXT', thumbnailUrl: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('img')).toBeNull()
    await expect(canvas.queryByRole('presentation')).toBeNull()
  },
}

// ── Not in Penpot ──

/**
 * Not in Penpot: a video, with the placeholder ArticleCard uses. The text beside it is the AI
 * transcript rumors-api writes when the message comes in.
 */
export const Video: Story = {
  tags: ['not-in-penpot'],
  args: { articleType: 'VIDEO', thumbnailUrl: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('影片')).toBeVisible()
    await expect(canvas.getByText('無法預覽')).toBeVisible()
  },
}

/**
 * Not in Penpot: a video with a thumbnail. The link's name says it's a video, since neither the
 * frame nor the transcript does.
 */
export const VideoWithThumbnail: Story = {
  tags: ['not-in-penpot'],
  args: { articleType: 'VIDEO' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('link')).toHaveAccessibleName(/影片訊息/)
    await expect(canvas.queryByText('無法預覽')).toBeNull()
  },
}

/**
 * Not in Penpot: a video without a transcript. A muted line says what the message is, and
 * names the link in place of the text.
 */
export const VideoWithoutText: Story = {
  tags: ['not-in-penpot'],
  args: { articleType: 'VIDEO', thumbnailUrl: null, text: '' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('link')).toHaveAccessibleName(
      /這則是影片訊息，點開查看原始影片/,
    )
  },
}

/** Not in Penpot: an audio message. Its placeholder has no 無法預覽. */
export const Audio: Story = {
  tags: ['not-in-penpot'],
  args: { articleType: 'AUDIO' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('語音訊息')).toBeVisible()
    await expect(canvas.queryByText('無法預覽')).toBeNull()
  },
}

/** Not in Penpot: an image whose thumbnail fails to load gives way to the placeholder. */
export const BrokenThumbnail: Story = {
  tags: ['not-in-penpot'],
  args: { thumbnailUrl: '/__missing__/thumbnail.jpg' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText('無法預覽')).toBeVisible()
    await expect(canvas.queryByRole('presentation')).toBeNull()
  },
}

/** Not in Penpot: a text that fits shows whole, with no … at the end. */
export const ShortText: Story = {
  tags: ['not-in-penpot'],
  args: {
    articleType: 'TEXT',
    thumbnailUrl: null,
    text: '這幾天會下雨，千萬不要被雨淋到！',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const p = await canvas.findByText(/千萬不要被雨淋到/)
    await expect(p.scrollHeight).toBeLessThanOrEqual(p.clientHeight + 1)
  },
}

/**
 * Not in Penpot: counts in the thousands. Penpot's columns are 46px wide, which fits two
 * digits; here they grow with the number.
 */
export const LargeCounts: Story = {
  tags: ['not-in-penpot'],
  args: { replyCount: 128, replyRequestCount: 12345 },
}

/** Not in Penpot: reported more than two days ago reads as a date, as in Penpot's sample. */
export const OlderThanTwoDays: Story = {
  tags: ['not-in-penpot'],
  args: { createdAt: new Date(NOW - 10 * DAY).toISOString() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('link')).toHaveAccessibleName(
      /^首次回報於 10月27日/,
    )
  },
}
