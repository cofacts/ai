import { expect } from 'storybook/test'

import { withHomePage } from '../-storyDecorator'
import { SectionNews } from './SectionNews'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'home/SectionNews',
  component: SectionNews,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Press about Cofacts, in the page’s language.',
      },
    },
  },
  decorators: [withHomePage],
} satisfies Meta<typeof SectionNews>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: '媽！我在這裡！' }),
    ).toBeInTheDocument()
    await expect(canvas.getAllByRole('link').length).toBeGreaterThan(0)
  },
}
