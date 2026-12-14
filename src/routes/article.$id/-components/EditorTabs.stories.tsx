import { expect, within } from 'storybook/test'

import { EditorTabs } from './EditorTabs'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const HREFS = {
  new: '/article/a1/reply/new',
  existing: '/article/a1/reply/existing',
}

const meta = {
  title: 'article/EditorTabs',
  component: EditorTabs,
  parameters: {
    penpot: { board: 'Content/EditorTab, EditorTab-Mobile' },
    docs: {
      description: {
        component:
          'Penpot Content/EditorTab (Selected: 撰寫新回應 / 使用既有回應), over the two reply editor pages. One responsive component: the tabs share the width on mobile.',
      },
    },
  },
  args: { selected: 'new', hrefs: HREFS, children: '編輯器內容' },
} satisfies Meta<typeof EditorTabs>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Storybook swaps `Link` for a mock that drops its ref, so Base UI can't register the tabs here:
 * arrow keys and the panel's name only work on the real page.
 */
export const ComposeSelected: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('tab', { name: '撰寫新回應' }),
    ).toHaveAttribute('aria-selected', 'true')
    await expect(
      canvas.getByRole('tab', { name: '使用既有回應' }),
    ).toHaveAttribute('href', HREFS.existing)
    await expect(canvas.getByRole('tabpanel')).toHaveTextContent('編輯器內容')
  },
}

export const ExistingSelected: Story = { args: { selected: 'existing' } }

/** Until /reply/existing is built (cofacts/ai#184, PR 7). */
export const ExistingDisabled: Story = {
  args: { hrefs: { new: HREFS.new } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('tab', { name: '使用既有回應' }),
    ).toHaveAttribute('aria-disabled', 'true')
  },
}
