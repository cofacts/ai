import { expect } from 'storybook/test'

import { withImpactPage } from '../-storyDecorator'
import { SectionHowToUse } from './SectionHowToUse'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'impact/SectionHowToUse',
  component: SectionHowToUse,
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'Three steps to take part.' } },
  },
  decorators: [withImpactPage],
} satisfies Meta<typeof SectionHowToUse>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: '參與超簡單' }),
    ).toBeVisible()
    await expect(
      canvas.getByRole('link', { name: '了解更多' }),
    ).toHaveAttribute('href', '/about')
  },
}
