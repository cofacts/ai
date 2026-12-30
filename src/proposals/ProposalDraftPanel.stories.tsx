import { expect, userEvent, within } from 'storybook/test'
import { viewportOptions } from '../../.storybook/viewports'
import { ProposalDraftPanel } from './ProposalDraftPanel'
import { draft } from './fixtures'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: '提案/1–3 草稿與送出',
  component: ProposalDraftPanel,
  tags: ['not-in-penpot'],
  parameters: {
    layout: 'fullscreen',
    viewport: { options: viewportOptions },
    docs: {
      description: {
        component:
          '**提案（使用者研究 2026-12，第 1–3 項），全部是假資料。** 分兩步，都在右側抽屜。第 1 步編輯：分類與版本、查核草稿（會送出；補充說明收合、只供參考不送出）、佐證資料（逐則可改寫、刪除、新增，勾選標示已核對）、判讀提示（只顯示）。第 2 步預覽：只顯示送到 Cofacts 的內容，勾選確認後送出；可「返回編輯」。佐證沒全部核對時，「下一步」不會前進，會顯示錯誤並帶到第一則沒核對的佐證。',
      },
    },
  },
  args: { draft },
  decorators: [
    (Story) => (
      // The right drawer's width.
      <div className="flex h-screen max-w-[420px] border-l border-border-subtle">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ProposalDraftPanel>

export default meta
type Story = StoryObj<typeof meta>

/** 第 1 步：編輯。佐證還沒核對完時，按「下一步」不會前進，會顯示錯誤並帶到第一則沒核對的佐證。 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      canvas.getByRole('button', { name: /下一步：預覽送出內容/ }),
    )
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      '還有 4 則佐證沒有核對',
    )
    await expect(
      canvas.getByRole('checkbox', { name: '第 1 則佐證：已核對' }),
    ).toHaveFocus()
    await expect(canvas.queryByText('預覽送出內容')).toBeNull()
  },
}

/** 佐證都核對完：按「下一步」到同一個抽屜的預覽，勾選後才能送出；「返回編輯」回到第 1 步。 */
export const AllChecked: Story = {
  args: { initialChecked: ['blog', 'news', 'mohw', 'nhi'] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      canvas.getByRole('button', { name: /下一步：預覽送出內容/ }),
    )
    await expect(
      canvas.getByRole('heading', { name: '預覽送出內容' }),
    ).toHaveFocus()
    const submit = canvas.getByRole('button', { name: /送出查核回應/ })
    await expect(submit).toBeDisabled()
    await userEvent.click(
      canvas.getByText('內容由 AI 協助產出，我已檢查過並以自己的名義送出'),
    )
    await expect(submit).toBeEnabled()
    await userEvent.click(canvas.getByRole('button', { name: /返回編輯/ }))
    await expect(
      canvas.getByRole('button', { name: /下一步：預覽送出內容/ }),
    ).toBeInTheDocument()
  },
}

/** 第 2 步：預覽送出內容。出處是一個大輸入框，可以調整順序、分組（12/23 暫定）。 */
export const Preview: Story = {
  args: {
    initialStep: 'preview',
    initialChecked: ['blog', 'news', 'mohw', 'nhi'],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const refs = canvas.getByRole('textbox', { name: '出處' })
    await expect((refs as HTMLTextAreaElement).value).toContain(
      'https://www.mohw.gov.tw/cp-example.html',
    )
    await userEvent.type(refs, '【官方澄清】{Enter}', {
      initialSelectionStart: 0,
      initialSelectionEnd: 0,
    })
    await expect((refs as HTMLTextAreaElement).value).toMatch(/^【官方澄清】/)
  },
}

/** 展開補充說明。 */
export const DetailsOpen: Story = {
  args: { detailsOpen: true },
}

/** 手機寬度（375）。 */
export const Mobile: Story = {
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
}
