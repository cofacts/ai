import { expect, within } from 'storybook/test'

import { ContributionChart } from './ContributionChart'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const NOW = '2026-12-30T12:00:00.000Z'

/** A contribution every few days of the last year, from one to a very busy day. */
const contributions = Array.from({ length: 90 }, (_, i) => ({
  date: new Date(Date.parse(NOW) - i * 4 * 86_400_000)
    .toISOString()
    .slice(0, 10),
  count: (i % 7) * 3 + 1,
}))

const meta = {
  title: 'lists/ContributionChart',
  component: ContributionChart,
  tags: ['not-in-penpot'],
  args: { contributions, now: NOW },
} satisfies Meta<typeof ContributionChart>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const total = contributions.reduce((sum, c) => sum + c.count, 0)
    await expect(canvas.getByRole('img')).toHaveAccessibleName(
      `最近一年共做出 ${total} 次貢獻`,
    )
    // Each day's square says its date and count.
    await expect(
      canvas.getByText('2026-12-30: 做出 1 次貢獻'),
    ).toBeInTheDocument()
  },
}

export const Empty: Story = {
  args: { contributions: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('heading', { name: '最近一年共做出 0 次貢獻' }),
    ).toBeVisible()
  },
}
