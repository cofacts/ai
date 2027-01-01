import { expect, within } from 'storybook/test'

import { ArticleActions } from './ArticleActions'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'article/ArticleActions',
  component: ArticleActions,
  tags: ['not-in-penpot'],
  parameters: {
    docs: {
      description: {
        component:
          '**Not in Penpot.** 我要回應此訊息 for the message, under its card and right above the replies on /article/:id. The designer settled the place on cofacts/ai#241.',
      },
    },
  },
  args: {
    replyHref: '/article/a1/reply/new',
  },
} satisfies Meta<typeof ArticleActions>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('link', { name: '我要回應此訊息' }),
    ).toHaveAttribute('href', '/article/a1/reply/new')
  },
}
