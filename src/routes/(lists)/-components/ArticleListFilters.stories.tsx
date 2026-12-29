import { useState } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import { viewportOptions } from '../../../../.storybook/viewports'
import { USER_REPLY_SORT_LABELS } from '../-lib'
import { ArticleListFilters } from './ArticleListFilters'
import type { ComponentProps } from 'react'
import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { USER_REPLY_SORTS, articleListDefaults } from '@/lib/search-params'

type Props = ComponentProps<typeof ArticleListFilters>

/** The route owns the search, so the story plays the route: a change shows. */
function Interactive(args: Props) {
  const [search, setSearch] = useState(args.search)
  return (
    <ArticleListFilters
      {...args}
      search={search}
      onChange={(update) => {
        args.onChange(update)
        setSearch((prev) => ({ ...prev, ...update(prev) }))
      }}
    />
  )
}

const meta = {
  title: 'lists/ArticleListFilters',
  component: ArticleListFilters,
  parameters: {
    viewport: { options: viewportOptions },
    docs: {
      description: {
        component:
          'The filters of the list pages: 時間, 排序 and the badge rows on desktop, a 篩選 panel on mobile.',
      },
    },
  },
  globals: { viewport: { value: 'penpotDesktop', isRotated: false } },
  decorators: [
    (Story) => (
      // The list pages' column on their grey background.
      <div className="min-h-screen bg-surface-raised p-spacing-20">
        <div className="mx-auto max-w-[1040px]">
          <Story />
        </div>
      </div>
    ),
  ],
  render: (args) => <Interactive {...args} />,
  args: {
    search: articleListDefaults,
    statuses: ['asked-once', 'asked-many', 'no-reply', 'replied-by-me'],
    sorts: ['last-requested', 'most-requested'],
    topics: [
      { id: 't1', title: '疾病、醫藥' },
      { id: 't2', title: '政治、政策' },
    ],
    loggedIn: false,
    onChange: fn(),
    onDraftChange: fn(),
    draftCount: 12,
  },
} satisfies Meta<typeof ArticleListFilters>

export default meta
type Story = StoryObj<typeof meta>

/** Logged out: 我查核過的 can't be chosen. A badge applies on click. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('button', { name: '我查核過的' }),
    ).toBeDisabled()
    const image = canvas.getByRole('button', { name: '圖片' })
    await userEvent.click(image)
    await expect(image).toHaveAttribute('aria-pressed', 'true')
  },
}

export const LoggedIn: Story = {
  args: {
    loggedIn: true,
    search: {
      ...articleListDefaults,
      status: ['replied-by-me'],
      topic: ['t1'],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('button', { name: '我查核過的' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(
      canvas.getByRole('button', { name: '取消主題「疾病、醫藥」' }),
    )
    await expect(
      canvas.queryByRole('button', { name: '取消主題「疾病、醫藥」' }),
    ).toBeNull()
  },
}

export const TopicsLoading: Story = {
  args: { topics: [] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: '主題' }),
    ).toBeDisabled()
  },
}

/** 自訂範圍 with days in the URL: two date fields. */
export const CustomRange: Story = {
  args: {
    search: { ...articleListDefaults, from: '2026-07-01', to: '2026-07-31' },
  },
  play: async ({ canvasElement }) => {
    // The mobile row is in the DOM too, hidden by CSS.
    const desktop = within(
      within(canvasElement).getByRole('region', { name: '篩選' }),
    )
    await expect(desktop.getByLabelText('從')).toHaveValue('2026-07-01')
    await expect(desktop.getByLabelText('到')).toHaveValue('2026-07-31')
  },
}

/** The 查核回應 tab of a user page: its own name for one 排序 choice, and no 篩選條件. */
export const UserPage: Story = {
  args: {
    search: { ...articleListDefaults, sort: 'last-replied' },
    statuses: [],
    sorts: USER_REPLY_SORTS,
    sortLabels: USER_REPLY_SORT_LABELS,
    groups: ['media', 'replyType', 'topic'],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('combobox', { name: '排序' }),
    ).toHaveTextContent('最近有人回應')
    await expect(canvas.queryByRole('group', { name: '篩選條件' })).toBeNull()
  },
}

/** A page with no badge rows: 時間 and 排序 only. */
export const NoBadgeRows: Story = {
  args: { groups: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('group', { name: '格式' })).toBeNull()
    await expect(canvas.getByRole('combobox', { name: '時間' })).toBeVisible()
  },
}

/** A page with a fixed order. */
export const NoSort: Story = {
  args: { sorts: [] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByRole('combobox', { name: '排序' }),
    ).toBeNull()
  },
}

/** Mobile: choices in the panel apply only with 顯示 N 則結果. */
export const Mobile: Story = {
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    // The panel is in a portal, outside the canvas.
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole('button', { name: '篩選' }))
    const panel = within(await body.findByRole('dialog', { name: '篩選' }))
    await userEvent.click(panel.getByRole('button', { name: '圖片' }))
    await expect(args.onChange).not.toHaveBeenCalled()
    await userEvent.click(panel.getByRole('button', { name: /12/ }))
    await expect(args.onChange).toHaveBeenCalledOnce()
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull())
    await expect(
      canvas.getByRole('button', { name: '篩選（1）' }),
    ).toBeInTheDocument()
  },
}
