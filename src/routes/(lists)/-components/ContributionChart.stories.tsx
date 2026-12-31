import {
  expect,
  fireEvent,
  fn,
  userEvent,
  waitFor,
  within,
} from 'storybook/test'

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
  args: { data: { contributions, now: NOW }, isError: false, onRetry: fn() },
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
    const square = canvas.getByRole('gridcell', {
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

    // One tab stop for the year, on the latest day; the arrow keys move from there.
    const cells = canvas.getAllByRole('gridcell')
    await expect(cells.filter((cell) => cell.tabIndex === 0)).toEqual([square])
    square.focus()
    await userEvent.keyboard('{ArrowUp}')
    const dayBefore = canvas.getByRole('gridcell', { name: /^2026-12-29:/ })
    await expect(dayBefore).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}')
    const weekBefore = canvas.getByRole('gridcell', { name: /^2026-12-22:/ })
    await expect(weekBefore).toHaveFocus()
    await expect(await page.findByText(/^2026-12-22:/)).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByText(/^2026-12-22:/)).toBeNull())
    weekBefore.blur()

    // A finger passing over a day, as when scrolling, shows nothing. A tap does.
    await fireEvent.pointerOver(square, { pointerType: 'touch' })
    await expect(page.queryByText('2026-12-30: 做出 1 次貢獻')).toBeNull()

    // Still one tab stop after the arrows start from a day that was clicked.
    await userEvent.click(dayBefore)
    await userEvent.keyboard('{ArrowUp}')
    await expect(cells.filter((cell) => cell.tabIndex === 0)).toHaveLength(1)

    // Alt, Ctrl and Cmd belong to the browser, such as Alt+Left to go back.
    const focused = canvasElement.ownerDocument.activeElement
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey']) {
      const notCancelled = await fireEvent.keyDown(focused!, {
        key: 'ArrowLeft',
        [modifier]: true,
      })
      await expect(notCancelled).toBe(true)
    }
    await expect(focused).toHaveFocus()
    ;(focused as SVGElement).blur()

    const toggle = canvas.getByRole('button', { name: '貢獻日曆' })
    await userEvent.click(toggle)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(canvas.queryByText('週一')).toBeNull()
    await userEvent.click(toggle)
    await expect(canvas.getByText('週一')).toBeVisible()
  },
}

export const Empty: Story = {
  args: { data: { contributions: [], now: NOW } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('heading', { name: '最近一年共做出 0 次貢獻' }),
    ).toBeVisible()
  },
}

export const Loading: Story = {
  args: { data: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('status')).toHaveTextContent('載入中…')
  },
}

export const Failed: Story = {
  args: { data: undefined, isError: true },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      '無法載入貢獻日曆。',
    )
    await userEvent.click(canvas.getByRole('button', { name: '重試' }))
    await expect(args.onRetry).toHaveBeenCalledOnce()
    // The button goes away while the calendar loads: the focus waits on the title.
    await expect(canvas.getByRole('heading')).toHaveFocus()
  },
}

/** Every state takes the same height, so the page below stays put when the calendar arrives. */
export const SameHeight: Story = {
  render: (args) => (
    <>
      {[343, 720, 1000].map((width) => (
        <div key={width} data-testid={width} style={{ width }}>
          <ContributionChart {...args} />
          <ContributionChart {...args} data={undefined} />
          <ContributionChart {...args} data={undefined} isError />
        </div>
      ))}
    </>
  ),
  // The three share the title's id, which a page has once.
  parameters: { a11y: { test: 'off' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    for (const width of [343, 720, 1000]) {
      const [loaded, ...others] = Array.from(
        canvas.getByTestId(String(width)).children,
        (chart) => chart.getBoundingClientRect().height,
      )
      for (const height of others)
        await expect(Math.abs(height - loaded!)).toBeLessThan(1)
    }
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
    const scroller = canvas.getByRole('grid').closest('.overflow-x-auto')!
    // Too narrow for the year: it scrolls, and opens on the latest weeks.
    await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth)
    await expect(scroller.scrollLeft).toBeGreaterThan(0)
    await expect(
      scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft,
    ).toBeLessThan(2)
    await expect(canvas.getByText('週一')).toBeVisible()
  },
}
