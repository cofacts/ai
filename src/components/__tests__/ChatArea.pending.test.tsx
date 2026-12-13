// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { ChatArea } from '../ChatArea'
import type { PendingItem } from '@/lib/runsApi'
import type { WithdrawnMessage } from '@/lib/chatCache'

vi.mock('@tanstack/react-router', () => ({ useBlocker: () => undefined }))

afterEach(cleanup)

const pending: Array<PendingItem> = [
  { id: 'p1', parts: [{ text: 'first waiting' }], createdAt: 1 },
  { id: 'p2', parts: [{ text: 'last waiting' }], createdAt: 2 },
]

function setup(
  withdraw = vi.fn(
    (id: string): Promise<WithdrawnMessage | null> =>
      Promise.resolve({
        text: id === 'p1' ? 'first waiting' : 'last waiting',
        attachments: [],
      }),
  ),
) {
  const onDelete = vi.fn(() => Promise.resolve())
  render(
    <ChatArea
      messages={[]}
      isStreaming
      pending={pending}
      onWithdrawPending={withdraw}
      onDeletePending={onDelete}
      onSendMessage={vi.fn()}
      sessionId={`s-${Math.random()}`}
    />,
  )
  return { withdraw, onDelete }
}

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox')

describe('ChatArea waiting messages', () => {
  test('waiting messages show under the thinking indicator', () => {
    setup()
    expect(screen.getAllByText('等待送出')).toHaveLength(2)
    const thinking = screen.getByText(/正在思考中/)
    const first = screen.getByText('first waiting')
    expect(
      thinking.compareDocumentPosition(first) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  test('編輯 withdraws it into the input', async () => {
    const { withdraw } = setup()
    fireEvent.click(
      screen.getAllByRole('button', { name: '編輯等待送出的訊息' })[0]!,
    )
    await waitFor(() => expect(box().value).toBe('first waiting'))
    expect(withdraw).toHaveBeenCalledWith('p1')
  })

  test('刪除 withdraws without touching the input', async () => {
    const { onDelete } = setup()
    fireEvent.click(
      screen.getAllByRole('button', { name: '刪除等待送出的訊息' })[1]!,
    )
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('p2'))
    expect(box().value).toBe('')
  })

  test('ArrowUp withdraws the last one; a refused withdraw leaves the input alone', async () => {
    const { withdraw } = setup(vi.fn(() => Promise.resolve(null)))
    fireEvent.keyDown(box(), { key: 'ArrowUp' })
    await waitFor(() => expect(withdraw).toHaveBeenCalledWith('p2'))
    expect(box().value).toBe('')
  })

  test('ArrowUp puts the last one in the input', async () => {
    setup()
    fireEvent.keyDown(box(), { key: 'ArrowUp' })
    await waitFor(() => expect(box().value).toBe('last waiting'))
  })

  test('編輯 on a message with files puts its uploaded files in the input', async () => {
    const ref = {
      kind: 'uploaded' as const,
      name: 'user-upload-a.png',
      mimeType: 'image/png',
      fileUri: 'gs://b/x/user-upload-a.png/0',
    }
    const withdraw = vi.fn(() =>
      Promise.resolve({ text: '', attachments: [ref] }),
    )
    setup(withdraw)
    fireEvent.click(
      screen.getAllByRole('button', { name: '編輯等待送出的訊息' })[0]!,
    )
    await waitFor(() => expect(screen.getByText('a.png')).toBeTruthy())
    expect(box().value).toBe('')
  })

  test('uploading messages show below the waiting ones with 上傳中', () => {
    render(
      <ChatArea
        messages={[]}
        isStreaming
        pending={pending}
        uploading={[
          {
            id: 'u1',
            text: 'going up',
            attachments: [new File(['x'], 'f.txt', { type: 'text/plain' })],
          },
        ]}
        onSendMessage={vi.fn()}
        sessionId="su"
      />,
    )
    expect(screen.getByText('上傳中')).toBeTruthy()
    expect(screen.getByText('going up')).toBeTruthy()
  })
})
