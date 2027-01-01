import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import { ReplyRequestForm } from './ReplyRequestForm'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const USER = {
  name: '查核小幫手',
  avatarUrl: null,
  avatarType: null,
  avatarData: null,
}

const LONG_REASON =
  '我搜尋了臉書和 Google，這段文字最早出現在 2020 年的內容農場，之後被改寫成不同版本在 LINE 群組流傳。原文提到的「美國軍人運動會」段落與當時的新聞報導不符，鐘南山院士本人也沒有說過病毒源自美國。'

const meta = {
  title: 'article/ReplyRequestForm',
  component: ReplyRequestForm,
  parameters: {
    penpot: { board: 'MessagePage-1440 / MessagePage-原始訊息' },
    docs: {
      description: {
        component:
          '補充想法 under 網友回報補充 on /article/:id (Penpot MessagePage-1440, block Comment). Deviations, to confirm with the designer (cofacts/ai#209): a Textarea instead of the single-line Input, since a 補充 needs at least 80 characters; the character count; the error, sent and update states; and 登入後補充 for a logged-out visitor.',
      },
    },
  },
  args: {
    user: USER,
    ownReason: null,
    onSubmit: fn(async () => {}),
    onLogin: fn(),
  },
} satisfies Meta<typeof ReplyRequestForm>

export default meta
type Story = StoryObj<typeof meta>

/** Too short: 送出 says how many characters are missing, linked to the field. */
export const TooShort: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const field = canvas.getByRole('textbox', { name: '補充想法' })
    await userEvent.type(field, '這是假的')
    await userEvent.click(canvas.getByRole('button', { name: '送出' }))
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(field).toHaveAccessibleDescription(/還差 76 字/)
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

/** Long enough: 送出 saves it and says so. */
export const Submit: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const field = canvas.getByRole('textbox', { name: '補充想法' })
    await userEvent.click(field)
    await userEvent.paste(LONG_REASON)
    await userEvent.click(canvas.getByRole('button', { name: '送出' }))
    await expect(args.onSubmit).toHaveBeenCalledWith(LONG_REASON)
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent('已送出你的補充'),
    )
  },
}

/** Saving failed: the error is shown and linked to the field. */
export const Failed: Story = {
  args: {
    onSubmit: fn(() => Promise.reject(new Error('rumors-api is down'))),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('textbox', { name: '補充想法' }))
    await userEvent.paste(LONG_REASON)
    await userEvent.click(canvas.getByRole('button', { name: '送出' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      '送出失敗，請稍後再試。',
    )
  },
}

/** The user has a 補充: the form starts with it, and 更新 works once it changes. */
export const Update: Story = {
  args: { ownReason: LONG_REASON },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const field = canvas.getByRole('textbox', { name: '修改你的補充' })
    await expect(field).toHaveValue(LONG_REASON)
    const update = canvas.getByRole('button', { name: '更新' })
    await expect(update).toBeDisabled()
    await userEvent.type(field, '補上一句。')
    await expect(update).toBeEnabled()
  },
}

/** Back from logging in again: the text that wasn't sent, not the saved 補充. */
export const Draft: Story = {
  args: { ownReason: LONG_REASON, draft: `${LONG_REASON}補上一句。` },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('textbox', { name: '修改你的補充' }),
    ).toHaveValue(`${LONG_REASON}補上一句。`)
    await expect(canvas.getByRole('button', { name: '更新' })).toBeEnabled()
  },
}

/** Logged out: the hint and a login button instead of the field. */
export const LoggedOut: Story = {
  args: { user: null },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('textbox')).not.toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: '登入後補充' }))
    await expect(args.onLogin).toHaveBeenCalled()
  },
}
