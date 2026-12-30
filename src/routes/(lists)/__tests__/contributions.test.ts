import { describe, expect, test } from 'vitest'

import { contributionWeeks } from '../-contributions'

// A Wednesday.
const now = new Date('2026-12-30T23:30:00.000Z')

describe('contributionWeeks', () => {
  test('starts on the Sunday on or before 365 days ago and stops today', () => {
    const weeks = contributionWeeks([], now)
    expect(weeks[0]?.[0]?.date).toBe('2025-12-28')
    expect(weeks[0]).toHaveLength(7)
    expect(weeks.at(-1)?.at(-1)?.date).toBe('2026-12-30')
    expect(weeks.at(-1)).toHaveLength(4)
  })

  const level = (count: number, busiest: number) =>
    contributionWeeks(
      [
        { date: '2026-12-29', count: busiest },
        { date: '2026-12-30', count },
      ],
      now,
    )
      .at(-1)
      ?.at(-1)?.level

  test('scales to at least 8 and at most 20 a day', () => {
    expect(level(0, 1)).toBe(0)
    expect(level(1, 1)).toBe(1)
    expect(level(8, 1)).toBe(4)
    expect(level(5, 100)).toBe(1)
    expect(level(20, 100)).toBe(4)
    expect(level(50, 100)).toBe(4)
  })
})
