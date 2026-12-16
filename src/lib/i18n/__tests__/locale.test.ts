import { describe, expect, it } from 'vitest'

import { localeFromHost } from '../locale'

describe('localeFromHost', () => {
  it.each([
    ['cofacts.tw', 'zh-TW'],
    ['en.cofacts.tw', 'en'],
    ['ja.cofacts.tw', 'ja'],
    ['EN.Cofacts.tw', 'en'],
    ['dev-en.cofacts.ai', 'en'],
    ['dev-ja.cofacts.tw', 'ja'],
    ['DEV-EN.cofacts.ai', 'en'],
    ['dev.cofacts.ai', 'zh-TW'],
    ['dev-api.cofacts.tw', 'zh-TW'],
    ['beta-en.cofacts.ai', 'zh-TW'],
    ['foo-en.cofacts.ai', 'zh-TW'],
    ['dev-.cofacts.ai', 'zh-TW'],
    ['dev-zh.cofacts.ai', 'zh-TW'],
    ['dev-zh-tw.cofacts.ai', 'zh-TW'],
    ['dev-dev-en.cofacts.ai', 'zh-TW'],
    ['localhost:3000', 'zh-TW'],
    ['en.localhost:3000', 'en'],
    ['ai-preview-123.run.app', 'zh-TW'],
    ['', 'zh-TW'],
  ])('%s → %s', (host, locale) => {
    expect(localeFromHost(host)).toBe(locale)
  })
})
