import { useState } from 'react'
import { expect, waitFor, within } from 'storybook/test'

import { DialogCloseButton } from './DialogCloseButton'
import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'

const meta = {
  title: 'components/DialogCloseButton',
  component: DialogCloseButton,
  tags: ['not-in-penpot'],
  parameters: {
    docs: {
      description: {
        component:
          '**Not in Penpot**: the designer asked for it in cofacts/ai#230. A dialog that only needs closing has a ✕ on its title row; the backdrop and Esc close it too.',
      },
    },
  },
  render: () => <Example />,
} satisfies Meta<typeof DialogCloseButton>

export default meta
type Story = StoryObj<typeof meta>

function Example() {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button onClick={() => setOpen(true)}>開啟</Button>
      <DialogContent>
        <div className="flex items-start justify-between gap-spacing-12">
          <DialogTitle>已刪除的回應</DialogTitle>
          <DialogCloseButton />
        </div>
        <p className="text-type-body-m text-text-primary">內容</p>
      </DialogContent>
    </Dialog>
  )
}

const body = within(document.body)

async function openDialog(
  canvas: ReturnType<typeof within>,
  userEvent: { click: (el: Element) => Promise<void> },
) {
  await userEvent.click(canvas.getByRole('button', { name: '開啟' }))
  const dialog = await body.findByRole('dialog', { name: '已刪除的回應' })
  await waitFor(() => expect(dialog).toBeVisible())
  return dialog
}

const closed = () =>
  waitFor(() =>
    expect(body.queryByRole('dialog', { name: '已刪除的回應' })).toBeNull(),
  )

/** ✕, Esc and the backdrop each close the dialog. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const dialog = await openDialog(canvas, userEvent)
    await userEvent.click(within(dialog).getByRole('button', { name: '關閉' }))
    await closed()

    await openDialog(canvas, userEvent)
    await userEvent.keyboard('{Escape}')
    await closed()

    await openDialog(canvas, userEvent)
    const backdrop = document.querySelector('[data-slot="dialog-overlay"]')
    await expect(backdrop).not.toBeNull()
    if (backdrop) await userEvent.click(backdrop)
    await closed()
  },
}
