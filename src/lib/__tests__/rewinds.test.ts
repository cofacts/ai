import { describe, expect, test } from 'vitest'
import { applyRewinds } from '../rewinds'

const e = (id: string, invocationId: string) => ({ id, invocationId })
const marker = (id: string, before: string, invocationId = `m-${id}`) => ({
  id,
  invocationId,
  actions: { rewindBeforeInvocationId: before },
})
const ids = (events: Array<{ id: string }>) => events.map((x) => x.id)

describe('applyRewinds', () => {
  test('no markers: unchanged', () => {
    const events = [e('a', 'i1'), e('b', 'i1'), e('c', 'i2')]
    expect(ids(applyRewinds(events))).toEqual(['a', 'b', 'c'])
  })

  test('drops the rewound invocations and the marker', () => {
    const events = [
      e('a', 'i1'),
      e('b', 'i1'),
      e('c', 'i2'),
      e('d', 'i2'),
      marker('m', 'i2'),
      e('f', 'i3'),
    ]
    expect(ids(applyRewinds(events))).toEqual(['a', 'b', 'f'])
  })

  test('multiple rewinds', () => {
    const events = [
      e('a', 'i1'),
      e('b', 'i2'),
      marker('m1', 'i2'),
      e('c', 'i3'),
      e('d', 'i4'),
      marker('m2', 'i4'),
      e('f', 'i5'),
    ]
    expect(ids(applyRewinds(events))).toEqual(['a', 'c', 'f'])
  })

  test('a rewind of a rewind brings the earlier events back', () => {
    // m2 rewinds to before m1's own invocation: m1 and everything after it
    // up to m2 is skipped, so b (which m1 dropped) is back.
    const events = [
      e('a', 'i1'),
      e('b', 'i2'),
      marker('m1', 'i2', 'r1'),
      e('c', 'i3'),
      marker('m2', 'r1'),
      e('d', 'i4'),
    ]
    expect(ids(applyRewinds(events))).toEqual(['a', 'b', 'd'])
  })

  test('unknown invocation id rewinds nothing, marker still dropped', () => {
    const events = [e('a', 'i1'), marker('m', 'nope'), e('b', 'i2')]
    expect(ids(applyRewinds(events))).toEqual(['a', 'b'])
  })

  test('marker at index 0 is dropped', () => {
    const events = [marker('m', 'i1'), e('a', 'i1')]
    expect(ids(applyRewinds(events))).toEqual(['a'])
  })

  test('a marker naming an invocation that starts after it rewinds nothing', () => {
    const events = [e('a', 'i1'), marker('m', 'i2'), e('b', 'i2')]
    expect(ids(applyRewinds(events))).toEqual(['a', 'b'])
  })

  test('does not mutate its input', () => {
    const events = [e('a', 'i1'), marker('m', 'i1')]
    applyRewinds(events)
    expect(events).toHaveLength(2)
  })
})
