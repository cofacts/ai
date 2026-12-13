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

  test('works while a reply streams; normal mode stays locked', () => {
    render(<Harness onConfirmEdit={vi.fn()} isStreaming />)
    expect(box().disabled).toBe(true)
    fireEvent.click(screen.getByText('start edit'))
    expect(box().disabled).toBe(false)
    expect(sendButton().disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(box().disabled).toBe(true)
  })

  test('an empty edit cannot be sent', () => {
    render(<Harness onConfirmEdit={vi.fn()} />)
    fireEvent.click(screen.getByText('start edit'))
    fireEvent.change(box(), { target: { value: '  ' } })
    expect(sendButton().disabled).toBe(true)
  })
})
