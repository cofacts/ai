import { expect } from 'storybook/test'

import { withImpactPage } from '../-storyDecorator'
import { SectionSponsor } from './SectionSponsor'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'impact/SectionSponsor',
  component: SectionSponsor,
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'Partners, donation and sharing.' } },
  },
  decorators: [withImpactPage],
} satisfies Meta<typeof SectionSponsor>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: '永續經營' }),
    ).toBeVisible()
    await expect(
      canvas.getByRole('link', { name: '捐款給 Cofacts' }),
    ).toHaveAttribute(
      'href',
      'https://ocf.neticrm.tw/civicrm/contribute/transact?id=48',
    )
  },
}
