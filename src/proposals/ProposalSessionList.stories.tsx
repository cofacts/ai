import { expect, userEvent, within } from 'storybook/test'
import { ProposalSessionList } from './ProposalSessionList'
import { sessions } from './fixtures'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: '提案/7 查核紀錄',
  component: ProposalSessionList,
  tags: ['not-in-penpot'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          '**提案（使用者研究 2026-12，第 7 項），全部是假資料。** 標題用訊息本身的標題（太長截成一行；圖片、影片、語音訊息或只有網址的訊息，用 AI 摘要的主題），類型 icon 和日期放第二行，第一行盡量留給文字；還沒送出的標「還沒送出」；上方可以搜尋訊息主題。',
      },
    },
  },
  args: { sessions, activeId: 's1' },
  decorators: [
    (Story) => (
      <div className="flex h-[720px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ProposalSessionList>

export default meta
type Story = StoryObj<typeof meta>

/** 查核紀錄列表。 */
export const Default: Story = {}

/** 搜尋：輸入主題的關鍵字，只留下符合的紀錄。 */
export const Search: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.type(canvas.getByLabelText('搜尋查核紀錄'), '疫苗')
    await expect(canvas.getAllByRole('listitem')).toHaveLength(1)
  },
}

/** 搜尋不到。 */
export const NoResult: Story = { args: { initialQuery: '地震' } }
