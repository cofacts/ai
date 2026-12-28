import { expect } from 'storybook/test'

import { withImpactPage } from '../-storyDecorator'
import { SectionInfluence } from './SectionInfluence'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'impact/SectionInfluence',
  component: SectionInfluence,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: { component: 'The report video, in the page’s language.' },
    },
  },
  decorators: [withImpactPage],
} satisfies Meta<typeof SectionInfluence>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: '社群影響力' }),
    ).toBeVisible()
    await expect(canvas.getByTitle('社群影響力')).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/xzXx3Gm01Lg',
    )
  },
}
