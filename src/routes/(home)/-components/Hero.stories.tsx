import { expect } from 'storybook/test'

import { withHomePage } from '../-storyDecorator'
import { Hero } from './Hero'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'home/Hero',
  component: Hero,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: { component: 'The scene at the top of the home page.' },
    },
  },
  decorators: [withHomePage],
} satisfies Meta<typeof Hero>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('img', { name: '懷疑自己收到謠言嗎？' }),
    ).toBeVisible()
  },
}
