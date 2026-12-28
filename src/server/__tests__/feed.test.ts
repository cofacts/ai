import { afterEach, describe, expect, test } from 'vitest'

import { encodeFeedVariables, getFeedUrl } from '../feed.server'

const originalEnv = { ...process.env }

afterEach(() => {
  process.env = { ...originalEnv }
})

// The strings rumors-site's json-url 2.6.0 (`JsonUrl('lzma').compress`) makes from the same
// variables. The feed decodes `json` with that library, so the bytes must match.
const ASKED_MANY: [unknown, string] = [
  {
    filter: { replyRequestCount: { GTE: 2 } },
    orderBy: [{ lastRequestedAt: 'DESC' }],
  },
  'XQAAAAJAAAAAAAAAAABBKYjGk5HEXfaX-_aw7jepkVvpHoaw6thdjhrr-cOsxvuEKO8sxIqGe-FgUIfZcWRWPzDjhmrzZWDiRhtT4NYH__3s0AA',
]
const JSON_URL_OUTPUT: Array<[unknown, string]> = [
  ASKED_MANY,
  [
    {
      filter: {
        replyCount: { GTE: 1 },
        articleReply: { replyTypes: ['RUMOR'] },
        repliedAt: { GTE: 'now-7d/d' },
      },
      orderBy: [{ lastRepliedAt: 'DESC' }],
    },
    'XQAAAAJvAAAAAAAAAABBKYjGk5HEXfaaHQKNQ2q5wHcNK-WpE8os-kTPbSXbY7QOB1qNWRzkfkJm68wvuh_-AqbmkjVRmJiyXi8nd2RSb5T_PrMBbvrgC0YJpQjVuXUTPgJMVxVvUa5RCAqMaoiT8v_7PwAA',
  ],
]

describe('encodeFeedVariables', () => {
  test.each(JSON_URL_OUTPUT)(
    'matches json-url, which the feed decodes it with (%#)',
    (variables, expected) => {
      expect(encodeFeedVariables(variables)).toBe(expected)
    },
  )
})

describe('getFeedUrl', () => {
  test('points at the rss2 feed of the site matching the API', () => {
    delete process.env.COFACTS_SITE_URL
    process.env.COFACTS_API_URL = 'https://dev-api.cofacts.tw'
    const [variables, json] = ASKED_MANY
    expect(getFeedUrl(variables)).toBe(
      `https://dev.cofacts.tw/api/articles/rss2?json=${json}`,
    )
  })
})
