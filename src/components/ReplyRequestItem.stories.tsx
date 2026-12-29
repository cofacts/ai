import { expect, fn, userEvent, within } from 'storybook/test'

import { ReplyRequestItem } from './ReplyRequestItem'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'components/ReplyRequestItem',
  component: ReplyRequestItem,
  parameters: {
    penpot: { component: 'Content/MessageListItem' },
    docs: {
      description: {
        component:
          'One 網友補充 (Penpot Content/MessageListItem): avatar, name, date, the reason, and Feedback/ReactionGroup with 檢舉. Used in 原始訊息 on /article/:id and on a user page’s comments tab. Not in Penpot: 「你的補充」 on the viewer’s own, whose votes are disabled as on rumors-site.',
      },
    },
  },
  args: {
    user: {
      name: '萬華快樂金城武',
      avatarUrl: null,
      avatarType: null,
      avatarData: null,
    },
    reason:
      '中國鐘南山院士強烈指稱新冠病毒是源自美國而非中國，這跟之前一般推論差異很大，想知道其真實性。',
    date: '2026-07-22T08:00:00Z',
    positiveCount: 100,
    negativeCount: 100,
    ownVote: null,
    onVote: fn(),
    onReport: fn(),
  },
} satisfies Meta<typeof ReplyRequestItem>

export default meta
type Story = StoryObj<typeof meta>

/** Someone else's 補充: vote and report. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('article', { name: '萬華快樂金城武的補充' }),
    ).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: '有幫助 100' }))
    await expect(args.onVote).toHaveBeenCalledWith('UPVOTE')
    await userEvent.click(canvas.getByRole('button', { name: '檢舉這則補充' }))
    await expect(args.onReport).toHaveBeenCalled()
  },
}

/** The viewer voted 有幫助: pressing it again takes the vote back. */
export const Upvoted: Story = {
  args: { ownVote: 'UPVOTE', positiveCount: 101 },
  play: async ({ canvasElement, args }) => {
    const up = within(canvasElement).getByRole('button', { name: '有幫助 101' })
    await expect(up).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(up)
    await expect(args.onVote).toHaveBeenCalledWith('NEUTRAL')
  },
}

/** The viewer's own 補充: marked, no votes, no 檢舉. */
export const Own: Story = {
  args: { isOwn: true, onReport: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('你的補充')).toBeInTheDocument()
    await expect(
      canvas.getByRole('button', { name: '有幫助 100' }),
    ).toBeDisabled()
    await expect(
      canvas.queryByRole('button', { name: '檢舉這則補充' }),
    ).not.toBeInTheDocument()
  },
}

/** No author from rumors-api, and a long reason with line breaks and a link. */
export const UnknownAuthor: Story = {
  args: {
    user: null,
    reason:
      '我搜尋了臉書和 Google，這段文字最早出現在 2020 年的內容農場。\n\n原文的「美國軍人運動會」段落與當時新聞不符，附上連結：https://example.com/news',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('article', { name: '某位網友的補充' }),
    ).toBeInTheDocument()
    // URLs are links, marked as user content.
    await expect(
      canvas.getByRole('link', { name: 'https://example.com/news' }),
    ).toHaveAttribute('rel', 'ugc nofollow noopener noreferrer')
  },
}
