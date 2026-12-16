import { useState } from 'react'
import { expect, fn, waitFor, within } from 'storybook/test'

import { CategoryDialog } from './CategoryDialog'
import type { CategoryOptionData } from './CategoryDialog'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'article/CategoryDialog',
  component: CategoryDialog,
  tags: ['not-in-penpot'],
  parameters: {
    docs: {
      description: {
        component:
          "**Not in Penpot**: no board in Cofacts-2026 has it (checked in #203). 「分類建議」 on /article/:id opens it: rumors-site's AddCategoryDialog, where one marks categories and agrees or disagrees with them. Designed in Storybook (December 2026): 目前分類 as cards with ReactionGroup votes, 新增分類 as Badges.",
      },
    },
  },
  args: {
    open: true,
    onOpenChange: fn(),
    categories: [
      {
        id: 'c-other',
        title: '有意義但不是闢謠的資訊',
        description: '不是謠言，但有參考價值的資訊。',
        marked: false,
        canUnmark: false,
      },
      {
        id: 'c-health',
        title: '保健秘訣、食品安全',
        description: '和健康、飲食相關的說法。',
        marked: true,
        canUnmark: false,
        ownVote: null,
        positiveFeedbackCount: 2,
        negativeFeedbackCount: 1,
      },
      {
        id: 'c-mine',
        title: '政治、政黨',
        marked: true,
        canUnmark: true,
        positiveFeedbackCount: 0,
        negativeFeedbackCount: 0,
      },
    ],
    onMark: fn(),
    onUnmark: fn(),
    onAgree: fn(),
    onStartDisagree: fn(),
    onCancelDisagree: fn(),
    onDisagree: fn(),
  },
} satisfies Meta<typeof CategoryDialog>

export default meta
type Story = StoryObj<typeof meta>

async function findDialog() {
  // The dialog is portaled to <body>, outside the story's canvas.
  const dialog = await within(document.body).findByRole('dialog', {
    name: '為這則訊息分類',
  })
  await waitFor(() => expect(dialog).toBeVisible())
  return within(dialog)
}

/** 目前分類 as cards with ReactionGroup votes, then 新增分類 as Badges. */
export const Default: Story = {
  play: async ({ args, userEvent }) => {
    const dialog = await findDialog()
    const current = within(dialog.getByRole('region', { name: /目前分類/ }))
    const [health, mine] = current
      .getAllByRole('listitem')
      .map((option) => within(option))
    await expect(
      [health, mine].map((option) => option?.getByRole('heading').textContent),
    ).toEqual(['# 保健秘訣、食品安全', '# 政治、政黨'])
    if (!health || !mine) return

    // Counts, not shares.
    await expect(
      health.getByRole('button', { name: /^同意/ }),
    ).toHaveTextContent('2')
    await userEvent.click(health.getByRole('button', { name: /^同意/ }))
    await expect(args.onAgree).toHaveBeenCalledWith('c-health')

    // Marked by the current user: they may unmark it, not vote on it.
    await expect(mine.queryByRole('button', { name: /^同意/ })).toBeNull()
    await userEvent.click(mine.getByRole('button', { name: '取消標記' }))
    await expect(args.onUnmark).toHaveBeenCalledWith('c-mine')

    const add = within(dialog.getByRole('region', { name: '新增分類' }))
    await userEvent.click(
      add.getByRole('button', { name: '標記「有意義但不是闢謠的資訊」' }),
    )
    await expect(args.onMark).toHaveBeenCalledWith('c-other')
  },
}

/** The disagreement form shows why others disagreed, and asks why. */
export const Disagreeing: Story = {
  args: {
    disagreeingId: 'c-health',
    disagreements: [{ id: 'f1', comment: '這是政治新聞。', userName: '小明' }],
  },
  play: async ({ args, userEvent }) => {
    const dialog = await findDialog()
    await expect(dialog.getByText('這是政治新聞。')).toBeInTheDocument()
    const reason = dialog.getByLabelText(
      '為什麼這則訊息不屬於「保健秘訣、食品安全」？',
    )
    await userEvent.type(reason, '和健康無關')
    await userEvent.click(dialog.getByRole('button', { name: '送出不同意' }))
    await expect(args.onDisagree).toHaveBeenCalledWith('c-health', '和健康無關')
  },
}

export const Loading: Story = {
  args: { categories: undefined },
  play: async () => {
    const dialog = await findDialog()
    await expect(dialog.getByText('載入分類中…')).toBeInTheDocument()
  },
}

const health: CategoryOptionData = {
  id: 'c-health',
  title: '保健秘訣、食品安全',
  description: '和健康、飲食相關的說法。',
  marked: true,
  canUnmark: false,
  ownVote: null,
  positiveFeedbackCount: 2,
  negativeFeedbackCount: 1,
}

/**
 * After a vote, the result shows next to the card and is announced (role=status). The story
 * keeps the vote in state, as the page does.
 */
export const Voted: Story = {
  args: { categories: [health] },
  render: function Render(args) {
    const [voted, setVoted] = useState(false)
    return (
      <CategoryDialog
        {...args}
        categories={[
          voted
            ? { ...health, ownVote: 'UPVOTE', positiveFeedbackCount: 3 }
            : health,
        ]}
        statusMessage={voted ? '感謝你的回饋。' : null}
        onAgree={(categoryId) => {
          args.onAgree(categoryId)
          setVoted(true)
        }}
      />
    )
  },
  play: async ({ userEvent }) => {
    const dialog = await findDialog()
    await userEvent.click(dialog.getByRole('button', { name: /^同意/ }))
    await expect(dialog.getByRole('status')).toHaveTextContent('感謝你的回饋。')
    // Shown on the card, so the status line itself is for screen readers only.
    await expect(dialog.getByRole('status')).toHaveClass('sr-only')
    const card = within(dialog.getByRole('listitem'))
    await expect(card.getByText('感謝你的回饋。')).toBeInTheDocument()
  },
}

/** Marking moves the category to a card, and focus follows it there. */
export const Marked: Story = {
  render: function Render(args) {
    const [categories, setCategories] = useState(args.categories)
    return (
      <CategoryDialog
        {...args}
        categories={categories}
        onMark={(categoryId) => {
          args.onMark(categoryId)
          setCategories((current) =>
            current?.map((category) =>
              category.id === categoryId
                ? { ...category, marked: true, canUnmark: true }
                : category,
            ),
          )
        }}
      />
    )
  },
  play: async ({ userEvent }) => {
    const dialog = await findDialog()
    await userEvent.click(
      dialog.getByRole('button', { name: '標記「有意義但不是闢謠的資訊」' }),
    )
    await waitFor(() =>
      expect(
        dialog.getByRole('heading', { name: '有意義但不是闢謠的資訊' }),
      ).toHaveFocus(),
    )
  },
}

/** A failed mark leaves no card to show the result on: it shows above the list. */
export const MarkFailed: Story = {
  render: function Render(args) {
    const [failed, setFailed] = useState(false)
    return (
      <CategoryDialog
        {...args}
        statusMessage={failed ? '沒有成功，請稍後再試。' : null}
        onMark={(categoryId) => {
          args.onMark(categoryId)
          setFailed(true)
        }}
      />
    )
  },
  play: async ({ userEvent }) => {
    const dialog = await findDialog()
    await userEvent.click(
      dialog.getByRole('button', { name: '標記「有意義但不是闢謠的資訊」' }),
    )
    const status = dialog.getByRole('status')
    await expect(status).toHaveTextContent('沒有成功，請稍後再試。')
    await expect(status).not.toHaveClass('sr-only')
  },
}
