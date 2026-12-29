import { expect, userEvent, waitFor, within } from 'storybook/test'

import { withImpactPage } from '../-storyDecorator'
import { SectionEcosystem } from './SectionEcosystem'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'impact/SectionEcosystem',
  component: SectionEcosystem,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The fact-checking ecosystem: each of the four pictures opens a dialog.',
      },
    },
  },
  decorators: [withImpactPage],
} satisfies Meta<typeof SectionEcosystem>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // The dialog is in a portal, outside the canvas.
    const body = within(canvasElement.ownerDocument.body)
    const trigger = canvas.getAllByRole('button')[0]!
    const name = trigger.textContent
    await userEvent.click(trigger)
    const dialog = await body.findByRole('dialog', { name })
    await expect(within(dialog).getAllByRole('link').length).toBeGreaterThan(0)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(trigger).toHaveFocus())
  },
}
