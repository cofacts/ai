import { describe, expect, it } from 'vitest'

import termsHtml from '../../../LEGAL.md?html'

describe('LEGAL.md?html', () => {
  it('converts the user agreement to HTML at build time', () => {
    expect(termsHtml).toContain('>Cofacts 真的假的 網站使用者條款</h1>')
    expect(termsHtml).toContain('>一、網站功能</h2>')
    expect(termsHtml).not.toContain('## ')
  })

  it('keeps the links in the agreement', () => {
    expect(termsHtml).toContain(
      '<a href="https://github.com/cofacts/rumors-api/blob/master/LEGAL.md">',
    )
  })

  it('gives headings the ids rumors-site gave them', () => {
    expect(termsHtml).toContain('<h1 id="cofacts-真的假的-網站使用者條款">')
    expect(termsHtml).toContain('<h2 id="二、著作權">')
  })
})
