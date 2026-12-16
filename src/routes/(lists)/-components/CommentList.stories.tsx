import { expect, fn, userEvent, within } from 'storybook/test'

import { CommentList } from './CommentList'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const withReason = {
  id: 'c1',
  reason:
    '中國鐘南山院士強烈指稱新冠病毒是源自美國而非中國，這跟之前一般推論差異很大，想知道其真實性。',
  date: '2026-07-22T08:00:00Z',
  positiveCount: 12,
  negativeCount: 1,
  article: {
    id: 'a1',
    articleType: 'TEXT' as const,
    text: '鐘南山院士：新冠病毒源自美國，軍人運動會時帶進武漢。請轉發給更多人知道！',
    replyRequestCount: 8,
    replyCount: 3,
    createdAt: '2026-07-20T08:00:00Z',
  },
}

const withoutReason = {
  id: 'c2',
  reason: '',
  date: '2026-07-21T08:00:00Z',
  positiveCount: 0,
  negativeCount: 0,
  article: {
    id: 'a2',
    articleType: 'TEXT' as const,
    text: '今日起街上已有人在發精美鑰匙扣，那是追踪器，請不要帶回家。',
    replyRequestCount: 1,
    replyCount: 0,
    createdAt: '2026-07-21T08:00:00Z',
  },
}

const meta = {
  title: 'lists/CommentList',
  component: CommentList,
  parameters: {
    docs: {
      description: {
        component:
          "The 回報補充 tab of a user page (/user/:slug and /user?id=): each message the user reported, with what they wrote under a dashed line in the same card. The votes show their counts and can't be pressed here.",
      },
    },
  },
  decorators: [
    (Story) => (
      // The user page's column on its grey background.
      <div className="min-h-screen bg-surface-raised p-spacing-20">
        <div className="mx-auto max-w-[1040px]">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    items: [withReason, withoutReason],
    filtered: false,
    user: {
      name: '萬華快樂金城武',
      avatarUrl: null,
      avatarType: null,
      avatarData: null,
    },
    totalCount: 2,
    now: '2026-07-24T08:00:00Z',
    hasMore: false,
    loadingMore: false,
    onLoadMore: fn(),
  },
} satisfies Meta<typeof CommentList>

export default meta
type Story = StoryObj<typeof meta>

/** All loaded: each message links to its page, and the votes are disabled. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const list = canvas.getByRole('region', { name: '回報補充列表' })
    const items = within(list).getAllByRole('listitem')
    await expect(items).toHaveLength(2)
    // Whether someone has replied to the message since; nothing for 0.
    await expect(items[0]).toHaveTextContent('3 則回應')
    await expect(items[1]).not.toHaveTextContent('則回應')
    await expect(
      canvas.getByRole('button', { name: '有幫助 12' }),
    ).toBeDisabled()
    await expect(
      canvas.queryByRole('button', { name: '查看更多' }),
    ).not.toBeInTheDocument()
  },
}

/** Reported without writing anything: the message alone, with its bottom corners rounded. */
export const WithoutReason: Story = {
  args: { items: [withoutReason], totalCount: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getAllByRole('listitem')).toHaveLength(1)
    await expect(
      canvas.queryByRole('article', { name: '萬華快樂金城武的補充' }),
    ).not.toBeInTheDocument()
  },
}

/** More to load. Screen readers hear how many there are and how many are shown. */
export const HasMore: Story = {
  args: { totalCount: 40, hasMore: true },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: '查看更多' }),
    )
    await expect(args.onLoadMore).toHaveBeenCalledOnce()
  },
}

/** The next page is on its way: the button says so and can't be pressed again. */
export const LoadingMore: Story = {
  args: { totalCount: 40, hasMore: true, loadingMore: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: '載入中…' }),
    ).toBeDisabled()
  },
}

/** The user never reported a message. */
export const Empty: Story = {
  args: { items: [], totalCount: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('還沒有回報補充。')).toBeInTheDocument()
    await expect(canvas.queryByRole('list')).not.toBeInTheDocument()
  },
}

/** 時間 is set and nothing falls in the range. */
export const EmptyTimeRange: Story = {
  args: { items: [], totalCount: 0, filtered: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('這段時間沒有回報補充。'),
    ).toBeInTheDocument()
  },
}
