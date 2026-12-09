import { expect, userEvent, within } from 'storybook/test'

import checkRumors from '../-content/checkRumors'
import { QACard } from './QACard'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'guide/QACard',
  component: QACard,
  // The open steps are Penpot Content/QACard-Answer.
  parameters: { penpot: { component: 'Content/QACard' } },
  args: { number: 1, tone: 'info', article: checkRumors[0]! },
  decorators: [
    (Story) => (
      <div className="max-w-[725px] bg-surface-raised p-spacing-24">
        {Story()}
      </div>
    ),
  ],
} satisfies Meta<typeof QACard>

export default meta
type Story = StoryObj<typeof meta>

/** Closed: the steps are out of the tab order until 詳細說明 opens them. */
export const Closed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const toggle = canvas.getByRole('button', { name: '詳細說明' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    const steps = canvasElement.querySelector(
      `#${CSS.escape(toggle.getAttribute('aria-controls') ?? '')}`,
    )
    await expect(steps).toHaveAttribute('inert')
  },
}

/** Content/QACard-Answer: 詳細說明 opens the steps under a joining line. */
export const Open: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: '詳細說明' }))
    await expect(canvas.getByRole('button', { name: '關閉' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    await expect(
      canvas.getAllByRole('heading', { level: 3 }).length,
    ).toBeGreaterThan(0)
  },
}

/** /tutorial?tab=bust-hoaxes keeps rumors-site's yellow articles. */
export const Accent: Story = { args: { tone: 'accent' } }
