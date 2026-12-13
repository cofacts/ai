import { describe, expect, it } from 'vitest'

import { z } from 'zod'
import {
  keyword,
  normalizeTime,
  oneOf,
  pickMany,
  replyTypes,
  statuses,
  timeFields,
  topics,
} from '../fields'
import { ARTICLE_STATUSES, MAX_KEYWORD_LENGTH, MAX_TOPICS } from '../values'

const parseTime = (input: unknown) => z.object(timeFields).parse(input)

describe('lists', () => {
  const kinds = pickMany(['a', 'b', 'c'] as const)

  it('reads a comma list, an array or a single value', () => {
    expect(kinds.parse('c,a')).toEqual(['a', 'c'])
    expect(kinds.parse(['c', 'a'])).toEqual(['a', 'c'])
    expect(kinds.parse('b')).toEqual(['b'])
  })

  it('reads a repeated key that mixes both forms', () => {
    expect(kinds.parse(['c,a', 'b'])).toEqual(['a', 'b', 'c'])
  })

  it('keeps the valid items and drops the rest', () => {
    expect(kinds.parse('a,,bogus, c ,a,A')).toEqual(['a', 'c'])
  })

  it.each([undefined, null, 42, { a: 1 }, ''])('%j is an empty list', (raw) => {
    expect(kinds.parse(raw)).toEqual([])
  })

  it('equal selections give the same list whatever the order', () => {
    expect(replyTypes.parse('opinionated,rumor')).toEqual(
      replyTypes.parse('rumor,opinionated'),
    )
  })

  it('reply types explain their any-of meaning', () => {
    expect(replyTypes.description).toMatch(/any-of/)
  })
})

describe('statuses', () => {
  const all = statuses(ARTICLE_STATUSES)

  it('reads several conditions', () => {
    expect(all.parse('replied-many,asked-once')).toEqual([
      'asked-once',
      'replied-many',
    ])
  })

  it.each([
    ['asked-once,asked-many'],
    ['no-useful-reply,has-useful-reply'],
    ['replied-by-me,not-replied-by-me'],
  ])('an exclusive pair keeps neither: %s', (raw) => {
    expect(all.parse(`${raw},replied-many`)).toEqual(['replied-many'])
  })

  it('no-reply and replied-many keep neither', () => {
    expect(all.parse('no-reply,replied-many,asked-once')).toEqual([
      'asked-once',
    ])
  })

  it('only rumors-site’s four pairs are exclusive', () => {
    expect(all.parse('no-reply,has-useful-reply,replied-by-me')).toEqual([
      'no-reply',
      'has-useful-reply',
      'replied-by-me',
    ])
  })

  it('drops conditions the page does not offer', () => {
    expect(
      statuses(['replied-by-me']).parse('replied-by-me,asked-once'),
    ).toEqual(['replied-by-me'])
  })

  it('a pair is only exclusive among the offered conditions', () => {
    expect(
      statuses(['replied-by-me']).parse('replied-by-me,not-replied-by-me'),
    ).toEqual(['replied-by-me'])
  })
})

describe('topics', () => {
  it('keeps id-shaped values, sorted and unique', () => {
    expect(topics.parse('b,a,b,c')).toEqual(['a', 'b', 'c'])
  })

  it('drops anything that is not id-shaped', () => {
    expect(topics.parse('ok,<b>,a b,../x,' + 'x'.repeat(65))).toEqual(['ok'])
  })

  it('caps how many', () => {
    const many = Array.from({ length: MAX_TOPICS + 10 }, (_, i) => `t${i}`)
    expect(topics.parse(many)).toHaveLength(MAX_TOPICS)
  })
})

describe('keyword', () => {
  it('turns a number or boolean back into text', () => {
    expect(keyword.parse(123)).toBe('123')
    expect(keyword.parse(true)).toBe('true')
  })

  it('trims, collapses whitespace and turns control characters into spaces', () => {
    expect(keyword.parse('  a \n\t b\u0000c  ')).toBe('a b c')
  })

  it('removes invisible characters but keeps emoji joiners', () => {
    expect(keyword.parse('a\u200Bb\u202Ec\uFEFF')).toBe('abc')
    expect(keyword.parse('👨\u200D👩\u200D👧')).toBe('👨\u200D👩\u200D👧')
  })

  it('keeps a pasted message up to the cap without splitting a character', () => {
    const q = keyword.parse('😀'.repeat(MAX_KEYWORD_LENGTH + 50))
    expect(Array.from(q)).toHaveLength(MAX_KEYWORD_LENGTH)
    expect(q).not.toMatch(/�/)
  })

  it('a cut that lands on a space leaves no trailing space', () => {
    const q = keyword.parse(
      'a'.repeat(MAX_KEYWORD_LENGTH - 1) + ' ' + 'b'.repeat(10),
    )
    expect(q).toBe('a'.repeat(MAX_KEYWORD_LENGTH - 1))
    expect(keyword.parse(q)).toBe(q)
  })

  it.each([
    '<script>alert(1)</script>',
    '"; DROP TABLE articles;--',
    '\uD800',
    '{"a":',
    '../../etc/passwd',
  ])('hostile or garbled text is only text: %s', (q) => {
    expect(typeof keyword.parse(q)).toBe('string')
  })

  it.each([null, undefined, [], { a: 1 }])('%j is empty', (raw) => {
    expect(keyword.parse(raw)).toBe('')
  })

  it('a repeated key gives its first value', () => {
    expect(keyword.parse(['a', 'b'])).toBe('a')
  })
})

describe('days', () => {
  it.each([
    '2026-2-1',
    '20261001',
    '2026-10-01T00:00:00Z',
    '2025-02-29',
    '2026-02-31',
    '0000-00-00',
  ])('rejects %s', (from) => {
    expect(parseTime({ from }).from).toBeUndefined()
  })

  it('accepts an early year as it is', () => {
    expect(parseTime({ from: '0050-01-01' }).from).toBe('0050-01-01')
  })

  it('accepts a leap day', () => {
    expect(parseTime({ from: '2028-02-29' }).from).toBe('2028-02-29')
  })

  it.each(['1y', 'all', '7D', 7, ''])('period %j is no limit', (period) => {
    expect(parseTime({ period }).period).toBeUndefined()
  })
})

describe('normalizeTime', () => {
  it('always gives the three keys', () => {
    expect(Object.keys(normalizeTime({})).sort()).toEqual([
      'from',
      'period',
      'to',
    ])
  })

  it('custom days win over period', () => {
    expect(normalizeTime({ period: '7d', to: '2026-10-01' })).toEqual({
      period: undefined,
      from: undefined,
      to: '2026-10-01',
    })
  })
})

describe('oneOf', () => {
  const pick = oneOf(['a', 'b'] as const, 'a')

  it('takes the first of a repeated key', () => {
    expect(pick.parse(['b', 'a'])).toBe('b')
  })

  it.each([undefined, 'c', ['c', 'b'], 1])('%j is the fallback', (raw) => {
    expect(pick.parse(raw)).toBe('a')
  })
})
