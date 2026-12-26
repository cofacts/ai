import { expect, userEvent } from 'storybook/test'

import { withHomePage } from '../-storyDecorator'
import { SectionCanDo } from './SectionCanDo'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'home/SectionCanDo',
  component: SectionCanDo,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The search box with its suggestions, and the LINE account.',
      },
    },
  },
  decorators: [withHomePage],
} satisfies Meta<typeof SectionCanDo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    const field = canvas.getByRole('textbox', {
      name: '在下方貼上可疑的文字內容',
    })
    await userEvent.click(canvas.getByRole('button', { name: '武漢肺炎' }))
    await userEvent.click(canvas.getByRole('button', { name: '抗癌' }))
    await expect(field).toHaveValue('武漢肺炎 抗癌')
    // A GET form to /search, so it works before hydration.
    const form = canvas.getByRole('search')
    await expect(form).toHaveAttribute('action', '/search')
    await expect(field).toHaveAttribute('name', 'q')
    await expect(
      canvas.getByRole('link', { name: '使用教學' }),
    ).toHaveAttribute('href', '/tutorial?tab=check-rumors')
  },
}
