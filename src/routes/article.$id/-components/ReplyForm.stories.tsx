import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'

import { clearReplyDraft, loadReplyDraft, saveReplyDraft } from '../-replyDraft'
import { ReplyForm } from './ReplyForm'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const ARTICLE_ID = 'story-article'

const meta = {
  title: 'article/ReplyForm',
  component: ReplyForm,
  parameters: {
    backgrounds: { disable: true },
    penpot: {
      board: 'Message-editor-Write Response（撰寫訊息）-1440 / -mobile',
    },
    docs: {
      description: {
        component:
          'The 撰寫新回應 form on /article/:id/reply/new. The draft is kept in the browser per message.',
      },
    },
  },
  args: {
    articleId: ARTICLE_ID,
    user: {
      name: '查核小幫手',
      avatarUrl: null,
      avatarType: null,
      avatarData: null,
    },
    hasReplies: false,
    onSubmit: fn(async () => {}),
    onCancel: fn(),
    onEditorFocus: fn(),
  },
  decorators: [
    (Story) => (
      <div className="bg-surface-raised p-spacing-16">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => clearReplyDraft(ARTICLE_ID),
} satisfies Meta<typeof ReplyForm>

export default meta
type Story = StoryObj<typeof meta>

const textField = (canvas: ReturnType<typeof within>) =>
  canvas.getByRole('textbox', { name: '回應內文' })

/** 不在查證範圍, the starting type, needs no source. A template goes before the text. */
export const OutOfScope: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.queryByRole('textbox', { name: '資料佐證' }),
    ).not.toBeInTheDocument()
    await userEvent.type(textField(canvas), '請改用其他管道。')
    await expect(args.onEditorFocus).toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: '無查證需要' }))
    await expect(textField(canvas)).toHaveValue(
      '訊息與謠言查證無關。\n請改用其他管道。',
    )
    await userEvent.click(canvas.getByRole('button', { name: '送出查核闢謠' }))
    await expect(args.onSubmit).toHaveBeenCalledWith({
      type: 'NOT_ARTICLE',
      text: '訊息與謠言查證無關。\n請改用其他管道。',
      reference: '',
    })
    await waitFor(() => expect(loadReplyDraft(ARTICLE_ID)).toBeNull())
  },
}

/** Every other type needs a source: the form says so and moves to the field. */
export const MissingSource: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('combobox', { name: '回應類型' }))
    await userEvent.click(
      await screen.findByRole('option', { name: '我認為含有不實訊息' }),
    )
    await userEvent.click(canvas.getByRole('button', { name: '送出查核闢謠' }))
    await expect(textField(canvas)).toHaveFocus()
    await expect(textField(canvas)).toHaveAccessibleDescription(
      '請提供回應文字。',
    )
    await userEvent.type(textField(canvas), '沒有這項研究。')
    await userEvent.click(canvas.getByRole('button', { name: '送出查核闢謠' }))
    const source = canvas.getByRole('textbox', { name: '資料佐證' })
    await expect(source).toHaveFocus()
    await expect(source).toHaveAccessibleDescription(/請提供出處。/)
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

/** The list buttons, and Enter carrying the list on; Enter on an empty item ends it. */
export const Lists: Story = {
  beforeEach: () =>
    saveReplyDraft(ARTICLE_ID, {
      type: 'NOT_ARTICLE',
      text: '第一點',
      reference: '',
    }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const numbered = canvas.getByRole('button', { name: '編號清單' })
    await waitFor(() => expect(textField(canvas)).toHaveValue('第一點'))
    await userEvent.click(textField(canvas))
    await userEvent.click(numbered)
    await expect(textField(canvas)).toHaveValue('1. 第一點')
    await expect(textField(canvas)).toHaveFocus()
    await expect(numbered).toHaveAttribute('aria-pressed', 'true')
    await userEvent.keyboard('{Enter}')
    await expect(textField(canvas)).toHaveValue('1. 第一點\n2. ')
    await userEvent.keyboard('{Enter}')
    await expect(textField(canvas)).toHaveValue('1. 第一點\n')
    await waitFor(() =>
      expect(numbered).toHaveAttribute('aria-pressed', 'false'),
    )
  },
}

/** A saved draft comes back, with the sources for 含有個人意見. */
export const Draft: Story = {
  beforeEach: () =>
    saveReplyDraft(ARTICLE_ID, {
      type: 'OPINIONATED',
      text: '這是作者的個人感想。',
      reference: '不同觀點的報導\nhttps://example.com/news',
    }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() =>
      expect(textField(canvas)).toHaveValue('這是作者的個人感想。'),
    )
    await expect(
      canvas.getByRole('textbox', { name: '不同意見出處' }),
    ).toHaveValue('不同觀點的報導\nhttps://example.com/news')
  },
}

/** A failed submit keeps the text and says so. */
export const SubmitFailed: Story = {
  args: {
    hasReplies: true,
    onSubmit: fn(() => Promise.reject(new Error('cofacts-api responded 500'))),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.type(textField(canvas), '測試')
    await userEvent.click(canvas.getByRole('button', { name: '送出查核闢謠' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      '回應沒有送出',
    )
    await expect(textField(canvas)).toHaveValue('測試')
    await expect(
      canvas.getByRole('button', { name: '送出查核闢謠' }),
    ).toBeEnabled()
  },
}
