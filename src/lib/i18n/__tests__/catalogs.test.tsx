// @vitest-environment jsdom
import { I18nProvider } from '@lingui/react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { getI18n } from '../i18n'
import type { Locale } from '../locale'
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

  it('keeps one instance per locale', async () => {
    expect(await getI18n('en')).toBe(await getI18n('en'))
    expect((await getI18n('ja')).locale).toBe('ja')
  })
})
