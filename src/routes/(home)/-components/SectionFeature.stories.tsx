import { expect } from 'storybook/test'

import { withHomePage } from '../-storyDecorator'
import { SectionFeature } from './SectionFeature'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'home/SectionFeature',
  component: SectionFeature,
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'The four features on the dark band.' } },
  },
  decorators: [withHomePage],
} satisfies Meta<typeof SectionFeature>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('listitem')).toHaveLength(4)
    await expect(
      canvas.getByRole('heading', { name: '即時回應' }),
    ).toBeInTheDocument()
  },
}
