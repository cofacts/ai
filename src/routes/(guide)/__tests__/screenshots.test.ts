import { describe, expect, it } from 'vitest'

import bustHoaxes from '../-content/bustHoaxes'
import checkRumors from '../-content/checkRumors'
import { LOCALES } from '@/lib/i18n/locale'

describe('tutorial screenshots', () => {
  it('has a file for every language', () => {
    const shots = [...bustHoaxes, ...checkRumors]
      .flatMap((article) => article.subContent ?? [])
      .flatMap((step) => step.content ?? [])
      .flatMap((item) => (item.type === 'screenshot' ? [item.data] : []))

    expect(shots).toHaveLength(8)
    for (const shot of shots) {
      for (const locale of LOCALES) expect(shot[locale]).toBeTruthy()
    }
  })
})
