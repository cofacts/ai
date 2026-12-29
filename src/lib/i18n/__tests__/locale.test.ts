import { describe, expect, it } from 'vitest'

import { localeFromHost, localizedUrl } from '../locale'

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

describe('localizedUrl', () => {
  it.each([
    [
      'https://cofacts.tw/terms?a=1#b',
      'en',
      'https://en.cofacts.tw/terms?a=1#b',
    ],
    ['https://en.cofacts.tw/', 'ja', 'https://ja.cofacts.tw/'],
    ['https://ja.cofacts.ai/terms', 'zh-TW', 'https://cofacts.ai/terms'],
    ['https://dev.cofacts.ai/terms', 'ja', 'https://dev-ja.cofacts.ai/terms'],
    [
      'https://dev-en.cofacts.ai/terms',
      'zh-TW',
      'https://dev.cofacts.ai/terms',
    ],
    ['http://localhost:3000/terms', 'en', 'http://en.localhost:3000/terms'],
    ['https://pr-1---ai.a.run.app/terms', 'en', 'https://en.cofacts.tw/terms'],
    ['https://pr-1---ai.a.run.app/terms', 'zh-TW', 'https://cofacts.tw/terms'],
    ['https://cofacts.tw.evil.example/x', 'en', 'https://en.cofacts.tw/x'],
  ] as const)('%s in %s → %s', (href, locale, expected) => {
    expect(localizedUrl(href, locale)).toBe(expected)
  })
})
