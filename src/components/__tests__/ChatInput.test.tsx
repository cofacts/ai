// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ChatInput } from '../ChatInput'
import { getDraft, restoreDraft } from '@/lib/chatDraft'

vi.mock('@tanstack/react-router', () => ({ useBlocker: () => undefined }))

afterEach(cleanup)

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox')

describe('ChatInput drafts', () => {
  test('a question given back by a stop shows up, ahead of what was typed', () => {
    render(<ChatInput onSend={vi.fn()} sessionId="restore-1" />)
    fireEvent.change(box(), { target: { value: 'typed' } })
    act(() => restoreDraft('restore-1', 'q'))
    expect(box().value).toBe('q\ntyped')
  })

  test('a draft restored while the box is unmounted is there when it mounts', () => {
    restoreDraft('restore-2', 'q')
    render(<ChatInput onSend={vi.fn()} sessionId="restore-2" />)
    expect(box().value).toBe('q')
  })

  test('sending clears the draft; a send that fails gives it back', async () => {
    let resolve!: (ok: boolean) => void
    const onSend = vi.fn(() => new Promise<boolean>((r) => (resolve = r)))
    render(<ChatInput onSend={onSend} sessionId="restore-3" />)
    fireEvent.change(box(), { target: { value: 'hello' } })
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(onSend).toHaveBeenCalledWith('hello', [])
    expect(getDraft('restore-3')).toBe('')
    act(() => resolve(false))
    await vi.waitFor(() => expect(box().value).toBe('hello'))
  })
})

test('the Enter that confirms a word in an input method does not send', () => {
  const onSend = vi.fn()
  render(<ChatInput onSend={onSend} sessionId="ime" />)
  fireEvent.change(box(), { target: { value: '這則訊' } })
  // Safari: compositionend came first, so only keyCode 229 tells.
  fireEvent.keyDown(box(), { key: 'Enter', keyCode: 229 })
  expect(onSend).not.toHaveBeenCalled()
  fireEvent.keyDown(box(), { key: 'Enter', keyCode: 13 })
  expect(onSend).toHaveBeenCalledWith('這則訊', [])
})
