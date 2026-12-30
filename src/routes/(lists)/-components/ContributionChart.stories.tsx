import { expect, userEvent, waitFor, within } from 'storybook/test'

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
    await expect(
      canvas.getByRole('heading', { name: `最近一年共做出 ${total} 次貢獻` }),
    ).toBeVisible()
    // Pointing at a day's square shows its date and count.
    const square = canvas.getByRole('img', {
      name: '2026-12-30: 做出 1 次貢獻',
    })
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.hover(square)
    await expect(
      await page.findByText('2026-12-30: 做出 1 次貢獻'),
    ).toBeVisible()
    await userEvent.unhover(square)
    await waitFor(() =>
      expect(page.queryByText('2026-12-30: 做出 1 次貢獻')).toBeNull(),
    )
    for (const day of ['週一', '週三', '週五'])
      await expect(canvas.getByText(day)).toBeVisible()

    const toggle = canvas.getByRole('button', { name: '貢獻日曆' })
    await userEvent.click(toggle)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(canvas.queryByText('週一')).toBeNull()
    await userEvent.click(toggle)
    await expect(canvas.getByText('週一')).toBeVisible()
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

export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="w-[343px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const scroller = canvas.getByRole('group', { name: /貢獻/ })
    // Too narrow for the year: it scrolls, and opens on the latest weeks.
    await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth)
    await expect(scroller.scrollLeft).toBeGreaterThan(0)
    await expect(
      scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft,
    ).toBeLessThan(2)
    await expect(canvas.getByText('週一')).toBeVisible()
  },
}
