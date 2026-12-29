import { expect } from 'storybook/test'

import { withImpactPage } from '../-storyDecorator'
import { SectionTower } from './SectionTower'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'impact/SectionTower',
  component: SectionTower,
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'The champagne tower of open data.' } },
  },
  decorators: [withImpactPage],
} satisfies Meta<typeof SectionTower>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('link', { name: '開放資料' }),
    ).toHaveAttribute('href', 'https://github.com/cofacts/opendata')
    await expect(canvas.getByRole('link', { name: '原始碼' })).toHaveAttribute(
      'target',
      '_blank',
    )
  },
}
