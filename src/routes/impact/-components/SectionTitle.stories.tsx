import { expect } from 'storybook/test'

import { withImpactPage } from '../-storyDecorator'
import { SectionTitle } from './SectionTitle'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'impact/SectionTitle',
  component: SectionTitle,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: { component: 'A section heading between two stars.' },
    },
  },
  decorators: [withImpactPage],
  args: { children: '社群影響力' },
} satisfies Meta<typeof SectionTitle>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { level: 2, name: '社群影響力' }),
    ).toBeVisible()
  },
}

export const Subheading: Story = {
  args: { as: 'h3' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { level: 3, name: '社群影響力' }),
    ).toBeVisible()
  },
}
