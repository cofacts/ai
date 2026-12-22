import { describe, expect, test } from 'vitest'

import {
  continueList,
  isInputMethodKey,
  listStyleAt,
  toggleList,
} from '../-replyText'
import type { TextEdit } from '../-replyText'

function apply(value: string, edit: TextEdit | null) {
  if (!edit) return null
  return value.slice(0, edit.start) + edit.text + value.slice(edit.end)
}

describe('toggleList', () => {
  test('adds, swaps and removes the prefix of the cursor line only', () => {
    const value = 'one\ntwo'
    const bulleted = apply(value, toggleList(value, 5, 'BULLETED'))!
    expect(bulleted).toBe('one\n- two')
    expect(apply(bulleted, toggleList(bulleted, 7, 'NUMBERED'))).toBe(
      'one\n1. two',
    )
    expect(apply(bulleted, toggleList(bulleted, 7, 'BULLETED'))).toBe(value)
  })

  test('goes on from the number above, also from column 0', () => {
    const value = '23. a\nb'
    expect(apply(value, toggleList(value, 6, 'NUMBERED'))).toBe('23. a\n24. b')
  })

  test('keeps the cursor at the same place in the text', () => {
    expect(toggleList('abc', 2, 'BULLETED').cursor).toBe(4)
    expect(toggleList('- abc', 4, 'NUMBERED').cursor).toBe(5)
    expect(toggleList('- abc', 1, 'BULLETED').cursor).toBe(0)
  })

  test('works on empty text', () => {
    expect(apply('', toggleList('', 0, 'NUMBERED'))).toBe('1. ')
  })
})

describe('continueList', () => {
  test('gives the new line the next prefix, splitting at the cursor', () => {
    expect(apply('9. ab', continueList('9. ab', 4))).toBe('9. a\n10. b')
    expect(apply('  * a', continueList('  * a', 5))).toBe('  * a\n  * ')
  })

  test('ends the list on an empty item', () => {
    expect(apply('- a\n- ', continueList('- a\n- ', 6))).toBe('- a\n')
  })

  test('leaves Enter alone outside a list and before the item text', () => {
    expect(continueList('plain', 5)).toBeNull()
    expect(continueList('2026.12 news', 12)).toBeNull()
    expect(continueList('- a', 0)).toBeNull()
  })
})

test('listStyleAt reads the line under the cursor', () => {
  const value = '- a\n1. b\nc'
  expect(listStyleAt(value, 0)).toBe('BULLETED')
  expect(listStyleAt(value, 3)).toBe('BULLETED')
  expect(listStyleAt(value, 4)).toBe('NUMBERED')
  expect(listStyleAt(value, 10)).toBeNull()
})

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
