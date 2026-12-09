import { describe, expect, it } from 'vitest'

import { cardMessageText } from '../og/articleCard.server'

describe('cardMessageText', () => {
  it('drops emoji the card font cannot draw', () => {
    expect(cardMessageText('💋1. 快轉發👍🏻')).toBe('1. 快轉發')
  })

  it('keeps the digit of a keycap and drops ZWJ sequences whole', () => {
    expect(cardMessageText('1️⃣ 第一點 👨‍👩‍👧 家人')).toBe('1 第一點 家人')
  })

  it('drops flags', () => {
    expect(cardMessageText('🇹🇼 台灣 🏴󠁧󠁢󠁳󠁣󠁴󠁿')).toBe('台灣')
  })

  it('puts the message on one line', () => {
    expect(cardMessageText('  第一行\n\n第二行  ')).toBe('第一行 第二行')
  })

  it('is empty for a message of only emoji', () => {
    expect(cardMessageText('😀😀')).toBe('')
  })
})

describe('cardMessageText format characters', () => {
  it('drops zero-width spaces, BOMs and direction marks', () => {
    expect(cardMessageText('﻿快​轉‎發­')).toBe('快轉發')
  })
})
