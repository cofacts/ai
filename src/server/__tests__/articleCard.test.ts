import { describe, expect, it, vi } from 'vitest'

import { cardMessageText, renderArticleCard } from '../og/articleCard.server'

// The SVG as it is: vitest can't load resvg's wasm through ?base64.
vi.mock('../og/resvg.server', () => ({ svgToPng: (svg: string) => svg }))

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

describe('renderArticleCard image', () => {
  const PIXEL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

  /** The height of the message's image on the card, or null without one. */
  async function imageHeight(text: string | null, imageDataUrl: string | null) {
    const svg = String(
      await renderArticleCard({
        text,
        articleType: 'IMAGE',
        imageDataUrl,
        replyTypeCounts: [{ type: 'RUMOR', count: 1 }],
        replyRequestCount: 1,
      }),
    )
    // The logo is an <image> too.
    const image = svg
      .match(/<image [^>]*>/g)
      ?.find((tag) => tag.includes(PIXEL))
    return image ? Number(image.match(/ height="([\d.]+)"/)?.[1]) : null
  }

  it('is a thumbnail beside the text', async () => {
    expect(await imageHeight('圖片裡的文字', PIXEL)).toBe(168)
  }, 30_000)

  it('takes the height of the card when there is no text to draw', async () => {
    expect(await imageHeight('', PIXEL)).toBe(534)
    expect(await imageHeight('😀', PIXEL)).toBe(534)
  }, 30_000)

  it('is left out when it could not be fetched', async () => {
    expect(await imageHeight('', null)).toBeNull()
  }, 30_000)
})
