import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, mocked, userEvent, waitFor, within } from 'storybook/test'

import { ReplyVotes } from './ReplyVotes'
import type { Meta, StoryObj } from '@storybook/tanstack-react'
import type { CofactsUser } from '@/lib/auth'
import { AuthProvider } from '@/lib/auth'
import {
  listReplyFeedbacks,
  voteOnReply,
} from '@/server/replyFeedback.functions'

const viewer = { id: 'viewer', name: 'Jack5566' } as CofactsUser

const reply = {
  id: 'r1',
  replyType: 'RUMOR' as const,
  author: {
    name: '萬華快樂金城武',
    avatarUrl: null,
    avatarType: null,
    avatarData: null,
  },
  text: '查無此發言。',
  createdAt: '2026-07-22T08:00:00Z',
  citationCount: 0,
  positiveCount: 3,
  negativeCount: 0,
  ownVote: null,
  authorId: 'author',
}

const meta = {
  title: 'components/ReplyVotes',
  component: ReplyVotes,
  parameters: {
    docs: {
      description: {
        component:
          'ReplyFeedback wired to rumors-api for one reply: saves votes and loads the reasons when 看理由 opens.',
      },
    },
  },
  decorators: [
    (Story, { parameters }) => (
      // A new cache for each story, so one story's vote does not show in the next.
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider serverLoadedUser={parameters.user as CofactsUser | null}>
          <Story />
        </AuthProvider>
      </QueryClientProvider>
    ),
  ],
  args: { articleId: 'a1', reply },
  beforeEach: () => {
    mocked(voteOnReply).mockResolvedValue({
      positiveCount: 4,
      negativeCount: 0,
      ownVote: 'UPVOTE',
    })
    mocked(listReplyFeedbacks).mockResolvedValue([
      {
        id: 'f1',
        vote: 'UPVOTE',
        comment: '附了出處。',
        createdAt: '2026-07-23T08:00:00Z',
        userId: 'other',
        user: {
          name: '熱心網友',
          avatarUrl: null,
          avatarType: null,
          avatarData: null,
        },
      },
    ])
  },
} satisfies Meta<typeof ReplyVotes>

export default meta
type Story = StoryObj<typeof meta>

/** Logged in: the saved vote's counts show, and 看理由 loads the reasons. */
export const LoggedIn: Story = {
  parameters: { user: viewer },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // The vote form and the reasons are in portals, outside the canvas.
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole('button', { name: '有幫助 3' }))
    await userEvent.click(await body.findByRole('button', { name: '送出' }))
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: '有幫助 4' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    )
    await expect(voteOnReply).toHaveBeenCalledWith({
      data: {
        articleId: 'a1',
        replyId: 'r1',
        vote: 'UPVOTE',
        comment: '',
      },
    })

    await userEvent.click(canvas.getByRole('button', { name: '看理由' }))
    await expect(await body.findByText('附了出處。')).toBeVisible()
  },
}

/** A vote opens the login instead of saving. */
export const LoggedOut: Story = {
  parameters: { user: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole('button', { name: '有幫助 3' }))
    const dialog = await body.findByRole('dialog')
    // It fades in.
    await waitFor(() => expect(dialog).toBeVisible())
    await expect(voteOnReply).not.toHaveBeenCalled()
  },
}

/** You can't vote on a reply you added yourself. */
export const OwnReply: Story = {
  parameters: { user: viewer },
  args: { reply: { ...reply, authorId: viewer.id } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: '有幫助 3' }),
    ).toBeDisabled()
  },
}
