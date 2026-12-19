import { expect, fn, userEvent, within } from 'storybook/test'
import { ProposalProcess } from './ProposalProcess'
import { stagesActive, stagesDone } from './fixtures'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: '提案/4 AI 過程收合',
  component: ProposalProcess,
  tags: ['not-in-penpot'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          '**提案（使用者研究 2026-12，第 4 項），全部是假資料。** 一輪查核的過程是一塊，不收合：每個階段一列，有狀態、一句話說明 AI 做了什麼，資料來源逐筆列成連結，代理人做成帶黨徽的按鈕（點了打開右側抽屜），並標「此為測試功能」。英文工具名稱不再出現在對話裡。',
      },
    },
  },
  args: { stages: stagesDone, onOpenTool: fn() },
  decorators: [
    (Story) => (
      // The chat column's width.
      <div className="max-w-[640px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ProposalProcess>

export default meta
type Story = StoryObj<typeof meta>

/** 查核完成。 */
export const Done: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { name: /找資料/ })).toBeVisible()
    // 資料來源逐筆列出，是連結。
    await expect(
      canvas.getByRole('link', { name: /衛福部澄清：健保不會停辦/ }),
    ).toHaveAttribute('href', 'https://www.mohw.gov.tw/cp-example.html')
    // 代理人是按鈕，點了打開右側抽屜。
    await userEvent.click(
      canvas.getByRole('button', { name: /國民黨支持者觀點/ }),
    )
    await expect(args.onOpenTool).toHaveBeenCalledWith('tool-kmt')
  },
}

/** 查核進行中：目前階段顯示「中…」。 */
export const InProgress: Story = { args: { stages: stagesActive } }
