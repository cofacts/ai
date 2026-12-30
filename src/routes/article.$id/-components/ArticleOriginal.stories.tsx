import { expect, fn, spyOn, within } from 'storybook/test'

import { viewportOptions } from '../../../../.storybook/viewports'
import { ArticleOriginal } from './ArticleOriginal'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

// A 1×1 PNG, so the stories don't depend on a signed rumors-api URL.
const IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAwMB/0tP3VEAAAAASUVORK5CYII='

/** A 4 × 3 sheet of numbered frames, in the size rumors-api makes. */
function spriteSheet(width: number, height: number) {
  const w = width / 4
  const h = height / 3
  const frames = Array.from({ length: 12 }, (_, i) => {
    const x = (i % 4) * w
    const y = Math.floor(i / 4) * h
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="hsl(${i * 30} 40% 40%)"/><text x="${x + w / 2}" y="${y + h / 2}" fill="white" font-size="60" text-anchor="middle" dominant-baseline="central">${i + 1}</text>`
  }).join('')
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${frames}</svg>`)}`
}

const frames = (grid: HTMLElement) => grid.querySelectorAll('span')
const columnCount = (grid: HTMLElement) =>
  getComputedStyle(grid).gridTemplateColumns.split(' ').length

const LANDSCAPE_SHEET = spriteSheet(1280, 540)
const LANDSCAPE = { width: 1920, height: 1080 }
const PORTRAIT_SHEET = spriteSheet(652, 870)
const PORTRAIT = { width: 1080, height: 1920 }
const POSTER = spriteSheet(426, 240)

const HYPERLINKS = [
  {
    url: 'https://example.com/news?id=1',
    title: '衛福部：喝溫開水無法預防新冠肺炎',
    summary:
      '網傳「喝溫開水可以預防新冠肺炎」的訊息並非衛福部公告，請民眾勿轉傳。',
    topImageUrl: null,
  },
]

const meta = {
  title: 'article/ArticleOriginal',
  component: ArticleOriginal,
  parameters: {
    penpot: { board: 'MessagePage-1440 / MessagePage-原始訊息' },
    viewport: { options: viewportOptions },
    docs: {
      description: {
        component:
          '原始訊息 on /article/:id (Penpot MessagePage-1440, MessagePage-原始訊息): the Base/Flag with the report count, 首次回報 (right of the Flag on desktop, under it on mobile), the reported message and its attachment. Not in Penpot: a video’s 12 frames, and the login prompt for the video or audio a logged-out visitor cannot open.',
      },
    },
  },
  decorators: [
    (Story) => (
      // The page's card: the Flag hangs from its edge.
      <div className="rounded-radius-10 bg-surface-base p-spacing-20 md:p-spacing-32">
        <Story />
      </div>
    ),
  ],
  args: {
    text: '衛福部公告：明天起喝溫開水可以預防新冠肺炎，詳見 https://example.com/news?id=1。請轉發給家人！',
    articleType: 'TEXT',
    replyRequestCount: 12,
    createdAt: '2026-11-16T17:30:00Z',
    onLogin: fn(),
  },
} satisfies Meta<typeof ArticleOriginal>

export default meta
type Story = StoryObj<typeof meta>

/** A text message: its URLs are links, marked as user content. */
export const Text: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByText('有 12 人想知道以下訊息的真實性'),
    ).toBeInTheDocument()
    await expect(canvas.getByText(/^首次回報於/)).toBeInTheDocument()
    const link = canvas.getByRole('link', {
      name: 'https://example.com/news?id=1',
    })
    await expect(link).toHaveAttribute(
      'rel',
      'ugc nofollow noopener noreferrer',
    )
    await expect(link).toHaveAttribute('target', '_blank')
  },
}

/**
 * rumors-api resolved the message's URL: a Content/LinkCard under the text.
 * The card is user content too, so its link is `ugc nofollow`.
 */
export const TextWithHyperlink: Story = {
  args: {
    hyperlinks: HYPERLINKS,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const card = canvas.getByRole('link', {
      name: /衛福部：喝溫開水無法預防新冠肺炎/,
    })
    await expect(card).toHaveAttribute(
      'rel',
      'noopener noreferrer ugc nofollow',
    )
    await expect(card).toHaveAttribute('target', '_blank')
  },
}

/** A media message shows no preview cards, as on rumors-site. */
export const ImageWithHyperlink: Story = {
  args: {
    articleType: 'IMAGE',
    attachmentUrl: IMAGE,
    hyperlinks: HYPERLINKS,
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByText('衛福部：喝溫開水無法預防新冠肺炎'),
    ).not.toBeInTheDocument()
  },
}

export const EmptyText: Story = {
  args: { text: '' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('這則訊息沒有文字內容。'),
    ).toBeInTheDocument()
  },
}

/** Logged in: the preview links to the original image. */
export const Image: Story = {
  args: {
    articleType: 'IMAGE',
    attachmentUrl: IMAGE,
    originalAttachmentUrl: IMAGE,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('link', { name: '開啟原始圖片（另開新視窗）' }),
    ).toHaveAttribute('href', IMAGE)
  },
}

/** Logged out: the preview only, with no link. */
export const ImageLoggedOut: Story = {
  args: { articleType: 'IMAGE', attachmentUrl: IMAGE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('img', { name: '訊息中的圖片' }),
    ).toBeVisible()
    await expect(canvas.queryByRole('link')).toBeNull()
  },
}

/**
 * Logged out: the video's 12 frames. Pressing them, with the mouse or the keyboard, says that
 * playing needs a login.
 */
export const VideoLoggedOut: Story = {
  args: {
    articleType: 'VIDEO',
    attachmentUrl: LANDSCAPE_SHEET,
    attachmentMetadata: LANDSCAPE,
  },
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement)
    const grid = await canvas.findByRole('button', {
      name: '影片畫面總覽，共 12 格',
    })
    await expect(frames(grid)).toHaveLength(12)
    await expect(canvas.queryByText('登入後查看影片內容')).toBeNull()

    // Replaced, as a real alert blocks the page until it is closed.
    const alert = spyOn(window, 'alert').mockImplementation(() => {})
    await userEvent.click(grid)
    grid.focus()
    await userEvent.keyboard('{Enter}')
    await expect(alert.mock.calls).toEqual([
      ['登入後即可播放完整影片'],
      ['登入後即可播放完整影片'],
    ])
    alert.mockRestore()
  },
}

/** On a phone, a landscape video has 2 columns. */
export const VideoLoggedOutMobile: Story = {
  args: {
    articleType: 'VIDEO',
    attachmentUrl: LANDSCAPE_SHEET,
    attachmentMetadata: LANDSCAPE,
  },
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
  play: async ({ canvasElement }) => {
    const grid = await within(canvasElement).findByRole('button', {
      name: '影片畫面總覽，共 12 格',
    })
    await expect(columnCount(grid)).toBe(2)
  },
}

/** On a phone, a portrait video keeps 4 columns. */
export const VideoPortraitLoggedOutMobile: Story = {
  args: {
    articleType: 'VIDEO',
    attachmentUrl: PORTRAIT_SHEET,
    attachmentMetadata: PORTRAIT,
  },
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
  play: async ({ canvasElement }) => {
    const grid = await within(canvasElement).findByRole('button', {
      name: '影片畫面總覽，共 12 格',
    })
    await expect(columnCount(grid)).toBe(4)
  },
}

/** On desktop, a portrait video has 6 columns. Its frames get no larger than in the sheet. */
export const VideoPortraitLoggedOut: Story = {
  args: {
    articleType: 'VIDEO',
    attachmentUrl: PORTRAIT_SHEET,
    attachmentMetadata: PORTRAIT,
  },
  globals: { viewport: { value: 'penpotDesktop', isRotated: false } },
  play: async ({ canvasElement }) => {
    const grid = await within(canvasElement).findByRole('button', {
      name: '影片畫面總覽，共 12 格',
    })
    await expect(columnCount(grid)).toBe(6)
    const frame = frames(grid)[0]?.getBoundingClientRect()
    await expect(frame?.width).toBeCloseTo(163, 0)
    await expect(frame?.height).toBeCloseTo(290, 0)
    // Each frame shows its own part of the sheet.
    const parts = [...frames(grid)].map((span) => getComputedStyle(span))
    await expect(
      parts.every((part) => part.backgroundImage.includes('image/svg+xml')),
    ).toBe(true)
    await expect(
      new Set(parts.map((part) => part.backgroundPosition)).size,
    ).toBe(12)
  },
}

/** A square video is laid out as a portrait one. */
export const VideoSquareLoggedOut: Story = {
  args: {
    articleType: 'VIDEO',
    attachmentUrl: spriteSheet(1160, 870),
    attachmentMetadata: { width: 720, height: 720 },
  },
  globals: { viewport: { value: 'penpotDesktop', isRotated: false } },
  play: async ({ canvasElement }) => {
    const grid = await within(canvasElement).findByRole('button', {
      name: '影片畫面總覽，共 12 格',
    })
    await expect(columnCount(grid)).toBe(6)
  },
}

/** rumors-api has not read the video's size: the sheet shows as one image. */
export const VideoSizeUnknownMobile: Story = {
  args: {
    articleType: 'VIDEO',
    attachmentUrl: LANDSCAPE_SHEET,
    attachmentMetadata: null,
  },
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
  play: async ({ canvasElement }) => {
    const grid = await within(canvasElement).findByRole('button', {
      name: '影片畫面總覽，共 12 格',
    })
    await expect(frames(grid)).toHaveLength(0)
    await expect(grid.querySelector('img')).toBeVisible()
  },
}

/** Logged in: the player on its own row, which loads nothing until played, and the frames under it. */
export const Video: Story = {
  args: {
    articleType: 'VIDEO',
    attachmentUrl: LANDSCAPE_SHEET,
    thumbnailUrl: POSTER,
    attachmentMetadata: LANDSCAPE,
    originalAttachmentUrl: 'https://example.com/video/original?signature=1',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const player = canvas.getByLabelText('訊息中的影片')
    await expect(player).toHaveAttribute('preload', 'none')
    await expect(player).toHaveAttribute('poster', POSTER)
    await expect(
      frames(canvas.getByRole('img', { name: '影片畫面總覽，共 12 格' })),
    ).toHaveLength(12)
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}

/** rumors-api has its video variants switched off: PREVIEW and THUMBNAIL are the original file. */
export const VideoVariantsOff: Story = {
  args: {
    articleType: 'VIDEO',
    attachmentUrl: 'https://example.com/video/original?signature=1',
    thumbnailUrl: 'https://example.com/video/original?signature=2',
    originalAttachmentUrl: 'https://example.com/video/original?signature=3',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const player = canvas.getByLabelText('訊息中的影片')
    await expect(player).toHaveAttribute('preload', 'metadata')
    await expect(player).not.toHaveAttribute('poster')
    await expect(canvas.queryByRole('img')).toBeNull()
  },
}

/**
 * Variants switched off, right after a logout: the cached PREVIEW is still the original file,
 * which must not load.
 */
export const VideoVariantsOffLoggedOut: Story = {
  args: {
    articleType: 'VIDEO',
    attachmentUrl: 'https://example.com/video/original?signature=1',
    thumbnailUrl: 'https://example.com/video/original?signature=2',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('登入後查看影片內容')).toBeInTheDocument()
    await expect(canvas.queryByRole('img')).toBeNull()
  },
}

/** The sheet fails to load: the same login prompt as without one. */
export const VideoPreviewFailed: Story = {
  args: {
    articleType: 'VIDEO',
    attachmentUrl: 'data:image/png;base64,broken',
    attachmentMetadata: LANDSCAPE,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      await canvas.findByText('登入後查看影片內容'),
    ).toBeInTheDocument()
  },
}

/** Logged out, no frames yet: rumors-api gives no file, so the visitor is asked to log in. */
export const VideoLoggedOutNoPreview: Story = {
  args: { articleType: 'VIDEO' },
  play: async ({ canvasElement, args, userEvent }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('登入後查看影片內容')).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: '登入' }))
    await expect(args.onLogin).toHaveBeenCalled()
  },
}

export const AudioLoggedOut: Story = {
  args: { articleType: 'AUDIO' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('登入後查看聲音內容'),
    ).toBeInTheDocument()
  },
}
