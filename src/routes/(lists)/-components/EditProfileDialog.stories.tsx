import { useState } from 'react'
import { expect, fn, waitFor, within } from 'storybook/test'

import { EditProfileDialog } from './EditProfileDialog'
import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { Button } from '@/components/ui/button'

const meta = {
  title: 'lists/EditProfileDialog',
  component: EditProfileDialog,
  tags: ['not-in-penpot'],
  args: {
    open: true,
    onOpenChange: fn(),
    user: {
      name: 'Alice',
      slug: 'alice',
      bio: '查核志工',
    },
    origin: 'https://cofacts.tw',
    submitting: false,
    error: null,
    slugError: null,
    onSubmit: fn(),
  },
} satisfies Meta<typeof EditProfileDialog>

export default meta
type Story = StoryObj<typeof meta>

const body = within(document.body)

function TriggeredEditProfile(
  args: React.ComponentProps<typeof EditProfileDialog>,
) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" iconStart="edit" onClick={() => setOpen(true)}>
        編輯
      </Button>
      <EditProfileDialog {...args} open={open} onOpenChange={setOpen} />
    </>
  )
}

// The dialog takes the focus a moment after it opens, which would undo a focus moved before that.
const findFocusedDialog = async () => {
  const dialog = await body.findByRole('dialog', { name: '編輯個人資料' })
  await waitFor(() =>
    expect(dialog.contains(document.activeElement)).toBe(true),
  )
  return dialog
}

export const Default: Story = {
  render: (args) => <TriggeredEditProfile {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: '編輯' }))
    const dialog = await body.findByRole('dialog', { name: '編輯個人資料' })
    await waitFor(() => expect(dialog).toBeVisible())

    const slugInput = within(dialog).getByLabelText('使用者名稱')
    await userEvent.clear(slugInput)
    await userEvent.type(slugInput, 'alice-tw')
    await expect(
      within(dialog).getByText(
        '你的個人頁面網址會變成 https://cofacts.tw/user/alice-tw',
      ),
    ).toBeVisible()

    await userEvent.click(within(dialog).getByRole('button', { name: '送出' }))
    await expect(args.onSubmit).toHaveBeenCalledWith({
      name: 'Alice',
      slug: 'alice-tw',
      bio: '查核志工',
    })

    await userEvent.keyboard('{Escape}')
    await waitFor(
      () =>
        expect(body.queryByRole('dialog', { name: '編輯個人資料' })).toBeNull(),
      { timeout: 5000 },
    )
  },
}

export const SlugError: Story = {
  args: {
    slugError: '這個使用者名稱已經被使用了。',
  },
  play: async () => {
    const dialog = await body.findByRole('dialog', { name: '編輯個人資料' })
    const slugInput = within(dialog).getByLabelText('使用者名稱')
    await expect(slugInput).toHaveAttribute('aria-invalid', 'true')
    const alert = within(dialog).getByRole('alert')
    await waitFor(() => expect(alert).toBeVisible())
  },
}

export const BlankName: Story = {
  play: async ({ userEvent, args }) => {
    const dialog = await findFocusedDialog()
    const nameInput = within(dialog).getByLabelText('顯示名稱')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, '   ')
    await userEvent.click(within(dialog).getByRole('button', { name: '送出' }))
    await expect(within(dialog).getByRole('alert')).toHaveTextContent(
      '顯示名稱不能空白。',
    )
    await expect(nameInput).toHaveAttribute('aria-invalid', 'true')
    await expect(nameInput).toHaveFocus()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

export const ClearedBio: Story = {
  play: async ({ userEvent, args }) => {
    const dialog = await findFocusedDialog()
    const bioInput = within(dialog).getByLabelText('自我介紹')
    await userEvent.clear(bioInput)
    await userEvent.click(within(dialog).getByRole('button', { name: '送出' }))
    await expect(within(dialog).getByRole('alert')).toHaveTextContent(
      '目前還無法清空自我介紹',
    )
    await expect(bioInput).toHaveAttribute('aria-invalid', 'true')
    await expect(bioInput).toHaveFocus()
    await expect(args.onSubmit).not.toHaveBeenCalled()

    // Typing again takes the error away.
    await userEvent.type(bioInput, '新的介紹')
    await expect(within(dialog).queryByRole('alert')).toBeNull()
  },
}

export const SaveError: Story = {
  args: {
    error: '無法儲存變更，請稍後再試。',
  },
  play: async () => {
    const dialog = await body.findByRole('dialog', { name: '編輯個人資料' })
    const alert = within(dialog).getByRole('alert')
    await waitFor(() => expect(alert).toBeVisible())
  },
}

export const Submitting: Story = {
  args: {
    submitting: true,
  },
  play: async () => {
    const dialog = await body.findByRole('dialog', { name: '編輯個人資料' })
    await expect(
      within(dialog).getByRole('button', { name: '送出' }),
    ).toBeDisabled()
  },
}
