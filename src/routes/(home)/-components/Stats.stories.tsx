import { expect } from 'storybook/test'

import { withHomePage } from '../-storyDecorator'
import { Stats } from './Stats'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'home/Stats',
  component: Stats,
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'The fact checkers’ daily figures.' } },
  },
  decorators: [withHomePage],
} satisfies Meta<typeof Stats>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: '闢謠戰士的日常' }),
    ).toBeInTheDocument()
    await expect(
      canvas.getByRole('link', { name: '編輯小聚' }),
    ).toHaveAttribute('href', 'https://cofacts.kktix.cc/')
  },
}
