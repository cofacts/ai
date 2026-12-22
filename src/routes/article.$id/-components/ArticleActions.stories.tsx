import { expect, fn, userEvent, within } from 'storybook/test'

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
          '**Not in Penpot.** 回應此訊息, 分享 and 檢舉 for the message, under the 補充 and right above the replies on /article/:id, ported from rumors-site so the new site loses nothing. To discuss with the designer: where they go, or whether to drop them.',
      },
    },
  },
  args: {
    replyHref: '/article/a1/reply/new',
    onShare: fn(),
    onReport: fn(),
  },
} satisfies Meta<typeof ArticleActions>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('link', { name: '回應此訊息' }),
    ).toHaveAttribute('href', '/article/a1/reply/new')
    await userEvent.click(canvas.getByRole('button', { name: '分享' }))
    await expect(args.onShare).toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: '檢舉這則訊息' }))
    await expect(args.onReport).toHaveBeenCalled()
  },
}

/** Logged out, or the viewer's own message: no 檢舉. After 分享, the result is announced. */
export const ShareOnly: Story = {
  args: { onReport: undefined, statusMessage: '已複製這則訊息的連結。' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.queryByRole('button', { name: '檢舉這則訊息' }),
    ).not.toBeInTheDocument()
    await expect(canvas.getByRole('status')).toHaveTextContent('已複製')
  },
}
