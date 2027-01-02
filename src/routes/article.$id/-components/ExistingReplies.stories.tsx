import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'

import { ExistingReplies } from './ExistingReplies'
import type { Meta, StoryObj } from '@storybook/tanstack-react'
import type { ExistingReply } from '../-existingReplies'

const LONG_TEXT =
  '這則訊息從 2008 年就開始流傳，內容並不正確。醫師表示，目前沒有研究支持這種說法，身體不舒服時應該儘快就醫，不要自行嘗試偏方。'.repeat(
    5,
  )

const replies: Array<ExistingReply> = [
  {
    id: 'r1',
    type: 'RUMOR',
    text: LONG_TEXT,
    article: { id: 'a1', text: LONG_TEXT, articleType: 'TEXT' },
  },
  {
    id: 'r2',
    type: 'NOT_ARTICLE',
    text: '這是私人對話。',
    article: {
      id: 'a2',
      text: '',
      articleType: 'IMAGE',
      thumbnailUrl: new URL(
        '../../../components/__fixtures__/og-image.jpg',
        import.meta.url,
      ).href,
    },
  },
]

const meta = {
  title: 'article/ExistingReplies',
  component: ExistingReplies,
  parameters: {
    docs: {
      description: {
        component:
          'The 使用既有回應 editor on /article/:id/reply/existing: what to search in and the keyword, then the replies to reuse. 直接用此回應 asks once more, since the reply is public right away.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="bg-surface-raised p-spacing-16">
        <Story />
      </div>
    ),
  ],
  args: {
    replies,
    failed: false,
    onRetry: fn(),
    search: { q: '', source: 'messages' },
    onSearch: fn(),
    onUse: fn(),
  },
} satisfies Meta<typeof ExistingReplies>

export default meta
type Story = StoryObj<typeof meta>

const useButtons = (canvasElement: HTMLElement) =>
  within(canvasElement).getAllByRole('button', { name: '直接用此回應' })

/** 直接用此回應 opens a dialog; 取消 sends nothing. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('status')).toHaveTextContent('2')
    const [link] = canvas.getAllByRole('link', { name: /新分頁看原文/ })
    await expect(link).toHaveAttribute('href', '/article/a1')
    await expect(link).toHaveAttribute('target', '_blank')

    const [, second] = useButtons(canvasElement)
    await userEvent.click(second!)
    let dialog = within(await screen.findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await expect(args.onUse).not.toHaveBeenCalled()

    await userEvent.click(second!)
    dialog = within(await screen.findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: '直接用此回應' }))
    await expect(args.onUse).toHaveBeenCalledWith('r2')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  },
}

/** Enter searches, as does changing what to search in; 清除 goes back to the suggestions. */
export const Search: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const box = canvas.getByRole('searchbox')
    await userEvent.type(box, ' 疫苗{Enter}')
    await expect(args.onSearch).toHaveBeenLastCalledWith({
      q: '疫苗',
      source: 'messages',
    })
    await userEvent.clear(box)
    await userEvent.type(box, '口罩')
    await userEvent.click(canvas.getByRole('combobox'))
    await userEvent.click(
      await screen.findByRole('option', { name: '全部回應' }),
    )
    await expect(args.onSearch).toHaveBeenLastCalledWith({
      q: '口罩',
      source: 'replies',
    })
    await userEvent.click(canvas.getByRole('button', { name: '清除' }))
    await expect(box).toHaveValue('')
    await expect(box).toHaveFocus()
    await expect(args.onSearch).toHaveBeenLastCalledWith({
      q: '',
      source: 'messages',
    })
  },
}

/** While one is being added, no other can be. */
export const Using: Story = {
  args: { usingReplyId: 'r1' },
  play: async ({ canvasElement, args }) => {
    for (const button of useButtons(canvasElement)) {
      await expect(button).toHaveAttribute('aria-disabled', 'true')
    }
    await expect(args.onUse).not.toHaveBeenCalled()
  },
}

export const UseFailed: Story = {
  args: { failedReplyId: 'r1' },
  play: async ({ canvasElement }) => {
    const [first, second] = within(canvasElement).getAllByRole('article')
    await expect(within(first!).getByRole('alert')).toHaveTextContent(
      '回應沒有送出',
    )
    await expect(within(second!).queryByRole('alert')).toBeNull()
  },
}

export const Loading: Story = { args: { replies: undefined } }

export const NoSuggestions: Story = { args: { replies: [] } }

export const NoResults: Story = {
  args: { replies: [], search: { q: '疫苗', source: 'replies' } },
}

export const LoadFailed: Story = {
  args: { replies: undefined, failed: true },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: '重試' }),
    )
    await expect(args.onRetry).toHaveBeenCalled()
  },
}
