import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { ChatMarkdown } from '../ChatMarkdown'

const html = (text: string) =>
  renderToStaticMarkup(<ChatMarkdown>{text}</ChatMarkdown>)

test.each([
  [
    '見https://cofacts.tw/article/abc，謝謝',
    '<p>見<a href="https://cofacts.tw/article/abc">https://cofacts.tw/article/abc</a>，謝謝</p>',
  ],
  [
    'https://a.org/1、https://b.org/2。',
    '<p><a href="https://a.org/1">https://a.org/1</a>、<a href="https://b.org/2">https://b.org/2</a>。</p>',
  ],
  [
    '請看 www.cdc.gov.tw（疾管署）',
    '<p>請看 <a href="http://www.cdc.gov.tw">www.cdc.gov.tw</a>（疾管署）</p>',
  ],
  [
    '請看：www.cdc.gov.tw，謝謝',
    '<p>請看：<a href="http://www.cdc.gov.tw">www.cdc.gov.tw</a>，謝謝</p>',
  ],
])('a bare URL ends before full-width punctuation: %s', (text, expected) => {
  expect(html(text)).toBe(expected)
})

test('links whose end is written out are left alone', () => {
  expect(html('[報導，全文](https://a.org/x)')).toBe(
    '<p><a href="https://a.org/x">報導，全文</a></p>',
  )
  expect(html('[https://a.org/，x](https://a.org/，x)')).toContain(
    'href="https://a.org/%EF%BC%8Cx"',
  )
})

test('bold text next to Chinese punctuation is bold', () => {
  expect(html('這是**「不實訊息」**的說法')).toBe(
    '<p>這是<strong>「不實訊息」</strong>的說法</p>',
  )
})
