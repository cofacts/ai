import { expect, fn, userEvent, within } from 'storybook/test'
import { ProposalProcess } from './ProposalProcess'
import {
  processActive,
  processDone,
  thinkingActive,
  thinkingDone,
} from './fixtures'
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
          '**提案（使用者研究 2026-12，第 4 項；12/23 會議後改版），全部是假資料，文字都是暫填。** 沒有外框與表頭，AI 每輪的中文輸出和工具項目交錯排列。工具項目的標題說明「為什麼做這一步」（方案 B：呼叫工具前由 AI 寫出理由），下方一句結果摘要；資料來源與「查看完整結果」（右側 side panel）直接顯示，點標題展開交辦內容。英文思考過程在 AI 工作時只閃過最新一句，完成後收進「AI 思考過程（英文）」。4 位代理人各一列、各自一句摘要，標「此為測試功能」。' +
          `

---

### ⚠️ 畫面上的文字都是暫填

標題、摘要、交辦內容、英文思考過程都是假資料，只示意版面與層次。實際文字要等串接 AI 後測試。

### 12/23 會議討論（給實作參考）

**現行工具**
- \`get_single_cofacts_article\` → \`investigator\`（找資料）→ \`verifier\`（檢查來源）→ 4 位 proofreader（\`kmt\`、\`dpp\`、\`tpp\`、\`minor_parties\`，通常同時執行）。
- investigator 目前約 40 秒，之後會到約 80 秒。回傳的是回應 writer 提問的查證報告，不只是網址清單。
- verifier 的 input 是待查核的說法（claims）與網址；output 有時中文、有時英文。
- 每個工具的 input／output 都是一段文字，像「交辦任務」與「回報結果」，沒辦法直接取出一句話。

**標題：方案 B（暫定）**
- writer 呼叫工具前，先生成「為什麼要呼叫」的理由，當作工具項目的標題。需要調整 prompt。
- 理由（input 端）和結果（output 端）由不同 AI 寫，會是分開的兩句，標題不用事後更新。
- 備案方案 A：顯示「交給 AI 查核員以下動作」＋指令第一段，旁邊「查看細節」開 side panel。

**摘要**
- 每個工具步驟加一句結果摘要（例如「都有來源支持」），點「查看完整結果」看細節。
- 4 位代理人各自一句摘要；合併成一句摘要不好產生，不做。

**交辦內容**
- writer 給 investigator／verifier 的指令原文照放，收在工具標題的展開裡。

**英文思考過程**
- 英文過程和中文輸出分得開（每個 turn 的中文才是真正的輸出）。
- 執行中只顯示最新一句、隱藏前一句，讓人知道 AI 還在工作；完成後全部收起，留中文按鈕可以展開。做法參考主流 AI 介面即可。
- AI 回覆的 Markdown（粗體、列點、段落）保留。

**其他**
- 結果很多時沿用現有的 side panel；side panel 的 input／output 呈現維持現狀，等有人互動後再研究。
- 拿掉「AI 查核過程」外框與表頭，只留中文和可點的工具項目混排。

### 串接時要用 AI 實測的項目
1. 方案 B 的理由句：是否穩定產生、夠短、讀得懂（以一行為目標）。
2. 每個工具的結果摘要：能否穩定濃縮成一句；verifier 混用中英文時要怎麼處理。
3. 4 位代理人的摘要：是否各自都能產生一句，沒意見時怎麼寫（例如「沒有看到偏頗的用詞」）。
4. 英文思考過程的切換頻率：只顯示最新一句時，跳動是否太快、看不清楚。
5. investigator 跑 40–80 秒時，畫面有沒有足夠的「還在工作」提示。`,
      },
    },
  },
  args: { items: processDone, thinking: thinkingDone, onOpenTool: fn() },
  decorators: [
    (Story) => (
      // The chat column's width.
      <div className="max-w-[640px] space-y-spacing-16">
        {/* Not part of the design: reminds viewers the text is placeholder. */}
        <p className="rounded-radius-5 border border-dashed border-border-control px-spacing-12 py-spacing-8 text-type-caption text-text-secondary">
          以下文字都是暫填，只示意版面。實際內容待串接 AI 後測試，會議討論見
          Docs 分頁。
        </p>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ProposalProcess>

export default meta
type Story = StoryObj<typeof meta>

/** 查核完成：英文思考過程收起來，只留中文按鈕。 */
export const Done: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    // 英文思考過程預設收起。
    const thinking = canvas.getByRole('button', { name: /AI 思考過程/ })
    await expect(thinking).toHaveAttribute('aria-expanded', 'false')
    // 資料來源與「查看完整結果」直接顯示，不用展開。
    await expect(
      canvas.getByRole('link', { name: /衛福部澄清：健保不會停辦/ }),
    ).toHaveAttribute('href', 'https://www.mohw.gov.tw/cp-example.html')
    await userEvent.click(
      canvas.getAllByRole('button', { name: '查看完整結果' })[0]!,
    )
    await expect(args.onOpenTool).toHaveBeenCalledWith('tool-search')
    // 點標題展開交辦內容。
    const search = canvas.getByRole('button', { name: /找衛福部/ })
    await expect(canvas.queryByText('交辦內容')).toBe(null)
    await userEvent.click(search)
    await expect(search).toHaveAttribute('aria-expanded', 'true')
    await expect(canvas.getAllByText('交辦內容')[0]).toBeVisible()
    // 代理人各自一列，點「查看」打開右側抽屜。
    await userEvent.click(
      canvas.getByRole('button', { name: '查看國民黨支持者觀點的完整意見' }),
    )
    await expect(args.onOpenTool).toHaveBeenCalledWith('tool-kmt')
  },
}

/** 查核進行中：只閃過最新一句英文，代理人還有 2 位在看。 */
export const InProgress: Story = {
  args: { items: processActive, thinking: thinkingActive },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('button', { name: /AI 思考過程/ })).toBe(
      null,
    )
    await expect(canvas.getByText(/Waiting for proofreader_tpp/)).toBeVisible()
    await expect(canvas.queryByText(/Let me read the article/)).toBe(null)
  },
}
