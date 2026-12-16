import { expect, within } from 'storybook/test'

import { viewportOptions } from '../../../../.storybook/viewports'
import { buildViewTrend } from '../-viewTrend'
import { ViewChart, ViewChartPlaceholder } from './ViewChart'
import type { DailyStats } from '../-viewTrend'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const NOW = new Date('2026-12-13T12:00:00+08:00')

/** Stats of the days before NOW, newest last: [web, line, LIFF visits by source]. */
const trendOf = (
  rows: Array<[web: number, line?: number, liff?: Record<string, number>]>,
) =>
  buildViewTrend(
    rows.map(([webVisit, lineVisit = 0, liff = {}], i): DailyStats => {
      const daysAgo = rows.length - 1 - i
      return {
        date: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(),
        webVisit,
        lineVisit,
        liffVisit: Object.values(liff).reduce((sum, n) => sum + n, 0),
        liff: Object.entries(liff).map(([source, visit]) => ({
          source,
          visit,
        })),
      }
    }),
    NOW,
  )

// Penpot's own lines: values that jump between 0 and 100 every day.
// prettier-ignore
const BUSY = trendOf([
  [41, 62], [1, 59], [55, 67], [6, 43], [37, 30], [37, 59], [32, 30], [69, 64],
  [23, 67], [80, 80], [74, 7], [46, 6], [44, 83], [9, 83], [55, 83], [40, 90],
  [80, 20], [26, 56], [58, 82], [92, 76], [28, 52], [23, 93], [43, 47], [11, 87],
  [96, 35], [70, 35], [43, 8], [63, 52], [26, 98], [44, 51],
])

// rumors-site's TrendPlot story: a message that went viral, then faded.
// prettier-ignore
const VIRAL = trendOf([
  [2969, 71], [14865, 84], [18923, 71], [8213, 44], [2981, 29], [927, 24], [366, 6],
  [360, 6], [434, 8], [227, 13], [78, 2], [92, 2], [50, 2], [50], [42], [55], [45],
])

const meta = {
  title: 'article/ViewChart',
  component: ViewChart,
  parameters: {
    penpot: { component: 'Feedback/ViewChart / Feedback/Chart-Mobile' },
    viewport: { options: viewportOptions },
    docs: {
      description: {
        component:
          'The last 30 days of web visits and LINE inquiries on /article/:id, under the message (Penpot Feedback/ViewChart, Chart-Mobile). Not in Penpot, kept from rumors-site: the folded state, and the tooltip with one day’s numbers on hover or touch.',
      },
    },
  },
  args: { trend: BUSY },
} satisfies Meta<typeof ViewChart>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Screen readers get the totals as a sentence, not the drawing. The button folds the chart;
 * the legend's totals stay.
 */
export const Desktop: Story = {
  globals: { viewport: { value: 'penpotDesktop', isRotated: false } },
  decorators: [
    (Story) => (
      <div className="w-[658px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByText(/^近 30 日網頁瀏覽 1,\d+ 次、LINE 詢問 1,\d+ 次$/),
    ).toBeInTheDocument()
    const chart = canvasElement.querySelector('svg[viewBox="0 0 100 100"]')
    await expect(chart?.closest('[aria-hidden="true"]')).not.toBeNull()

    const toggle = canvas.getByRole('button', {
      name: /^近30日圖表 [\d,]+ 次瀏覽$/,
      expanded: true,
    })
    toggle.focus()
    await userEvent.keyboard('{Enter}')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(chart).not.toBeVisible()
    await expect(canvas.getByText(/^網頁瀏覽 [\d,]+ 次$/)).toBeVisible()
    await userEvent.keyboard(' ')
    await expect(chart).toBeVisible()
  },
}

/** 375px: a lower chart, and a date under every sixth day. */
export const Mobile: Story = {
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
}

/** Pointing at a day shows its numbers, with the LINE count split by source. */
export const Tooltip: Story = {
  tags: ['not-in-penpot'],
  args: {
    trend: trendOf([
      [3],
      [18, 2, { meiyu: 4, tmcheck: 6, '': 1 }],
      [9, 1],
      [4],
      [0],
    ]),
  },
  decorators: Desktop.decorators,
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement)
    const plot = canvasElement.querySelector('svg[viewBox="0 0 100 100"]')!
    const { left, top, width } = plot.getBoundingClientRect()
    await userEvent.pointer({
      target: plot,
      // 12/10 is the 27th of the 30 days.
      coords: { clientX: left + (width * 26) / 29, clientY: top + 20 },
    })
    const row = (label: string) => canvas.getByText(label).nextElementSibling
    await expect(canvas.getByText('2026/12/10')).toBeVisible()
    await expect(row('網頁瀏覽')).toHaveTextContent('18 次')
    await expect(row('LINE 詢問')).toHaveTextContent('13 次')
    await expect(row('- 真的假的')).toHaveTextContent('2 次')
    await expect(row('- 美玉姨')).toHaveTextContent('4 次')
    await expect(row('- 防詐達人')).toHaveTextContent('6 次')
    await expect(row('- 未知來源')).toHaveTextContent('1 次')
  },
}

/** Nobody has looked: two flat lines at zero, as on rumors-site. */
export const NoVisits: Story = {
  tags: ['not-in-penpot'],
  args: { trend: trendOf([]) },
  decorators: Desktop.decorators,
}

/** The empty space that waits for the data is as high as the chart above it. */
export const Placeholder: Story = {
  tags: ['not-in-penpot'],
  render: (args) => (
    <>
      <ViewChart {...args} />
      <ViewChartPlaceholder />
    </>
  ),
  decorators: Desktop.decorators,
  play: async ({ canvasElement }) => {
    const chart = canvasElement.querySelector('h3')!.parentElement!
      .parentElement as HTMLElement
    const placeholder = chart.nextElementSibling as HTMLElement
    await expect(placeholder.offsetHeight).toBe(chart.offsetHeight)
  },
}

export const PlaceholderMobile: Story = {
  ...Placeholder,
  decorators: [],
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
}

/** A viral message: five digits on the axis, and LINE flat against the shared scale. */
export const Viral: Story = {
  tags: ['not-in-penpot'],
  args: { trend: VIRAL },
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
}
