import { SourceCard } from './RightDrawer'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'components/SourceCard',
  component: SourceCard,
  tags: ['not-in-penpot'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          '**Not in Penpot.** One source the AI cited, in the AI chat drawer (`RightDrawer`). The whole card links out, so it is a small clickable card: hover darkens its outline (a11y.md, Clickable cards).',
      },
    },
  },
  args: {
    source: {
      title: '中央氣象署',
      url: 'https://www.cwa.gov.tw/V8/C/D/DailyPrecipitation.html',
    },
    index: 0,
  },
  decorators: [
    (Story) => (
      // The drawer's width.
      <div className="max-w-[360px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SourceCard>

export default meta
type Story = StoryObj<typeof meta>

/** A source with its domain and full link. */
export const Default: Story = {}

/** Not in Penpot: a long link wraps to two lines and is cut off. */
export const LongUrl: Story = {
  args: {
    source: {
      title: '長網址',
      url: 'https://www.kaineng.com.tw/knowledge-bedridden-care/?utm_source=line&utm_medium=share&utm_campaign=a-very-long-campaign-name-that-goes-on',
    },
  },
}
