import { expect, fn, userEvent, within } from 'storybook/test'

import { ReplyList } from './ReplyList'
import type { ReplyListItem } from './ReplyList'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const reply = (id: string, text: string) => ({
  id,
  replyType: 'RUMOR' as const,
  author: {
    name: '萬華快樂金城武',
    avatarUrl: null,
    avatarType: null,
    avatarData: null,
  },
  text,
  createdAt: '2026-07-22T08:00:00Z',
  citationCount: 0,
  positiveCount: 3,
  negativeCount: 0,
  ownVote: null,
  authorId: 'u1',
})

const item: ReplyListItem = {
  id: 'a1',
  articleType: 'TEXT',
  text: '鐘南山院士：新冠病毒源自美國，請轉發給更多人知道！',
  replyRequestCount: 8,
  createdAt: '2026-07-20T08:00:00Z',
  replies: [
    reply('r1', '查無此發言。'),
    reply('r2', '世界衛生組織沒有這樣的結論。'),
  ],
}

const meta = {
  title: 'lists/ReplyList',
  component: ReplyList,
  parameters: {
    docs: {
      description: {
        component:
          'Messages with their fact-check replies, and 查看更多. The route fills each reply’s votes through `renderFeedback`.',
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
    items: [item],
    totalCount: 1,
    now: '2026-07-24T08:00:00Z',
    hasMore: false,
    loadingMore: false,
    onLoadMore: fn(),
    renderFeedback: fn((_articleId: string, r: { id: string }) => (
      <span>votes of {r.id}</span>
    )),
  },
} satisfies Meta<typeof ReplyList>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('region', { name: '訊息列表' }),
    ).toBeInTheDocument()
    await expect(canvas.getByText('votes of r1')).toBeVisible()
    await expect(canvas.getByText('votes of r2')).toBeVisible()
  },
}

/** /search counts replies, not messages. */
export const Replies: Story = {
  args: { unit: 'reply', totalCount: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('region', { name: '回應列表' }),
    ).toHaveTextContent('共 2 則回應')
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
    await expect(
      within(canvasElement).getByText('沒有符合條件的訊息。'),
    ).toBeVisible()
  },
}

export const EmptyReplies: Story = {
  args: { unit: 'reply', items: [], totalCount: 0 },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('沒有符合條件的回應。'),
    ).toBeVisible()
  },
}

/** A user page whose user has replied to nothing. */
export const EmptyText: Story = {
  args: { items: [], totalCount: 0, emptyText: '還沒有查核回應。' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('還沒有查核回應。')).toBeVisible()
    await expect(canvas.queryByText('沒有符合條件的訊息。')).toBeNull()
  },
}
