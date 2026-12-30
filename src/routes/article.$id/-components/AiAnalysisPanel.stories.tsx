import { useState } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import { viewportOptions } from '../../../../.storybook/viewports'
import { AiAnalysisPanel } from './AiAnalysisPanel'
import type { AiReplyVote } from '../-related.functions'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

/** Penpot's sample AI reply. */
const aiText =
  '這則訊息中需要特別留意的地方包括以下幾點：\n1. 資料來源：訊息中提到了一位老年科主任的口述實錄，但沒有提供具體的出處或來源，讀者需要注意資訊的可信度。\n2. 故事真實性：訊息中描述了三個老人的故事，這些故事是否真實並未有證據證明，讀者需要保持懷疑態度。\n3. 偏見與情感煽動：訊息中強調了「慢慢來」對老人的危害，並強調了家屬應該如何照顧老人，這可能存在情感煽動的成分，讀者需要客觀看待。\n4. 醫療建議：訊息中提到了一些醫療建議和康復計劃，讀者在閱讀時應該謹慎對待這些建議，最好諮詢專業醫護人員的意見。'

const meta = {
  title: 'article/AiAnalysisPanel',
  component: AiAnalysisPanel,
  parameters: {
    layout: 'fullscreen',
    penpot: { component: 'Content/AIAnalysisPanel' },
    viewport: { options: viewportOptions },
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[754px] bg-surface-raised p-spacing-16">
        <Story />
      </div>
    ),
  ],
  args: {
    id: 'ai-analysis',
    text: aiText,
    discussHref: '/ai?article=AVqVwjqQyrCAoOCrjS5G',
    voting: {
      vote: 0,
      onVote: fn(),
      onComment: fn(),
    },
  },
} satisfies Meta<typeof AiAnalysisPanel>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Penpot's panel: the AI reply, 「與 Cofacts AI 討論」 and 👍 / 👎. The heading
 * folds the panel.
 */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('region', { name: 'AI 自動分析' }),
    ).toHaveAttribute('id', 'ai-analysis')
    await expect(
      canvas.getByRole('link', { name: '與 Cofacts AI 討論' }),
    ).toHaveAttribute('href', args.discussHref)

    const toggle = canvas.getByRole('button', { name: 'AI 自動分析' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(toggle)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(canvas.queryByRole('link')).toBeNull()
    await userEvent.click(toggle)
    await expect(canvas.getByRole('link')).toBeVisible()
  },
}

/**
 * 👍, then a comment: the popover asks for one, 送出 stays disabled until
 * there is text, and pressing 👍 again takes the vote back.
 */
export const Voting: Story = {
  render: function Render(args) {
    const [vote, setVote] = useState<AiReplyVote>(0)
    return (
      <AiAnalysisPanel
        {...args}
        voting={{
          ...args.voting!,
          vote,
          onVote: (next) => {
            setVote(next)
            args.voting!.onVote(next)
          },
        }}
      />
    )
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const up = canvas.getByRole('button', { name: '有幫助' })
    await expect(up).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(up)
    await expect(args.voting!.onVote).toHaveBeenLastCalledWith(1)
    await expect(up).toHaveAttribute('aria-pressed', 'true')
    const field = await body.findByLabelText('有什麼想補充的嗎？')
    const send = body.getByRole('button', { name: '送出' })
    await expect(send).toBeDisabled()
    await userEvent.type(field, '條列清楚')
    await userEvent.click(send)
    await expect(args.voting!.onComment).toHaveBeenCalledWith('條列清楚')
    await waitFor(() =>
      expect(body.queryByLabelText('有什麼想補充的嗎？')).toBeNull(),
    )

    await userEvent.click(up)
    await expect(args.voting!.onVote).toHaveBeenLastCalledWith(0)
    await expect(up).toHaveAttribute('aria-pressed', 'false')
  },
}

/** 👎 chosen, after the comment: the thanks is a status message. */
export const VotedDown: Story = {
  args: {
    voting: {
      vote: -1,
      onVote: fn(),
      onComment: fn(),
      statusMessage: '感謝你的回饋。',
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('button', { name: '沒幫助' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(canvas.getByRole('status')).toHaveTextContent('感謝你的回饋。')
  },
}

/** Voting is off (no Langfuse key on this deploy): no 👍 / 👎. */
export const WithoutVoting: Story = {
  args: { voting: undefined },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByRole('button', { name: '有幫助' }),
    ).toBeNull()
  },
}

/**
 * The message already has fact-check replies: the panel starts folded, as on
 * rumors-site (`defaultExpand={replyCount === 0}`).
 */
export const Folded: Story = {
  args: { defaultExpanded: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const toggle = canvas.getByRole('button', { name: 'AI 自動分析' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(
      canvas.queryByRole('link', { name: '與 Cofacts AI 討論' }),
    ).toBeNull()
    await userEvent.click(toggle)
    await expect(
      canvas.getByRole('link', { name: '與 Cofacts AI 討論' }),
    ).toBeVisible()
  },
}
