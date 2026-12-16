import { describe, expect, it } from 'vitest'

import { VIEW_TREND_DAYS, buildViewTrend } from '../-viewTrend'

// 2026-12-13 00:30 in Taipei, still 12-12 in UTC.
const NOW = new Date('2026-12-12T16:30:00Z')

const row = (date: string, rest = {}) => ({
  date: `${date}T00:00:00.000+08:00`,
  webVisit: null,
  lineVisit: null,
  liffVisit: 0,
  liff: [],
  ...rest,
})

describe('buildViewTrend', () => {
  it('covers the 30 Taipei days that end today, with zeros when there are no stats', () => {
    for (const stats of [null, undefined, []]) {
      const { days, webTotal, lineTotal } = buildViewTrend(stats, NOW)
      expect(days).toHaveLength(VIEW_TREND_DAYS)
      expect(days.at(0)?.date).toBe('2026-11-14')
      expect(days.at(-1)?.date).toBe('2026-12-13')
      expect(new Set(days.map((day) => day.date)).size).toBe(VIEW_TREND_DAYS)
      expect([webTotal, lineTotal]).toEqual([0, 0])
    }
  })

  it('puts each row on its Taipei day and leaves gaps at zero', () => {
    const { days, webTotal } = buildViewTrend(
      [row('2026-12-06', { webVisit: 3 }), row('2026-12-08', { webVisit: 2 })],
      NOW,
    )
    expect(days.slice(-8).map((day) => day.webVisits)).toEqual([
      3, 0, 2, 0, 0, 0, 0, 0,
    ])
    expect(webTotal).toBe(5)
  })

  it('leaves days before the window out of the totals', () => {
    const { webTotal } = buildViewTrend(
      [row('2026-11-13', { webVisit: 9 }), row('2026-11-14', { webVisit: 1 })],
      NOW,
    )
    expect(webTotal).toBe(1)
  })

  it('adds LIFF visits to the LINE count and lists the sources with a visit', () => {
    const { days, lineTotal } = buildViewTrend(
      [
        row('2026-12-13', {
          lineVisit: 2,
          liffVisit: 10,
          liff: [
            { source: 'meiyu', visit: 4 },
            { source: 'tmcheck', visit: 6 },
            { source: '', visit: 0 },
          ],
        }),
      ],
      NOW,
    )
    expect(lineTotal).toBe(12)
    expect(days.at(-1)?.lineSources).toEqual([
      { source: 'cofacts', visits: 2 },
      { source: 'meiyu', visits: 4 },
      { source: 'tmcheck', visits: 6 },
    ])
  })
})
