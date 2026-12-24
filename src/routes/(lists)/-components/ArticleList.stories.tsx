import { expect, fn, userEvent, within } from 'storybook/test'

import { ArticleList } from './ArticleList'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const message = (id: string, text: string) => ({
  id,
  articleType: 'TEXT' as const,
  text,
  replyCount: 1,
  replyRequestCount: 8,
  createdAt: '2026-07-20T08:00:00Z',
})

const meta = {
  title: 'lists/ArticleList',
  component: ArticleList,
  parameters: {
    docs: {
      description: {
        component: 'The messages of a list page, and 查看更多.',
      },
    },
  },
  decorators: [
    (Story) => (
      // The list pages' column on their grey background.
      <div className="min-h-screen bg-surface-raised p-spacing-20">
        <div className="mx-auto max-w-[1040px]">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    items: [
      message('a1', '鐘南山院士：新冠病毒源自美國，請轉發給更多人知道！'),
      message('a2', '今日起街上已有人在發精美鑰匙扣，那是追踪器。'),
    ],
    totalCount: 2,
    now: '2026-07-24T08:00:00Z',
    hasMore: false,
    loadingMore: false,
    onLoadMore: fn(),
  },
} satisfies Meta<typeof ArticleList>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const list = canvas.getByRole('region', { name: '訊息列表' })
    await expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    await expect(canvas.queryByRole('button', { name: '查看更多' })).toBeNull()
  },
}

export const HasMore: Story = {
  args: { totalCount: 40, hasMore: true },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: '查看更多' }),
    )
    await expect(args.onLoadMore).toHaveBeenCalledOnce()
  },
}

export const LoadingMore: Story = {
  args: { totalCount: 40, hasMore: true, loadingMore: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: '載入中…' }),
    ).toBeDisabled()
  },
}

export const Empty: Story = {
  args: { items: [], totalCount: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('沒有符合條件的訊息。')).toBeVisible()
    await expect(canvas.queryByRole('list')).toBeNull()
  },
}
