// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { ChatInput } from '../ChatInput'
import type { EditingMessage } from '../ChatInput'

vi.mock('@tanstack/react-router', () => ({ useBlocker: () => undefined }))

afterEach(cleanup)

const editing: EditingMessage = {
  eventId: 'ev1',
  text: 'old text',
  attachments: [
    {
      fileData: {
        fileUri: 'gs://b/a.png',
        mimeType: 'image/png',
        displayName: 'user-upload-a.png',
      },
    },
  ],
}

/** The parent's part: owns the edit, as ChatArea does. */
function Harness({
  onSend = vi.fn(),
  onConfirmEdit,
  isStreaming = false,
}: {
  onSend?: () => void
  onConfirmEdit: (text: string) => Promise<boolean>
  isStreaming?: boolean
}) {
  const [edit, setEdit] = useState<EditingMessage | null>(null)
  return (
    <>
      <button onClick={() => setEdit(editing)}>start edit</button>
      <ChatInput
        sessionId="s"
        onSend={onSend}
        isStreaming={isStreaming}
        editing={edit}
        onCancelEdit={() => setEdit(null)}
        onConfirmEdit={async (text) => {
          const ok = await onConfirmEdit(text)
          if (ok) setEdit(null)
          return ok
        }}
      />
    </>
  )
}

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox')

const sendButton = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: '送出修改' })

describe('ChatInput edit mode', () => {
  test('loads the message, shows its files read-only, and cancel restores the draft', () => {
    render(<Harness onConfirmEdit={vi.fn()} />)
    fireEvent.change(box(), { target: { value: 'my draft' } })
    fireEvent.click(screen.getByText('start edit'))

    expect(screen.getByText('正在編輯先前的訊息')).toBeTruthy()
    expect(box().value).toBe('old text')
    expect(screen.getByTitle('a.png')).toBeTruthy()
    // No way to add or remove files.
    expect(screen.queryByTitle('附加檔案')).toBeNull()
    expect(screen.queryByRole('button', { name: /移除/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByText('正在編輯先前的訊息')).toBeNull()
    expect(box().value).toBe('my draft')
    expect(screen.getByTitle('附加檔案')).toBeTruthy()
  })

  test('sending asks first; confirming edits, cancelling does not', async () => {
    const onConfirmEdit = vi.fn(() => Promise.resolve(true))
    render(<Harness onConfirmEdit={onConfirmEdit} />)
    fireEvent.click(screen.getByText('start edit'))
    fireEvent.change(box(), { target: { value: 'new text' } })
    fireEvent.click(screen.getByRole('button', { name: '送出修改' }))

    const dialog = await screen.findByRole('dialog', {
      name: '退回到這則訊息之前？',
    })
    expect(
      within(dialog).getByText(
        '這則訊息之後的對話會被捨棄，並從修改後的訊息重新進行。',
      ),
    ).toBeTruthy()
    expect(onConfirmEdit).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(onConfirmEdit).not.toHaveBeenCalled()
    expect(box().value).toBe('new text')

    fireEvent.click(screen.getByRole('button', { name: '送出修改' }))
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: '確定',
      }),
    )
    await waitFor(() => expect(onConfirmEdit).toHaveBeenCalledWith('new text'))
    // Done: edit mode closes.
    await waitFor(() =>
      expect(screen.queryByText('正在編輯先前的訊息')).toBeNull(),
    )
  })

  test('a refused edit stays open with the text', async () => {
    const onConfirmEdit = vi.fn(() => Promise.resolve(false))
    render(<Harness onConfirmEdit={onConfirmEdit} />)
    fireEvent.click(screen.getByText('start edit'))
    fireEvent.change(box(), { target: { value: 'new text' } })
    fireEvent.keyDown(box(), { key: 'Enter' })
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: '確定',
      }),
    )
    await waitFor(() => expect(onConfirmEdit).toHaveBeenCalled())
    expect(screen.getByText('正在編輯先前的訊息')).toBeTruthy()
    expect(box().value).toBe('new text')
    await waitFor(() => expect(sendButton().disabled).toBe(false))
  })

  test('works while a reply streams; attaching stays open outside edit mode', () => {
    render(<Harness onConfirmEdit={vi.fn()} isStreaming />)
    expect(box().disabled).toBe(false)
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: '附加檔案' })
        .disabled,
    ).toBe(false)
    fireEvent.click(screen.getByText('start edit'))
    expect(box().disabled).toBe(false)
    expect(sendButton().disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(box().disabled).toBe(false)
  })

  test('an empty edit cannot be sent', () => {
    render(<Harness onConfirmEdit={vi.fn()} />)
    fireEvent.click(screen.getByText('start edit'))
    fireEvent.change(box(), { target: { value: '  ' } })
    expect(sendButton().disabled).toBe(true)
  })
})

