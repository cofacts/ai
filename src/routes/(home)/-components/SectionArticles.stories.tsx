import { expect, fn, userEvent } from 'storybook/test'

import { withHomePage } from '../-storyDecorator'
import { SectionArticles } from './SectionArticles'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'home/SectionArticles',
  component: SectionArticles,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The messages reported most, in a box that scrolls.',
      },
    },
  },
  decorators: [withHomePage],
  args: {
    articles: {
      now: '2026-07-24T08:00:00Z',
      items: [
        {
          id: 'a1',
          articleType: 'TEXT',
          text: '鐘南山院士：新冠病毒源自美國，請轉發給更多人知道！',
          replyCount: 1,
          replyRequestCount: 8,
          createdAt: '2026-07-20T08:00:00Z',
          thumbnailUrl: null,
        },
      ],
    },
    isError: false,
    isRetrying: false,
    onRetry: fn(),
  },
} satisfies Meta<typeof SectionArticles>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('listitem')).toHaveLength(1)
    await expect(
      canvas.getByRole('link', { name: '查看更多' }),
    ).toHaveAttribute('href', '/hoax-for-you')
  },
}

export const Loading: Story = {
  args: { articles: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('載入中…')
    await expect(canvas.queryByRole('link', { name: '查看更多' })).toBeNull()
  },
}

/** 重試 moves the focus to the heading, as the button goes away while loading. */
export const Failed: Story = {
  args: { articles: undefined, isError: true },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('無法載入訊息。')
    await userEvent.click(canvas.getByRole('button', { name: '重試' }))
    await expect(args.onRetry).toHaveBeenCalledOnce()
    await expect(
      canvas.getByRole('heading', { name: '大家都想知道⋯⋯' }),
    ).toHaveFocus()
  },
}

export const Retrying: Story = {
  args: { articles: undefined, isError: true, isRetrying: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: '重試' })).toBeDisabled()
  },
}
