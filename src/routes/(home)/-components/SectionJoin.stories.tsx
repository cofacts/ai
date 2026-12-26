import { expect } from 'storybook/test'

import { withHomePage } from '../-storyDecorator'
import { SectionJoin } from './SectionJoin'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'home/SectionJoin',
  component: SectionJoin,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: { component: 'The invitation to become a fact checker.' },
    },
  },
  decorators: [withHomePage],
} satisfies Meta<typeof SectionJoin>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: '想成為闢謠戰士嗎？' }),
    ).toBeInTheDocument()
    await expect(
      canvas.getByRole('link', { name: '算我一個！' }),
    ).toHaveAttribute('href', '/tutorial?tab=bust-hoaxes')
  },
}
