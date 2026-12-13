import { describe, expect, it } from 'vitest'

import { localeFromHost } from '../locale'

describe('localeFromHost', () => {
  it.each([
    ['cofacts.tw', 'zh-TW'],
    ['en.cofacts.tw', 'en'],
    ['ja.cofacts.tw', 'ja'],
    ['EN.Cofacts.tw', 'en'],
    ['localhost:3000', 'zh-TW'],
    ['en.localhost:3000', 'en'],
    ['ai-preview-123.run.app', 'zh-TW'],
    ['', 'zh-TW'],
  ])('%s → %s', (host, locale) => {
    expect(localeFromHost(host)).toBe(locale)
  })
})
