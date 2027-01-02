import { expect, fn, waitFor, within } from 'storybook/test'

import { EditAvatarDialog } from './EditAvatarDialog'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const SAMPLE_AVATAR_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#2079f0"/><circle cx="50" cy="40" r="20" fill="#ffffff"/><path d="M18 90c6-20 58-20 64 0" fill="#ffffff"/></svg>',
)}`

const SAMPLE_OPTIONS = {
  id: 'u1',
  availableAvatarTypes: ['OpenPeeps', 'Gravatar', 'Github'] as const,
  avatarType: 'OpenPeeps' as const,
  avatarData: JSON.stringify({
    accessory: 'None',
    body: 'Shirt',
    face: 'Smile',
    hair: 'Short1',
    facialHair: 'None',
    backgroundColor: '#ffea29',
    flip: false,
  }),
  previews: {
    Gravatar: SAMPLE_AVATAR_SVG,
    Github: SAMPLE_AVATAR_SVG,
  },
}

const meta = {
  title: 'lists/EditAvatarDialog',
  component: EditAvatarDialog,
  tags: ['not-in-penpot'],
  args: {
    open: true,
    onOpenChange: fn(),
    options: {
      ...SAMPLE_OPTIONS,
      availableAvatarTypes: [...SAMPLE_OPTIONS.availableAvatarTypes],
    },
    userName: 'Alice',
    currentAvatarUrl: SAMPLE_AVATAR_SVG,
    loading: false,
    loadError: false,
    submitting: false,
    saveError: null,
    onSubmit: fn(),
  },
} satisfies Meta<typeof EditAvatarDialog>

export default meta
type Story = StoryObj<typeof meta>

const body = within(document.body)

export const OpenPeeps: Story = {
  play: async ({ userEvent, args }) => {
    const dialog = await body.findByRole('dialog', { name: '編輯個人頭像' })
    await waitFor(() => expect(dialog).toBeVisible())

    const flipBtn = within(dialog).getByRole('button', { name: '水平翻轉' })
    await expect(flipBtn).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(flipBtn)
    await expect(flipBtn).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(within(dialog).getByRole('button', { name: '配件' }))
    const popover = await body.findByRole('dialog', { name: '配件' })
    await waitFor(() => expect(popover).toBeVisible(), { timeout: 5000 })
    await userEvent.keyboard('{Escape}')
    await waitFor(
      () => expect(body.queryByRole('dialog', { name: '配件' })).toBeNull(),
      { timeout: 5000 },
    )

    await userEvent.click(within(dialog).getByRole('button', { name: '送出' }))
    await expect(args.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        avatarType: 'OpenPeeps',
        avatarData: expect.objectContaining({ flip: true }),
      }),
    )
  },
}

export const OtherAvatarTypes: Story = {
  play: async ({ userEvent, args }) => {
    const dialog = await body.findByRole('dialog', { name: '編輯個人頭像' })
    await waitFor(() => expect(dialog).toBeVisible())

    const facebookTab = within(dialog).getByRole('tab', { name: 'Facebook' })
    await expect(facebookTab).toHaveAttribute('aria-disabled', 'true')

    await userEvent.click(within(dialog).getByRole('tab', { name: 'Github' }))
    await userEvent.click(within(dialog).getByRole('button', { name: '送出' }))
    await expect(args.onSubmit).toHaveBeenCalledWith({
      avatarType: 'Github',
      avatarData: null,
    })
  },
}

export const ExistingAvatarWithoutType: Story = {
  args: {
    options: {
      ...SAMPLE_OPTIONS,
      availableAvatarTypes: [...SAMPLE_OPTIONS.availableAvatarTypes],
      avatarType: null,
      avatarData: null,
    },
  },
  play: async ({ userEvent, args }) => {
    const dialog = await body.findByRole('dialog', { name: '編輯個人頭像' })
    await expect(
      within(dialog).getByRole('img', { name: 'Alice' }),
    ).toHaveAttribute('src', SAMPLE_AVATAR_SVG)
    await expect(
      within(dialog).getByRole('button', { name: '送出' }),
    ).toBeDisabled()
    await userEvent.click(within(dialog).getByRole('tab', { name: 'Github' }))
    await userEvent.click(within(dialog).getByRole('button', { name: '送出' }))
    await expect(args.onSubmit).toHaveBeenCalledWith({
      avatarType: 'Github',
      avatarData: null,
    })
  },
}

export const Loading: Story = {
  args: {
    options: undefined,
    loading: true,
  },
  play: async () => {
    const dialog = await body.findByRole('dialog', { name: '編輯個人頭像' })
    const loadingText = within(dialog).getByText('載入中…')
    await expect(loadingText).toHaveAttribute('aria-busy', 'true')
  },
}

export const ErrorState: Story = {
  args: {
    options: null,
    loadError: true,
  },
  play: async () => {
    const dialog = await body.findByRole('dialog', { name: '編輯個人頭像' })
    const alert = within(dialog).getByRole('alert')
    await waitFor(() => expect(alert).toBeVisible())
  },
}

export const Submitting: Story = {
  args: {
    submitting: true,
  },
  play: async () => {
    const dialog = await body.findByRole('dialog', { name: '編輯個人頭像' })
    await expect(
      within(dialog).getByRole('button', { name: '送出' }),
    ).toBeDisabled()
  },
}
