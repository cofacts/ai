import { expect } from 'storybook/test'

import { withHomePage } from '../-storyDecorator'
import { SectionContribute } from './SectionContribute'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'home/SectionContribute',
  component: SectionContribute,
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'Three ways to join in.' } },
  },
  decorators: [withHomePage],
} satisfies Meta<typeof SectionContribute>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: /看見了嗎/ }),
    ).toBeInTheDocument()
    await expect(
      canvas.getByRole('link', { name: '我想先學怎麼用' }),
    ).toHaveAttribute('href', '/tutorial?tab=check-rumors')
    await expect(
      canvas.getByRole('link', { name: '我可以闢謠' }),
    ).toHaveAttribute('href', '/tutorial?tab=bust-hoaxes')
    await expect(
      canvas.getByRole('link', { name: '我會寫 Code' }),
    ).toHaveAttribute('href', 'https://hackmd.io/s/r1nfwTrgM')
  },
}
