import { describe, expect, test } from 'vitest'
import { isInputMethodKey } from '../inputMethod'

describe('isInputMethodKey', () => {
  test('the Enter that confirms a word, in Chrome and in Safari', () => {
    // Chrome: still composing when the keydown comes.
    expect(isInputMethodKey({ isComposing: true, keyCode: 229 })).toBe(true)
    // Safari: compositionend came first, so only keyCode 229 tells.
    expect(isInputMethodKey({ isComposing: false, keyCode: 229 })).toBe(true)
  })

  test('a plain Enter', () => {
    expect(isInputMethodKey({ isComposing: false, keyCode: 13 })).toBe(false)
  })
})
