import { describe, expect, test } from 'vitest'

import { contributionDays, contributionLevel } from '../-contributions'

// Wednesday 30 December in Taiwan, still the 29th in UTC.
const now = new Date('2026-12-29T16:30:00.000Z')

describe('contributionDays', () => {
  test('runs from the Sunday on or before 365 days ago to today in Taiwan', () => {
    const days = contributionDays([{ date: '2026-12-30', count: 2 }], now)
    expect(days[0]?.day).toBe('2025-12-28')
    expect(days[0]?.date.getDay()).toBe(0)
    expect(days.at(-1)).toMatchObject({ day: '2026-12-30', count: 2 })
    expect(days).toHaveLength(368)
  })

  test('ends on the same day until midnight in Taiwan', () => {
    const last = (iso: string) => contributionDays([], new Date(iso)).at(-1)
    expect(last('2026-12-30T15:59:59.999Z')?.day).toBe('2026-12-30')
    expect(last('2026-12-30T16:00:00.000Z')?.day).toBe('2026-12-31')
  })
})

test('contributionLevel scales to at least 8 and at most 20 a day', () => {
  expect(contributionLevel(0, 1)).toBe(0)
  expect(contributionLevel(1, 1)).toBe(1)
  expect(contributionLevel(8, 1)).toBe(4)
  expect(contributionLevel(5, 100)).toBe(1)
  expect(contributionLevel(20, 100)).toBe(4)
  expect(contributionLevel(50, 100)).toBe(4)
})
