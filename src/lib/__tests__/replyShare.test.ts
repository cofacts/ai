import { describe, expect, it } from 'vitest'

import { replyShareText } from '../replyShare'

describe('replyShareText', () => {
  const articleUrl = 'https://cofacts.tw/article/a1'

  it('writes the result, reason, link, references and license', () => {
    expect(
      replyShareText({
        type: 'RUMOR',
        text: ' 雨水不會傳播病毒。\n',
        reference: 'https://example.test/source',
        articleUrl,
      }),
    ).toBe(
      '含有不實訊息\n' +
        '【理由】雨水不會傳播病毒。\n' +
        '↓詳細解釋↓\n' +
        'https://cofacts.tw/article/a1\n' +
        '↓資料佐證↓\n' +
        'https://example.test/source\n' +
        '--\n' +
        'ℹ️ 此資訊取自「Cofacts 真的假的」訊息回報機器人與查證協作社群，採 CC BY-SA 4.0 授權提供。若欲補充資訊請訪問 Cofacts LINE bot https://line.me/R/ti/p/%40cofacts 。\n',
    )
  })

  it('titles the references of an opinion 不同意見出處, and gives NOT_ARTICLE none', () => {
    expect(
      replyShareText({
        type: 'OPINIONATED',
        text: 'x',
        reference: null,
        articleUrl,
      }),
    ).toContain('↓不同意見出處↓\n\n')
    const notArticle = replyShareText({
      type: 'NOT_ARTICLE',
      text: 'x',
      reference: 'ignored',
      articleUrl,
    })
    expect(notArticle).not.toContain('ignored')
    expect(notArticle).not.toContain('↓資料佐證↓')
  })
})
