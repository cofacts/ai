import { expect } from 'storybook/test'

import { withHomePage } from '../-storyDecorator'
import { SectionHow } from './SectionHow'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'home/SectionHow',
  component: SectionHow,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'How Cofacts determines truth, and its community.',
      },
    },
  },
  decorators: [withHomePage],
} satisfies Meta<typeof SectionHow>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: '要怎麼判斷真假？' }),
    ).toBeInTheDocument()
    await expect(
      canvas.getByRole('heading', { name: '你幫我，我幫你' }),
    ).toBeInTheDocument()
  },
}
