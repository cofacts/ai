// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  clearReplyRequestDraft,
  loadReplyRequestDraft,
  saveReplyRequestDraft,
} from '../-replyRequestDraft'

afterEach(() => {
  vi.restoreAllMocks()
  window.sessionStorage.clear()
})

describe('the 補充 draft', () => {
  it('keeps one text per message until it is cleared', () => {
    saveReplyRequestDraft('a1', '第一則')
    saveReplyRequestDraft('a2', '第二則')
    clearReplyRequestDraft('a1')

    expect(loadReplyRequestDraft('a1')).toBeNull()
    expect(loadReplyRequestDraft('a2')).toBe('第二則')
  })

  it('does without a draft when storage is blocked', () => {
    const blocked = () => {
      throw new Error('blocked')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked)

    expect(() => saveReplyRequestDraft('a1', '文字')).not.toThrow()
    expect(loadReplyRequestDraft('a1')).toBeNull()
    expect(() => clearReplyRequestDraft('a1')).not.toThrow()
  })
})
