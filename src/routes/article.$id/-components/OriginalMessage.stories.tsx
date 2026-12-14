import { useState } from 'react'
import { expect, userEvent, within } from 'storybook/test'

import { OriginalMessage } from './OriginalMessage'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const MESSAGE = Array.from(
  { length: 12 },
  (_, i) =>
    `${i + 1}. 網傳「每天空腹喝檸檬水可以抗癌，請轉給家人，多一個人知道就多一個人受益。」`,
).join('\n\n')

const meta = {
  title: 'article/OriginalMessage',
  component: OriginalMessage,
  parameters: {
    layout: 'fullscreen',
    penpot: { board: 'Content/OriginalMessage, OriginalMessage-Mobile' },
    docs: {
      description: {
        component:
          'Penpot Content/OriginalMessage (State: Collapsed / Expanded), the bar over the reply editor pages. Deviation: the excerpt is text-secondary, since text-tertiary on surface-selected is below 4.5:1.',
      },
    },
  },
  args: {
    excerpt: MESSAGE.slice(0, 100),
    open: false,
    onOpenChange: () => {},
    children: <p className="text-type-body-m whitespace-pre-wrap">{MESSAGE}</p>,
  },
  render: function Render(args) {
    const [open, setOpen] = useState(args.open)
    return <OriginalMessage {...args} open={open} onOpenChange={setOpen} />
  },
} satisfies Meta<typeof OriginalMessage>

export default meta
type Story = StoryObj<typeof meta>

export const Collapsed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const bar = canvas.getByRole('button', { name: /^原始訊息/ })
    await expect(bar).toHaveAttribute('aria-expanded', 'false')
    await expect(canvas.queryByRole('region')).not.toBeInTheDocument()
  },
}

/** The message scrolls inside its box, which the keyboard can reach. */
export const Expanded: Story = {
  args: { open: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const box = canvas.getByRole('region', { name: '原始訊息' })
    await expect(box.scrollHeight).toBeGreaterThan(box.clientHeight)
    await userEvent.tab()
    await expect(
      canvas.getByRole('button', { name: '關閉瀏覽原始訊息' }),
    ).toHaveFocus()
    await userEvent.tab()
    await expect(box).toHaveFocus()
  },
}
