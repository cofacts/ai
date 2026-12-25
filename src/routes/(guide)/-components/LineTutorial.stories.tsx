import { expect, userEvent } from 'storybook/test'

import { LineTutorial } from './LineTutorial'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'guide/LineTutorial',
  component: LineTutorial,
  parameters: {
    docs: {
      description: {
        component:
          'How a suspicious message gets checked: five steps, one open at a time, with the LINE screen for it.',
      },
    },
  },
} satisfies Meta<typeof LineTutorial>

export default meta
type Story = StoryObj<typeof meta>

/** Opening a step shows its screenshots from the first; the arrows stop at either end. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const first = canvas.getByRole('button', { name: 'Line 上收到可疑訊息' })
    await expect(first).toHaveAttribute('aria-expanded', 'true')
    await expect(canvas.queryByRole('button', { name: '下一張' })).toBeNull()

    const second = canvas.getByRole('button', {
      name: '分享轉傳訊息到「真的假的」機器人',
    })
    await userEvent.click(second)
    await expect(second).toHaveAttribute('aria-expanded', 'true')
    await expect(first).toHaveAttribute('aria-expanded', 'false')

    const previous = canvas.getByRole('button', { name: '上一張' })
    const next = canvas.getByRole('button', { name: '下一張' })
    await expect(previous).toBeDisabled()
    await userEvent.click(next)
    await expect(canvas.getByText('2 / 2')).toBeVisible()
    await expect(next).toBeDisabled()
  },
}
