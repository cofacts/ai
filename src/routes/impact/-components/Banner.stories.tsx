import { expect } from 'storybook/test'

import { withImpactPage } from '../-storyDecorator'
import { Banner } from './Banner'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'impact/Banner',
  component: Banner,
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'The opening scene of the report.' } },
  },
  decorators: [withImpactPage],
} satisfies Meta<typeof Banner>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    // One of the two headings is hidden at each width.
    await expect(
      canvas.getByRole('heading', { name: '影響力報告' }),
    ).toBeVisible()
  },
}
