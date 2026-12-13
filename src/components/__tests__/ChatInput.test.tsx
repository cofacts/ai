// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ChatInput } from '../ChatInput'

vi.mock('@tanstack/react-router', () => ({ useBlocker: () => undefined }))

afterEach(cleanup)

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox')

describe('ChatInput restoredDraft', () => {
  test('puts a stopped question back once, ahead of what was typed', () => {
    const props = { onSend: vi.fn(), sessionId: 'restore-1' }
    const { rerender } = render(<ChatInput {...props} restoredDraft={null} />)
    fireEvent.change(box(), { target: { value: 'typed' } })
    rerender(<ChatInput {...props} restoredDraft={{ text: 'q', id: 1 }} />)
    expect(box().value).toBe('q\ntyped')
    // The same restore again (any re-render) is not applied twice.
    rerender(<ChatInput {...props} restoredDraft={{ text: 'q', id: 1 }} />)
    expect(box().value).toBe('q\ntyped')
  })

  test('a restore already applied is not applied again on remount', () => {
    const props = { onSend: vi.fn(), sessionId: 'restore-2' }
    render(<ChatInput {...props} restoredDraft={{ text: 'q', id: 2 }} />)
    expect(box().value).toBe('')
  })
})
