import { expect } from 'storybook/test'

import { withImpactPage } from '../-storyDecorator'
import { SectionFeatures } from './SectionFeatures'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'impact/SectionFeatures',
  component: SectionFeatures,
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'What sets Cofacts apart.' } },
  },
  decorators: [withImpactPage],
} satisfies Meta<typeof SectionFeatures>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Cofacts 特色' }),
    ).toBeVisible()
  },
}
