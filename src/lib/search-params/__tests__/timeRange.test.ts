import { describe, expect, it } from 'vitest'

import { resolveTimeRange } from '../timeRange'

describe('resolveTimeRange', () => {
  it('no period and no days is no limit', () => {
    expect(resolveTimeRange({})).toBeUndefined()
  })

  it('a period starts at the beginning of a Taiwan day', () => {
    expect(resolveTimeRange({ period: '1d' })).toEqual({
      GTE: 'now+8h-1d/d-8h',
    })
    expect(resolveTimeRange({ period: '7d' })).toEqual({
      GTE: 'now+8h-7d/d-8h',
    })
    expect(resolveTimeRange({ period: '30d' })).toEqual({
      GTE: 'now+8h-30d/d-8h',
    })
  })

  it('custom days are whole Taiwan days', () => {
    expect(resolveTimeRange({ from: '2026-10-01', to: '2026-10-31' })).toEqual({
      GTE: '2026-10-01T00:00:00.000+08:00',
      LTE: '2026-10-31T23:59:59.999+08:00',
    })
    expect(resolveTimeRange({ to: '2026-10-31' })).toEqual({
      LTE: '2026-10-31T23:59:59.999+08:00',
    })
  })

  it('custom bounds are times that parse', () => {
    const r = resolveTimeRange({ from: '2026-10-01', to: '2026-10-31' })
    expect(Number.isNaN(Date.parse(r?.GTE ?? ''))).toBe(false)
    expect(Number.isNaN(Date.parse(r?.LTE ?? ''))).toBe(false)
  })

  it('custom days win over a period', () => {
    expect(resolveTimeRange({ period: '7d', from: '2026-10-01' })).toEqual({
      GTE: '2026-10-01T00:00:00.000+08:00',
    })
  })
})
