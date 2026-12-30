import { useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import {
  ProposalVisibility,
  ProposalVisibilityNote,
} from './ProposalVisibility'
import type { Visibility } from './ProposalVisibility'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

/** The setting with its own state, as at the bottom of the check list. */
function Demo({ initial }: { initial: Visibility }) {
  const [value, setValue] = useState<Visibility>(initial)
  const [open, setOpen] = useState(false)
  return (
    <div className="w-[256px] space-y-spacing-16 border-r border-border-subtle bg-surface-base">
      <div className="border-t border-border-subtle bg-surface-raised p-spacing-8">
        <ProposalVisibility
          value={value}
          onChange={setValue}
          open={open}
          onOpenChange={setOpen}
        />
      </div>
    </div>
  )
}

const meta = {
  title: '提案/8 公開範圍（暫緩）',
  component: Demo,
  tags: ['not-in-penpot'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          '**暫緩（12/23 會議）：對話是否公開、公開範圍切換先不做，已從頁面預覽與入口拿掉；這裡保留當時的設計供日後參考。**\n\n**提案（使用者研究 2026-12，第 8 項），全部是假資料。** 整個帳號一個設定，放在查核紀錄底部：公開（其他查核者看得到對話和你的名字）或匿名（看得到對話，不顯示名字）。改成公開前會跳出確認視窗說明公開範圍。入口畫面有一行提醒目前的設定，點「更改」打開同一個選單。預設值待團隊決定。',
      },
    },
  },
  args: { initial: 'anonymous' },
} satisfies Meta<typeof Demo>

export default meta
type Story = StoryObj<typeof meta>

/** 預設匿名。改成公開會先跳確認視窗。 */
export const Anonymous: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: /對話公開範圍/ }))
    const body = within(document.body)
    await userEvent.click(
      await body.findByRole('menuitemradio', { name: /公開/ }),
    )
    const dialog = await body.findByRole('dialog', { name: '改為公開對話？' })
    await waitFor(() => expect(dialog).toBeVisible())
  },
}

/** 預設公開。 */
export const Public: Story = { args: { initial: 'public' } }

/** 入口畫面的提醒。 */
export const Note: Story = {
  render: () => (
    <div className="max-w-[640px]">
      <ProposalVisibilityNote value="anonymous" onOpen={() => {}} />
    </div>
  ),
}
