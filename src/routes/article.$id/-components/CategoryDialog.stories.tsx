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
          "**Not in Penpot**: no board in Cofacts-2026 has it (checked in #203). 「分類建議」 on /article/:id opens it: rumors-site's AddCategoryDialog, where one marks categories and agrees or disagrees with them. Designed in Storybook (December 2026): 目前分類 as cards with ReactionGroup votes, 新增分類 as rows split by lines, each with a ＋ button.",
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
        description: '和政治人物、政黨、選舉相關的說法。',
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
    onShowReasons: fn(),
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

/** 目前分類 as cards with ReactionGroup votes, then 新增分類 as rows split by lines, each with a ＋ button. */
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

    // 看範例, in both lists, opens /articles filtered by that category.
    for (const [name, id] of [
      ['保健秘訣、食品安全', 'c-health'],
      ['有意義但不是闢謠的資訊', 'c-other'],
    ]) {
      await expect(
        dialog.getByRole('link', { name: new RegExp(`^看範例\\s*：${name}$`) }),
      ).toHaveAttribute('href', `/articles?topic=${id}`)
    }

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

/**
 * Many categories left to mark, as on the real site: 新增分類 lists each with
 * its description. Category names are real; descriptions are placeholders.
 */
export const ManyCategories: Story = {
  args: {
    categories: [
      ...meta.args.categories,
      ...(
        [
          [
            'c-scam',
            '免費訊息詐騙',
            '假稱免費送貼圖、禮券或補助，騙人點連結或留個資的訊息。',
          ],
          [
            'c-china',
            '中國影響力',
            '和中國政府、媒體或組織有關，可能影響台灣輿論的訊息。',
          ],
          ['c-gender', '性別議題', '和性別平等、性別認同、同婚相關的說法。'],
          ['c-world', '國際時事', '其他國家發生的事件或國際局勢。'],
          ['c-science', '科學研究', '引用研究、實驗或科學發現的說法。'],
          ['c-env', '環保、能源', '和環境保護、氣候、能源政策相關的說法。'],
          [
            'c-policy',
            '優惠措施、新法規、政策宣導',
            '政府的補助、優惠、新規定或政策說明。常見於「某日起開始罰款」「某某補助快去申請」這類轉傳。',
          ],
          [
            'c-petition',
            '連署、集氣、協尋、捐贈',
            '請大家連署、轉傳協尋、捐款或捐物資的訊息。',
          ],
          ['c-ad', '商業廣告', '推銷商品或服務的訊息。'],
          ['c-farm', '農林漁牧政策', '和農業、漁業、畜牧業政策相關的說法。'],
          ['c-cross', '跨國互動', '台灣和其他國家之間的外交、貿易或交流。'],
          [
            'c-covid',
            'COVID-19 疫情',
            '和 COVID-19 病毒、疫苗、防疫措施相關的說法。',
          ],
          ['c-none', '沒有說明的分類', null],
        ] as const
      ).map(
        ([id, title, description]): CategoryOptionData => ({
          id,
          title,
          description,
          marked: false,
          canUnmark: false,
        }),
      ),
    ],
  },
}

/**
 * Try it: marking, unmarking, 同意, 不同意 and 看理由 all work, with the state kept
 * in the story as the page keeps it. Starts from ManyCategories' list.
 */
