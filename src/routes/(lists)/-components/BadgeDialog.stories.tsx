import { useState } from 'react'
import { expect, waitFor, within } from 'storybook/test'

import { BadgeDialog } from './BadgeDialog'
import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { Button } from '@/components/ui/button'

const SAMPLE_BADGE_ICON = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="#facc15" stroke="#111827" stroke-width="6"/><path d="M60 28l9.5 19.3 21.3 3.1-15.4 15 3.6 21.2L60 76.6 41 86.6l3.6-21.2-15.4-15 21.3-3.1z" fill="#111827"/></svg>',
)}`

const meta = {
  title: 'lists/BadgeDialog',
  component: BadgeDialog,
  tags: ['not-in-penpot'],
  args: {
    open: true,
    onOpenChange: () => {},
    badgeName: '認證查核者',
    badge: {
      name: '認證查核者',
      description:
        '已完成 Cofacts 查核訓練並持續貢獻。\n詳見 https://cofacts.tw/about',
      icon: SAMPLE_BADGE_ICON,
    },
    loading: false,
    error: false,
  },
} satisfies Meta<typeof BadgeDialog>

export default meta
type Story = StoryObj<typeof meta>

const body = within(document.body)

function TriggeredBadgeDialog(args: React.ComponentProps<typeof BadgeDialog>) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {args.badgeName}
      </Button>
      <BadgeDialog {...args} open={open} onOpenChange={setOpen} />
    </>
  )
}

export const Default: Story = {
  render: (args) => <TriggeredBadgeDialog {...args} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '認證查核者' }))
    const dialog = await body.findByRole('dialog', { name: '認證查核者' })
    await waitFor(() => expect(dialog).toBeVisible())

    const link = within(dialog).getByRole('link', {
      name: /https:\/\/cofacts\.tw\/about/,
    })
    await expect(link).toHaveAttribute('href', 'https://cofacts.tw/about')
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')

    await userEvent.click(within(dialog).getByRole('button', { name: '關閉' }))
    await waitFor(() =>
      expect(body.queryByRole('dialog', { name: '認證查核者' })).toBeNull(),
    )

    await userEvent.click(canvas.getByRole('button', { name: '認證查核者' }))
    await waitFor(() =>
      expect(body.getByRole('dialog', { name: '認證查核者' })).toBeVisible(),
    )
    await userEvent.keyboard('{Escape}')
    await waitFor(() =>
      expect(body.queryByRole('dialog', { name: '認證查核者' })).toBeNull(),
    )
  },
}

export const PlainTextEscaping: Story = {
  args: {
    badge: {
      name: '純文字測試徽章',
      description: '<b>not bold</b>\n請見 https://cofacts.tw',
      icon: SAMPLE_BADGE_ICON,
    },
    badgeName: '純文字測試徽章',
  },
  play: async () => {
    const dialog = await body.findByRole('dialog', { name: '純文字測試徽章' })
    await waitFor(() => expect(dialog).toBeVisible())
    await expect(within(dialog).getByText(/<b>not bold<\/b>/)).toBeVisible()
    await expect(dialog.querySelector('b')).toBeNull()
  },
}

export const Loading: Story = {
  args: {
    badge: undefined,
    loading: true,
    error: false,
  },
  play: async () => {
    const dialog = await body.findByRole('dialog', { name: '認證查核者' })
    const loadingText = within(dialog).getByText('載入中…')
    await expect(loadingText).toHaveAttribute('aria-busy', 'true')
  },
}

export const ErrorState: Story = {
  args: {
    badge: null,
    loading: false,
    error: true,
  },
  play: async () => {
    const dialog = await body.findByRole('dialog', { name: '認證查核者' })
    const alert = within(dialog).getByRole('alert')
    await expect(alert).toHaveTextContent('無法載入徽章說明，請稍後再試。')
    await waitFor(() => expect(alert).toBeVisible())
  },
}
