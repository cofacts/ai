import { describe, expect, it } from 'vitest'

import {
  COFACTS_AVATAR_COLORS,
  DEFAULT_OPEN_PEEPS_BG,
  OPEN_PEEPS_OPTIONS,
  generateRandomOpenPeepsAvatar,
  getOpenPeepsBackgroundColor,
  sanitizeOpenPeepsData,
} from '../openPeeps'

describe('openPeeps helpers', () => {
  it('prefers backgroundColor over backgroundColorIndex', () => {
    const color = COFACTS_AVATAR_COLORS[2]
    expect(
      getOpenPeepsBackgroundColor({
        backgroundColor: color,
        backgroundColorIndex: 0.99,
      }),
    ).toBe(color)
  })

  it('falls back to backgroundColorIndex when backgroundColor is absent or invalid', () => {
    expect(
      getOpenPeepsBackgroundColor({
        backgroundColor: '#000000',
        backgroundColorIndex: 0,
      }),
    ).toBe(COFACTS_AVATAR_COLORS[0])
    expect(getOpenPeepsBackgroundColor({})).toBe(DEFAULT_OPEN_PEEPS_BG)
  })

  it('whitelists piece keys and colors in sanitizeOpenPeepsData', () => {
    const validHair = OPEN_PEEPS_OPTIONS.hair[0]
    const sanitized = sanitizeOpenPeepsData(
      JSON.stringify({
        accessory: 'InvalidPiece',
        body: 'Shirt',
        face: 'Smile',
        hair: validHair,
        facialHair: 'None',
        backgroundColor: '#123456',
        backgroundColorIndex: 0.5,
        flip: true,
      }),
    )
    expect(sanitized).toEqual({
      accessory: undefined,
      body: 'Shirt',
      face: 'Smile',
      hair: validHair,
      facialHair: 'None',
      backgroundColorIndex: 0.5,
      flip: true,
    })
  })

  it('returns null for invalid JSON', () => {
    expect(sanitizeOpenPeepsData('{not-json')).toBeNull()
    expect(sanitizeOpenPeepsData(null)).toBeNull()
  })

  it('generates valid random avatar data with an allowed backgroundColor', () => {
    const avatar = generateRandomOpenPeepsAvatar()
    expect(COFACTS_AVATAR_COLORS).toContain(avatar.backgroundColor)
    expect(avatar.backgroundColorIndex).toBeUndefined()
    expect(sanitizeOpenPeepsData(avatar)).toEqual(avatar)
  })
})
