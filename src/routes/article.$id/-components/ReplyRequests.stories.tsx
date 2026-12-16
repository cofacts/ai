import { expect, fn, within } from 'storybook/test'

import { ReplyRequestForm } from './ReplyRequestForm'
import { ReplyRequests } from './ReplyRequests'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const author = (name: string) => ({
  name,
  avatarUrl: null,
  avatarType: null,
  avatarData: null,
})

const form = (
  <ReplyRequestForm
    user={author('查核小幫手')}
    onSubmit={fn(async () => {})}
    onLogin={fn()}
  />
)

const meta = {
  title: 'article/ReplyRequests',
  component: ReplyRequests,
  parameters: {
    penpot: { board: 'MessagePage-1440 / MessagePage-原始訊息' },
    docs: {
      description: {
        component:
          '網友回報補充 in 原始訊息 on /article/:id (Penpot MessagePage-1440, block Comment): the 補充 (Content/MessageListItem), then the form under a dashed line. Not in Penpot: the text when there is no 補充, and the message when a vote fails.',
      },
    },
  },
  args: {
    form,
    replyRequests: [
      {
        id: 'rr1',
        user: author('萬華快樂金城武'),
        reason:
          '中國鐘南山院士強烈指稱新冠病毒是源自美國而非中國，這跟之前一般推論差異很大，想知道其真實性。',
        date: '2026-07-22T08:00:00Z',
        positiveCount: 100,
        negativeCount: 100,
        onVote: fn(),
        onReport: fn(),
      },
      {
        id: 'rr2',
        user: author('查核小幫手'),
        reason: '我在 Google 找到 2020 年的同一段文字，出處是內容農場。',
        date: '2026-07-23T08:00:00Z',
        positiveCount: 3,
        negativeCount: 0,
        isOwn: true,
      },
    ],
  },
} satisfies Meta<typeof ReplyRequests>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const section = canvas.getByRole('region', { name: '網友回報補充' })
    await expect(within(section).getAllByRole('listitem')).toHaveLength(2)
  },
}

/** No 補充 yet, or none a logged-out visitor may see. */
export const Empty: Story = {
  args: { replyRequests: [] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('還沒有網友補充。'),
    ).toBeInTheDocument()
  },
}

/** A vote that failed, e.g. the login expired. */
export const VoteFailed: Story = {
  args: { statusMessage: '沒有成功，請稍後再試。' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('沒有成功，請稍後再試。'),
    ).toHaveAttribute('role', 'status')
  },
}
