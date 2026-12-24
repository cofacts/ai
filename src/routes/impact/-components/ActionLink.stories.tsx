import { expect } from 'storybook/test'

import { withImpactPage } from '../-storyDecorator'
import { ActionLink } from './ActionLink'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'impact/ActionLink',
  component: ActionLink,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'An outlined pill link with an arrow, in the colour of the text around it.',
      },
    },
  },
  decorators: [withImpactPage],
  args: { href: '/about', children: '了解更多' },
} satisfies Meta<typeof ActionLink>

export default meta
type Story = StoryObj<typeof meta>

export const Internal: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('link', { name: '了解更多' }),
    ).toHaveAttribute('href', '/about')
  },
}

export const External: Story = {
  args: { href: 'https://github.com/cofacts', target: '_blank' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('link', { name: '了解更多' }),
    ).toHaveAttribute('target', '_blank')
  },
}
