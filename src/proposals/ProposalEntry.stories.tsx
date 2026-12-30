import { expect, fn, userEvent, within } from 'storybook/test'
import { viewportOptions } from '../../.storybook/viewports'
import { ProposalArticleContext, ProposalWelcome } from './ProposalEntry'
import { article } from './fixtures'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: '提案/5 入口與原始訊息卡',
  component: ProposalWelcome,
  tags: ['not-in-penpot'],
  parameters: {
    layout: 'fullscreen',
    viewport: { options: viewportOptions },
    docs: {
      description: {
        component:
          '**提案（使用者研究 2026-12，第 5 項），全部是假資料。** 入口說明怎麼取得網址並附範例；網址一貼進輸入框，上方立刻出現原始訊息卡（SuspiciousMessageCard，相似訊息用的小卡），送出前就知道要查哪一則；送出後這張卡留在對話最前面。',
      },
    },
  },
  args: { onSend: fn(), article },
} satisfies Meta<typeof ProposalWelcome>

export default meta
type Story = StoryObj<typeof meta>

/** 入口：說明怎麼取得網址，輸入框下附網址範例。 */
export const Welcome: Story = {}

/** 貼上網址的瞬間：上方出現原始訊息卡。 */
export const Pasted: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.type(
      canvas.getByPlaceholderText('貼上 Cofacts 訊息網址'),
      'https://cofacts.tw/article/2zn1u8mdq7dp6',
    )
    await expect(canvas.getByText('你要查核的是這則訊息')).toBeVisible()
  },
}

/** 貼上網址後，對話裡第一個出現的原始訊息卡。 */
export const ArticleContext: Story = {
  render: () => (
    <div className="max-w-[720px] p-spacing-24">
      <ProposalArticleContext message={article} />
    </div>
  ),
}

/** 手機寬度的入口。 */
export const WelcomeMobile: Story = {
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
}
