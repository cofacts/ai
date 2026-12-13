import satori from 'satori'
import { describe, expect, it } from 'vitest'

import { ogFonts } from '../og/fonts.server'

/** The glyph outlines satori draws for one character. */
async function glyph(char: string) {
  const svg = await satori(
    <div style={{ display: 'flex', fontFamily: 'Noto Sans TC', fontSize: 40 }}>
      {char}
    </div>,
    { width: 60, height: 60, fonts: ogFonts },
  )
  return [...svg.matchAll(/ d="([^"]*)"/g)].map((m) => m[1]).join(' ')
}

describe('ogFonts', () => {
  // U+E000 is private use: no font has it, so it is drawn as the missing-glyph box.
  it('draws simplified characters, which Noto Sans TC lacks, instead of □', async () => {
    const missing = await glyph('')
    for (const char of ['觉', '们', '这', '为', '没']) {
      expect(await glyph(char), char).not.toBe(missing)
    }
  }, 30_000)

  it('keeps Noto Sans TC for the characters it has', async () => {
    // 「骨」 has a different form in TC and SC; the card must use TC's.
    const tcOnly = await satori(
      <div
        style={{ display: 'flex', fontFamily: 'Noto Sans TC', fontSize: 40 }}
      >
        骨
      </div>,
      { width: 60, height: 60, fonts: ogFonts.slice(0, 2) },
    )
    expect(await glyph('骨')).toBe(
      [...tcOnly.matchAll(/ d="([^"]*)"/g)].map((m) => m[1]).join(' '),
    )
  }, 30_000)
})
