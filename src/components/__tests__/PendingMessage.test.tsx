// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PendingMessage, UploadingMessage } from '../PendingMessage'
import type { PendingItem } from '@/lib/runsApi'

afterEach(cleanup)

const item: PendingItem = {
  id: 'p1',
  parts: [
    { text: 'second question' },
    { text: '[SYSTEM] This message was sent at now.' },
  ],
  createdAt: 1,
}

describe('PendingMessage', () => {
  test('shows the text (not the date note) and its label', () => {
    render(<PendingMessage item={item} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('second question')).toBeTruthy()
    expect(screen.queryByText(/\[SYSTEM\]/)).toBeNull()
    expect(screen.getByText('等待送出')).toBeTruthy()
  })

  test('edit and delete buttons call back with the item', () => {
    const onEdit = vi.fn()
    const onDelete = vi.fn()
    render(<PendingMessage item={item} onEdit={onEdit} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button', { name: '編輯等待送出的訊息' }))
    expect(onEdit).toHaveBeenCalledWith(item)
    fireEvent.click(screen.getByRole('button', { name: '刪除等待送出的訊息' }))
    expect(onDelete).toHaveBeenCalledWith(item)
  })

  const withFile: PendingItem = {
    id: 'p2',
    parts: [
      { text: 'look' },
      { text: '[Uploaded Artifact: "user-upload-a.pdf"]' },
      {
        fileData: {
          fileUri: 'gs://b/x/user-upload-a.pdf/0',
          mimeType: 'application/pdf',
          displayName: 'user-upload-a.pdf',
        },
      },
    ],
    createdAt: 1,
  }

  test("another window's message shows its files as chips, without the placeholder", () => {
    render(
      <PendingMessage item={withFile} onEdit={vi.fn()} onDelete={vi.fn()} />,
    )
    expect(screen.getByText('a.pdf')).toBeTruthy()
    expect(screen.queryByText(/Uploaded Artifact/)).toBeNull()
  })

  test("this window's own files show with a local preview", () => {
    const create = vi.fn(() => 'blob:preview')
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }),
    )
    const image = new File(['x'], 'pic.png', { type: 'image/png' })
    render(
      <PendingMessage
        item={withFile}
        files={[image]}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.getByAltText('pic.png').getAttribute('src')).toBe(
      'blob:preview',
    )
    expect(screen.queryByText('a.pdf')).toBeNull()
    vi.unstubAllGlobals()
  })

  test('an uploading message says 上傳中 and has no edit or delete', () => {
    render(
      <UploadingMessage
        text="sending"
        attachments={[new File(['x'], 'doc.txt', { type: 'text/plain' })]}
      />,
    )
    expect(screen.getByText('sending')).toBeTruthy()
    expect(screen.getByText('doc.txt')).toBeTruthy()
    expect(screen.getByText('上傳中')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
