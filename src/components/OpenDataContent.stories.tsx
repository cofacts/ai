import { expect } from 'storybook/test'
import { OpenDataContent } from './RightDrawer'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'components/OpenDataContent',
  component: OpenDataContent,
  tags: ['not-in-penpot'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          '**Not in Penpot.** What the `open_data` agent looked up in 歐噴資料庫, in the AI chat drawer (`RightDrawer`). The queries and raw data are folded away; the verifier checks the report against them.',
      },
    },
  },
  args: {
    args: { request: '查 2026 年台中市長選舉各候選人的得票數' },
    response: {
      content: '候選人甲得到 **1,200** 票，候選人乙得到 **900** 票。',
      sources: [
        {
          title: '候選人得票',
          url: 'https://data.openfun.tw/datasets/tw.gov.cec~txn~candidates-votes',
        },
      ],
      query_records:
        '[OPEN DATA RECORD 1]\nQUERY: https://data.openfun.tw/api/v1/datasets/tw.gov.cec~txn~candidates-votes/agg?group_by=候選人&field=得票數\nRETRIEVED: 2026-12-23\nDATA: {"groups":[{"key":"候選人甲","sum":1200},{"key":"候選人乙","sum":900}]}',
    },
  },
  decorators: [
    (Story) => (
      // The drawer's width.
      <div className="max-w-[360px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OpenDataContent>

export default meta
type Story = StoryObj<typeof meta>

/** A finished lookup. Opening the fold shows each query and what it returned. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const records = canvas.getByText(/OPEN DATA RECORD 1/)
    await expect(records).not.toBeVisible()
    await userEvent.click(canvas.getByText('查詢條件與原始資料'))
    await expect(records).toBeVisible()
  },
}

/** Still looking. */
export const Loading: Story = { args: { response: null } }

/** The call failed or timed out. */
export const Failed: Story = {
  args: {
    response: {
      error: 'timeout',
      message: 'open_data did not answer in time.',
    },
  },
}
