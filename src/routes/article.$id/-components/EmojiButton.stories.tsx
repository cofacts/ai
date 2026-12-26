import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'

import { EmojiButton } from './EmojiButton'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'article/EmojiButton',
  component: EmojiButton,
  parameters: {
    docs: {
      description: {
        component:
          'The emoji button of the reply editor toolbar (Penpot icon Add Reaction). Penpot does not draw its popup: a short grid, instead of the full emoji-mart picker of rumors-site.',
      },
    },
  },
  args: {
    className: 'flex size-[36px] items-center justify-center',
    onPick: fn(),
  },
} satisfies Meta<typeof EmojiButton>

export default meta

/** A pick closes the popup and leaves the focus to onPick; Esc goes back to the button. */
export const Default: StoryObj<typeof meta> = {
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole('button', {
      name: '加入表情符號',
    })
    await userEvent.click(button)
    await userEvent.click(await screen.findByRole('button', { name: '✅' }))
    await expect(args.onPick).toHaveBeenCalledWith('✅')
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    await userEvent.click(button)
    await screen.findByRole('dialog')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(button).toHaveFocus())
  },
}