describe('ChatInput while a reply streams', () => {
  const stopButton = () => screen.getByRole('button', { name: '停止' })

  test('empty input: the button stops; with text it sends (Enter too)', () => {
    const onSend = vi.fn()
    const onStop = vi.fn()
    render(
      <ChatInput sessionId="s1" onSend={onSend} onStop={onStop} isStreaming />,
    )
    fireEvent.click(stopButton())
    expect(onStop).toHaveBeenCalledTimes(1)

    fireEvent.change(box(), { target: { value: 'one more thing' } })
    expect(screen.queryByRole('button', { name: '停止' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '送出' }))
    expect(onSend).toHaveBeenCalledWith('one more thing', [])
    expect(box().value).toBe('')

    fireEvent.change(box(), { target: { value: 'second' } })
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(onSend).toHaveBeenLastCalledWith('second', [])
    expect(onStop).toHaveBeenCalledTimes(1)
  })

  test('a refused send gives the text back', async () => {
    const onSend = vi.fn(() => Promise.resolve(false))
    render(<ChatInput sessionId="s2" onSend={onSend} isStreaming />)
    fireEvent.change(box(), { target: { value: 'kept' } })
    fireEvent.keyDown(box(), { key: 'Enter' })
    await waitFor(() => expect(box().value).toBe('kept'))
  })

  test('ArrowUp in an empty input takes the last waiting message back', () => {
    const onRecallPending = vi.fn()
    render(
      <ChatInput
        sessionId="s3"
        onSend={vi.fn()}
        isStreaming
        onRecallPending={onRecallPending}
      />,
    )
    fireEvent.keyDown(box(), { key: 'ArrowUp' })
    expect(onRecallPending).toHaveBeenCalledTimes(1)

    // Not with text in the input: ArrowUp moves the caret.
    fireEvent.change(box(), { target: { value: 'typed' } })
    box().setSelectionRange(0, 0)
    fireEvent.keyDown(box(), { key: 'ArrowUp' })
    expect(onRecallPending).toHaveBeenCalledTimes(1)
  })

  test('ArrowUp does nothing without waiting messages', () => {
    render(<ChatInput sessionId="s4" onSend={vi.fn()} isStreaming />)
    fireEvent.keyDown(box(), { key: 'ArrowUp' })
    expect(box().value).toBe('')
  })

  test('a message taken back goes before the draft, once per nonce', () => {
    const { rerender } = render(<ChatInput sessionId="s5" onSend={vi.fn()} />)
    fireEvent.change(box(), { target: { value: 'my draft' } })
    rerender(
      <ChatInput
        sessionId="s5"
        onSend={vi.fn()}
        prefill={{ text: 'taken back', nonce: 1 }}
      />,
    )
    expect(box().value).toBe('taken back\n\nmy draft')
    rerender(
      <ChatInput
        sessionId="s5"
        onSend={vi.fn()}
        prefill={{ text: 'taken back', nonce: 1 }}
      />,
    )
    expect(box().value).toBe('taken back\n\nmy draft')
  })

  test('while streaming: attach button, paste and drop work, and a file alone can be sent', () => {
    const onSend = vi.fn()
    render(<ChatInput sessionId="s6" onSend={onSend} isStreaming />)
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: '附加檔案' })
        .disabled,
    ).toBe(false)
    const file = new File(['x'], 'p.png', { type: 'image/png' })
    fireEvent.paste(box(), {
      clipboardData: {
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }],
      },
    })
    expect(screen.getByText(/Pasted image/)).toBeTruthy()
    const dropped = new File(['y'], 'd.pdf', { type: 'application/pdf' })
    fireEvent.drop(box().parentElement!, {
      dataTransfer: { files: [dropped], types: ['Files'] },
    })
    expect(screen.getByText('d.pdf')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '送出' }))
    expect(onSend).toHaveBeenCalledWith('', [
      expect.objectContaining({ name: expect.stringContaining('Pasted') }),
      dropped,
    ])
  })

  test('a message taken back brings its uploaded files as removable pills, and sends them as references', () => {
    const onSend = vi.fn()
    const ref = {
      kind: 'uploaded' as const,
      name: 'user-upload-a.png',
      mimeType: 'image/png',
      fileUri: 'gs://b/x/user-upload-a.png/0',
    }
    const own = new File(['x'], 'own.png', { type: 'image/png' })
    const { rerender } = render(<ChatInput sessionId="s7" onSend={onSend} />)
    rerender(
      <ChatInput
        sessionId="s7"
        onSend={onSend}
        prefill={{ text: 'back', attachments: [ref, own], nonce: 1 }}
      />,
    )
    expect(box().value).toBe('back')
    expect(screen.getByText('a.png')).toBeTruthy() // prefix not shown
    expect(screen.getByText('own.png')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '移除 own.png' }))
    expect(screen.queryByText('own.png')).toBeNull()
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(onSend).toHaveBeenCalledWith('back', [ref])
  })

  test('a refused send gives the files back too', async () => {
    const onSend = vi.fn(() => Promise.resolve(false))
    render(<ChatInput sessionId="s8" onSend={onSend} isStreaming />)
    const file = new File(['x'], 'p.png', { type: 'image/png' })
    fireEvent.change(
      document.querySelector<HTMLInputElement>('input[type=file]')!,
      { target: { files: [file] } },
    )
    fireEvent.click(screen.getByRole('button', { name: '送出' }))
    expect(screen.queryByText('p.png')).toBeNull()
    await waitFor(() => expect(screen.getByText('p.png')).toBeTruthy())
  })
})
