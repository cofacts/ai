// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { UserMessage } from '../UserMessage'
import type { ChatMessage } from '@/lib/adk'
import { UPLOAD_FILENAME_PREFIX } from '@/lib/adk'

const message = (inlineData: Record<string, string>): ChatMessage =>
  ({ role: 'user', parts: [{ text: 'q' }, { inlineData }] }) as ChatMessage

afterEach(cleanup)

describe('UserMessage attachments', () => {
  test('an image with its bytes shows a preview', () => {
    render(
      <UserMessage
        message={message({
          mimeType: 'image/png',
          displayName: `${UPLOAD_FILENAME_PREFIX}a.png`,
          data: 'AAAA',
        })}
      />,
    )
    expect(screen.getByRole('img', { name: 'a.png' })).toBeTruthy()
  })

  test('an image without its bytes (another window, run in progress) shows a file chip', () => {
    render(
      <UserMessage
        message={message({
          mimeType: 'image/png',
          displayName: `${UPLOAD_FILENAME_PREFIX}a.png`,
        })}
      />,
    )
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByTitle('a.png')).toBeTruthy()
  })
})

describe('UserMessage edit button', () => {
  const stored = {
    role: 'user',
    eventId: 'ev1',
    parts: [{ text: 'q' }],
  } as ChatMessage

  test('shown for a stored message, and hands the message back', () => {
    const onEdit = vi.fn()
    render(<UserMessage message={stored} onEdit={onEdit} />)
    fireEvent.click(screen.getByRole('button', { name: '編輯這則訊息' }))
    expect(onEdit).toHaveBeenCalledWith(stored)
  })

  test('not shown for a question that is not stored yet, or without a handler', () => {
    const { rerender } = render(
      <UserMessage
        message={{ ...stored, eventId: undefined }}
        onEdit={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: '編輯這則訊息' })).toBeNull()
    rerender(<UserMessage message={stored} />)
    expect(screen.queryByRole('button', { name: '編輯這則訊息' })).toBeNull()
  })
})
