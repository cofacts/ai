import { expect, within } from 'storybook/test'

import { RelatedArticles } from './RelatedArticles'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

/** Penpot's sample copy. */
const sampleText =
  '整整9000針，這簡直是奇跡！2008年，美國著名運動員戴維全身癱瘓，求助中國一名老中醫，經過一年的針灸治療，竟然奇跡般地站了起來。'

const meta = {
  title: 'article/RelatedArticles',
  component: RelatedArticles,
  parameters: {
    docs: {
      description: {
        component:
          'Drawn in the right column of Penpot **MessagePage-1440** (the 「搭配訊息」 boards and 「相似可疑訊息」), not as a library component. On mobile, MessagePage-原始訊息 has no such section; the page puts the cards after AI 自動分析.',
      },
    },
  },
  decorators: [
    (Story) => (
      // Penpot's right column is 298px wide.
      <div className="w-[338px] bg-surface-raised p-spacing-20">
        <Story />
      </div>
    ),
  ],
  args: {
    title: '相似可疑訊息',
    emptyText: '找不到相似的訊息。',
    articles: [
      {
        id: 'a1',
        text: sampleText,
        articleType: 'TEXT',
        replyRequestCount: 999,
        replyCount: 999,
      },
      {
        id: 'a2',
        text: '今日起街上已有人在發精美鑰匙扣，那是追踪器，請不要帶回家。',
        articleType: 'IMAGE',
        thumbnailUrl: new URL(
          '../../../components/__fixtures__/og-image.jpg',
          import.meta.url,
        ).href,
        replyRequestCount: 12,
        replyCount: 1,
      },
      {
        id: 'a3',
        text: sampleText,
        articleType: 'TEXT',
        replyRequestCount: 3,
        replyCount: 0,
      },
    ],
  },
} satisfies Meta<typeof RelatedArticles>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Penpot's 相似可疑訊息: the start of each message, or its picture, with how
 * often it was reported and answered. Each one links to its page.
 */
export const Similar: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('heading', { name: '相似可疑訊息' }),
    ).toBeVisible()
    const links = canvas.getAllByRole('link')
    await expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/article/a1',
      '/article/a2',
      '/article/a3',
    ])
    await expect(
      canvas.getByRole('img', { name: /^圖片訊息：今日起街上/ }),
    ).toBeVisible()
    await expect(links[2]).toHaveTextContent('被回報 3 次｜有 0 則查核回應')
  },
}

/** Penpot's 搭配訊息: a 訊息組合 and when it was last sent. */
export const Cooccurrence: Story = {
  args: {
    title: '2人回報以下訊息組合變體',
    articles: [
      {
        id: 'a1',
        text: sampleText,
        articleType: 'TEXT',
        replyRequestCount: 999,
        replyCount: 999,
      },
    ],
    footer: '最後回報於 12月3日',
  },
}

/** Not in Penpot: rumors-site says so when nothing is similar. */
export const Empty: Story = {
  tags: ['not-in-penpot'],
  args: { articles: [] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('找不到相似的訊息。'),
    ).toBeVisible()
  },
}

/** A video and a voice message without text, and an image that failed to load. */
export const MediaWithoutText: Story = {
  tags: ['not-in-penpot'],
  args: {
    articles: [
      {
        id: 'v1',
        text: '',
        articleType: 'VIDEO',
        replyRequestCount: 2,
        replyCount: 0,
      },
      {
        id: 'au1',
        text: '',
        articleType: 'AUDIO',
        replyRequestCount: 1,
        replyCount: 0,
      },
      {
        id: 'i1',
        text: '',
        articleType: 'IMAGE',
        thumbnailUrl: null,
        replyRequestCount: 1,
        replyCount: 0,
      },
    ],
  },
}
