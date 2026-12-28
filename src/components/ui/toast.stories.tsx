import { useState } from 'react'
import { expect, fn, waitFor, within } from 'storybook/test'

import { Button } from './button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './dialog'
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastIcon,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  Toaster,
  createToastManager,
  useToastManager,
} from './toast'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

type ToastOptions = Parameters<
  ReturnType<typeof createToastManager>['add']
>[0] & { id: string }

const meta = {
  title: 'ui/Toast',
  component: Toaster,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "shadcn's Toast (Base UI) with Cofacts tokens: a short message about something that just happened. The root route renders one `<Toaster />`; show a toast from any event handler with `toast.add({ type, title, description })`. `type` is `success`, `info`, `warning`, `error`, `loading` or nothing, and only picks the icon, so the text must say what happened. It closes after 5 seconds (`timeout`; 0 keeps it open), and the countdown stops while the pointer or the focus is on it. Keyboard: F6 moves the focus to the toasts, Esc closes the focused one. `priority: 'high'` has screen readers read it at once, but hides its buttons from them until the toasts have the focus (F6, which a phone doesn't have), so use it only without an action. Don't put the only copy of something the user needs in a toast.",
      },
    },
  },
} satisfies Meta<typeof Toaster>

export default meta
type Story = StoryObj<typeof meta>

const TYPES: Array<ToastOptions> = [
  { id: 'default', title: '已複製連結' },
  { id: 'success', type: 'success', title: '已送出補充資訊' },
  {
    id: 'info',
    type: 'info',
    title: '影片還在處理中',
    description: '處理好之後，這裡會顯示預覽畫面。',
  },
  {
    id: 'warning',
    type: 'warning',
    title: '對話還在執行中',
    description: '請等回覆完成後再改名。',
  },
  {
    id: 'error',
    type: 'error',
    title: '沒有送出',
    description: '請檢查網路連線後再試一次。',
    actionProps: { children: '重試' },
  },
  { id: 'loading', type: 'loading', title: '正在送出…' },
]

/** The cards of the stack, laid out in the page instead of floating over it. */
function InlineToasts() {
  const { toasts } = useToastManager()
  return toasts.map((item) => (
    <Toast
      key={item.id}
      toast={item}
      swipeDirection={[]}
      className="static h-auto [transform:none] data-expanded:h-auto data-expanded:[transform:none]"
    >
      <ToastContent className="data-behind:opacity-100">
        <ToastIcon type={item.type} />
        <div className="flex min-w-0 flex-1 flex-col">
          <ToastTitle />
          <ToastDescription />
        </div>
        <ToastAction />
        <ToastClose />
      </ToastContent>
    </Toast>
  ))
}

function AddAll() {
  const { add } = useToastManager()
  return (
    <Button
      variant="outline"
      onClick={() => {
        // The newest toast comes first, so add them from the last one.
        for (const item of [...TYPES].reverse())
          add({ ...item, id: undefined, timeout: 0 })
      }}
    >
      顯示全部類型
    </Button>
  )
}

/**
 * Every type side by side, to compare and adjust the look. In the app they float and stack: see
 * the other stories.
 */
export const Types: Story = {
  render: () => (
    <ToastProvider limit={TYPES.length}>
      <div className="flex flex-col items-start gap-spacing-16">
        <AddAll />
        <ToastViewport className="static mx-0 flex w-full flex-col gap-spacing-12">
          <InlineToasts />
        </ToastViewport>
      </div>
    </ToastProvider>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '顯示全部類型' }))
    for (const { title } of TYPES)
      await waitFor(() => expect(canvas.getByText(String(title))).toBeVisible())

    // Hovering must not stack the cards.
    const first = canvas.getByRole('dialog', { name: '已複製連結' })
    const last = canvas.getByRole('dialog', { name: '正在送出…' })
    await userEvent.hover(first)
    await waitFor(() => expect(last).toHaveAttribute('data-expanded'))
    await expect(last.getBoundingClientRect().top).toBeGreaterThan(
      first.getBoundingClientRect().bottom,
    )
    await userEvent.unhover(first)
  },
}

/** Each story has its own manager, so the Docs page doesn't show a toast once per story. */
function ToastDemo({
  label,
  onShow,
}: {
  label: string
  onShow: (toast: ReturnType<typeof createToastManager>) => void
}) {
  const [manager] = useState(() => createToastManager())
  return (
    <div className="min-h-[280px]">
      <Button variant="outline" onClick={() => onShow(manager)}>
        {label}
      </Button>
      <Toaster toastManager={manager} />
    </div>
  )
}

