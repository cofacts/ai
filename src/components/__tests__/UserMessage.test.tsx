// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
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

test('text is shown as typed, with its URLs linked', () => {
  const text = '第一行\n* 第二行 **注意**\n見https://a.org/x，謝謝'
  const { container } = render(
    <UserMessage
      message={{ role: 'user', parts: [{ text }] } as unknown as ChatMessage}
    />,
  )
  const shown = container.querySelector('p')!
  expect(shown.textContent).toBe(text)
  expect(shown.className).toContain('whitespace-pre-wrap')
  expect(screen.getByRole('link').getAttribute('href')).toBe('https://a.org/x')
})
