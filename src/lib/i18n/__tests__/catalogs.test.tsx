// @vitest-environment jsdom
import { I18nProvider } from '@lingui/react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { Plural } from '@lingui/react/macro'
import { getI18n } from '../i18n'
import type { Locale } from '../locale'
import { FactCheckReplyTitle } from '@/components/FactCheckReplyTitle'
import { ReactionGroup } from '@/components/ReactionGroup'

afterEach(cleanup)

async function renderIn(locale: Locale) {
  const i18n = await getI18n(locale)
  render(
    <I18nProvider i18n={i18n}>
      <ReactionGroup type="reason" positiveCount={3} negativeCount={1} />
    </I18nProvider>,
  )
}

describe('catalogs', () => {
  it.each([
    ['zh-TW', '看理由', '評價這則回應'],
    ['en', 'See Reasons', 'Rate this reply'],
    // ja falls back to English where the catalog has no translation yet.
    ['ja', '理由を見る', 'Rate this reply'],
  ] as const)('%s', async (locale, reasons, group) => {
    await renderIn(locale)
    expect(screen.getByRole('button', { name: reasons })).toBeTruthy()
    expect(screen.getByRole('group', { name: group })).toBeTruthy()
  })

  it.each([
    ['zh-TW', '含有不實訊息', 'Jack 認為含有不實訊息'],
    ['en', 'Contains misinformation', 'Jack thinks it contains misinformation'],
    [
      'ja',
      '間違いの情報が含まれています',
      'Jack thinks it contains misinformation',
    ],
  ] as const)('fact-check title in %s', async (locale, title, byAuthor) => {
    const i18n = await getI18n(locale)
    const { container } = render(
      <I18nProvider i18n={i18n}>
        <FactCheckReplyTitle type="RUMOR" />
        <FactCheckReplyTitle type="RUMOR" author="Jack" />
      </I18nProvider>,
    )
    const [plain, withAuthor] = container.querySelectorAll('p')
    expect(plain?.textContent).toBe(title)
    expect(withAuthor?.textContent).toBe(byAuthor)
  })

  // Japanese has only the `other` plural form, so an English fallback would read "Used 1 times".
  // Every plural message needs its ja translation.
  it.each([
    ['en', 'Used 1 time'],
    ['ja', '1 回引用されました'],
  ] as const)('plural with one in %s', async (locale, text) => {
    const i18n = await getI18n(locale)
    // Same message as FactCheckReply's: the variable name is part of the message id.
    const citationCount = 1
    const { container } = render(
      <I18nProvider i18n={i18n}>
        <p>
          <Plural
            value={citationCount}
            one="Used # time"
            other="Used # times"
          />
        </p>
      </I18nProvider>,
    )
    expect(container.textContent).toBe(text)
  })

  it('keeps one instance per locale', async () => {
    expect(await getI18n('en')).toBe(await getI18n('en'))
    expect((await getI18n('ja')).locale).toBe('ja')
  })
})