const onRetry = fn()

/** A failed action with a button to try again. */
export const WithAction: Story = {
  render: () => (
    <ToastDemo
      label="送出"
      onShow={(toast) => {
        const id = toast.add({
          type: 'error',
          title: '沒有送出',
          description: '請檢查網路連線後再試一次。',
          actionProps: {
            children: '重試',
            onClick: () => {
              onRetry()
              toast.close(id)
            },
          },
        })
      }}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body)
    onRetry.mockClear()
    await userEvent.click(canvas.getByRole('button', { name: '送出' }))
    await body.findByRole('dialog', { name: '沒有送出' })

    // F6 moves the focus to the toasts, and Tab goes on to the toast and its buttons.
    await userEvent.keyboard('{F6}')
    await expect(body.getByRole('region', { name: '通知' })).toHaveFocus()
    const dialog = await body.findByRole('dialog', { name: '沒有送出' })
    await expect(
      within(dialog).getByRole('button', { name: '關閉' }),
    ).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: '重試' }))
    await expect(onRetry).toHaveBeenCalledOnce()
    await waitFor(() => expect(dialog).not.toBeInTheDocument())

    // Left open for the reviewer to look at.
    await userEvent.click(canvas.getByRole('button', { name: '送出' }))
    await body.findByRole('dialog', { name: '沒有送出' })
  },
}

/** Up to three toasts stack; hover or focus spreads them out. */
export const Stacked: Story = {
  render: () => (
    <ToastDemo
      label="顯示三則"
      onShow={(toast) => {
        for (const item of TYPES.slice(1, 4).reverse())
          toast.add({ ...item, id: undefined, timeout: 0 })
      }}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '顯示三則' }))
    const region = await within(document.body).findByRole('region', {
      name: '通知',
    })
    await waitFor(() =>
      expect(within(region).getAllByRole('dialog')).toHaveLength(3),
    )
    const [newest] = within(region).getAllByRole('dialog')
    if (!newest) throw new Error('No toast')
    await userEvent.hover(newest)
    const close = await within(region).findAllByRole('button', { name: '關閉' })
    await expect(close).toHaveLength(3)

    // Three more push the first three out; the new ones have to be visible.
    await userEvent.click(canvas.getByRole('button', { name: '顯示三則' }))
    await waitFor(() =>
      expect(
        within(region)
          .getAllByRole('dialog')
          .filter((card) => !card.hasAttribute('data-limited')),
      ).toHaveLength(3),
    )
  },
}

/** `toast.promise` updates one toast from loading to success or error. */
export const PromiseToast: Story = {
  render: () => (
    <ToastDemo
      label="送出回報"
      onShow={(toast) => {
        void toast.promise(
          new Promise<void>((resolve) => setTimeout(resolve, 1000)),
          {
            loading: '正在送出…',
            success: '已送出回報',
            error: '沒有送出，請再試一次',
          },
        )
      }}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body)
    await userEvent.click(canvas.getByRole('button', { name: '送出回報' }))
    await expect(await body.findByText('正在送出…')).toBeInTheDocument()
    await expect(
      await body.findByRole(
        'dialog',
        { name: '已送出回報' },
        { timeout: 3000 },
      ),
    ).toBeInTheDocument()
    await expect(body.queryByText('正在送出…')).not.toBeInTheDocument()
  },
}

/** Over an open dialog, Esc closes the focused toast and leaves the dialog open. */
export const OverDialog: Story = {
  render: () => {
    const manager = createToastManager()
    return (
      <div className="min-h-[280px]">
        <Toaster toastManager={manager} />
        <Dialog>
          <DialogTrigger render={<Button variant="outline">開啟視窗</Button>} />
          <DialogContent>
            <DialogTitle>補充資訊</DialogTitle>
            <Button
              onClick={() =>
                manager.add({ type: 'error', title: '沒有送出', timeout: 0 })
              }
            >
              送出
            </Button>
          </DialogContent>
        </Dialog>
      </div>
    )
  },
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body)
    await userEvent.click(canvas.getByRole('button', { name: '開啟視窗' }))
    await userEvent.click(await body.findByRole('button', { name: '送出' }))
    const toastTitle = await body.findByText('沒有送出')
    await userEvent.keyboard('{F6}')
    await userEvent.tab()
    await expect(toastTitle.closest('[data-slot="toast"]')).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(toastTitle).not.toBeInTheDocument())
    await expect(body.getByText('補充資訊')).toBeVisible()
  },
}
