import { expect, test } from 'vitest'
import { hasCofactsArticleUrl } from '../cofactsArticleUrl'

const PREVIEW = 'https://pr-1---cofacts-ai.a.run.app'

test.each([
  ['https://cofacts.tw/article/2t8bybi5rs3qw', true],
  ['幫我查 https://dev.cofacts.tw/article/a-b_c?from=x 謝謝', true],
  ['cofacts.tw/article/2t8bybi5rs3qw', true],
  ['https://en.cofacts.ai/article/2t8bybi5rs3qw', true],
  [`${PREVIEW}/article/2t8bybi5rs3qw`, true],
  ['喝白蘿蔔汁可以治咳嗽', false],
  ['https://www.facebook.com/share/p/abc', false],
  ['https://today.line.me/TW/article/v9qjD0', false],
  ['https://cofacts.tw/articles', false],
  ['https://cofacts.tw/article/…', false],
  ['', false],
])('%s → %s', (text, expected) => {
  expect(hasCofactsArticleUrl(text, PREVIEW)).toBe(expected)
})