export const Interactive: Story = {
  args: { categories: ManyCategories.args?.categories },
  render: function Render(args) {
    const [categories, setCategories] = useState(args.categories ?? [])
    const [disagreeingId, setDisagreeingId] = useState<string | null>(null)
    const [reasonsId, setReasonsId] = useState<string | null>(null)
    const [statusMessage, setStatusMessage] = useState<string | null>(null)

    const update = (
      categoryId: string,
      change: (category: CategoryOptionData) => CategoryOptionData,
    ) =>
      setCategories((all) =>
        all.map((category) =>
          category.id === categoryId ? change(category) : category,
        ),
      )
    const vote = (categoryId: string, value: 'UPVOTE' | 'DOWNVOTE') =>
      update(categoryId, (category) => {
        const was = category.ownVote
        return {
          ...category,
          ownVote: value,
          positiveFeedbackCount:
            (category.positiveFeedbackCount ?? 0) +
            (value === 'UPVOTE' ? 1 : 0) -
            (was === 'UPVOTE' ? 1 : 0),
          negativeFeedbackCount:
            (category.negativeFeedbackCount ?? 0) +
            (value === 'DOWNVOTE' ? 1 : 0) -
            (was === 'DOWNVOTE' ? 1 : 0),
        }
      })

    return (
      <CategoryDialog
        {...args}
        categories={categories}
        statusMessage={statusMessage}
        disagreeingId={disagreeingId}
        reasonsId={reasonsId}
        disagreements={[
          { id: 'd1', comment: '這是政治新聞。', userName: '小明' },
        ]}
        reasons={[{ id: 'd1', comment: '這是政治新聞。', userName: '小明' }]}
        onMark={(categoryId) => {
          update(categoryId, (category) => ({
            ...category,
            marked: true,
            canUnmark: true,
          }))
          setStatusMessage('已標記分類。')
        }}
        onUnmark={(categoryId) => {
          update(categoryId, (category) => ({
            ...category,
            marked: false,
            canUnmark: false,
          }))
          setStatusMessage('已取消標記。')
        }}
        onAgree={(categoryId) => {
          vote(categoryId, 'UPVOTE')
          setDisagreeingId(null)
          setStatusMessage('感謝你的回饋。')
        }}
        onStartDisagree={(categoryId) => {
          setDisagreeingId(categoryId)
          setReasonsId(null)
          setStatusMessage(null)
        }}
        onCancelDisagree={() => setDisagreeingId(null)}
        onDisagree={(categoryId) => {
          vote(categoryId, 'DOWNVOTE')
          setDisagreeingId(null)
          setStatusMessage('感謝你的回饋。')
        }}
        onShowReasons={setReasonsId}
      />
    )
  },
}

/** 看理由 open: others' reasons for disagreeing, without the form. */
export const Reasons: Story = {
  args: {
    reasonsId: 'c-health',
    reasons: [{ id: 'd1', comment: '這是政治新聞。', userName: '小明' }],
  },
  play: async () => {
    const dialog = await findDialog()
    await expect(dialog.getByText('這是政治新聞。')).toBeInTheDocument()
  },
}

/** The form open on one category and 看理由 on another: each shows its own reasons. */
export const DisagreeingAndReasons: Story = {
  args: {
    categories: [
      ...meta.args.categories,
      {
        id: 'c-scam',
        title: '免費訊息詐騙',
        description: '假稱免費送貼圖、禮券或補助的訊息。',
        marked: true,
        canUnmark: false,
        ownVote: null,
        positiveFeedbackCount: 1,
        negativeFeedbackCount: 1,
      },
    ],
    disagreeingId: 'c-health',
    disagreements: [{ id: 'f1', comment: '這是政治新聞。', userName: '小明' }],
    reasonsId: 'c-scam',
    reasons: [{ id: 'f2', comment: '活動是真的。', userName: '小華' }],
  },
  play: async () => {
    const dialog = await findDialog()
    const card = (name: string) => {
      const item = dialog.getByRole('heading', { name }).closest('li')
      if (!item) throw new Error(`No card for ${name}`)
      return within(item)
    }
    const form = card('保健秘訣、食品安全')
    await expect(form.getByText('這是政治新聞。')).toBeInTheDocument()
    await expect(form.queryByText('活動是真的。')).toBeNull()
    const reasons = card('免費訊息詐騙')
    await expect(reasons.getByText('活動是真的。')).toBeInTheDocument()
    await expect(reasons.queryByText('這是政治新聞。')).toBeNull()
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
    await expect(card.getByText('感謝你的回饋')).toBeInTheDocument()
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
        statusFailed={failed}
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

/** ✕ on the title row closes it, and so does Esc (cofacts/ai#230). */
export const Close: Story = {
  play: async ({ args, userEvent }) => {
    const dialog = await findDialog()
    await userEvent.click(dialog.getByRole('button', { name: '關閉' }))
    await expect(args.onOpenChange).toHaveBeenLastCalledWith(
      false,
      expect.anything(),
    )
    await userEvent.keyboard('{Escape}')
    await expect(args.onOpenChange).toHaveBeenCalledTimes(2)
  },
}
