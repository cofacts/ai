import { expect, within } from 'storybook/test'

import { ReplySubmittedNotice } from './ReplySubmittedNotice'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'article/ReplySubmittedNotice',
  component: ReplySubmittedNotice,
  tags: ['not-in-penpot'],
  parameters: {
    docs: {
      description: {
        component:
          "**Not in Penpot.** Above 查核回應 on /article/:id, right after the user sends a reply from /article/:id/reply/new (rumors-site's snackbar). To discuss with the designer.",
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="bg-surface-raised p-spacing-20">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ReplySubmittedNotice>

export default meta

export const Default: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('已經送出回應。'),
    ).toHaveFocus()
  },
}
