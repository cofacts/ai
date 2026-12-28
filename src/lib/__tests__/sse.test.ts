import { describe, expect, test } from 'vitest'
import { SseParser, sseFrames } from '../sse'

function parse(...chunks: Array<string>) {
  const parser = new SseParser()
  return chunks.map((c) => parser.push(c))
}

function body(...chunks: Array<string>) {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c))
      controller.close()
    },
  })
}

describe('SseParser', () => {
  test('reads data frames, typed as message unless event: says otherwise', () => {
    expect(parse('data: a\n\nevent: history\ndata: b\n\n')).toEqual([
      [
        { type: 'message', data: 'a' },
        { type: 'history', data: 'b' },
      ],
    ])
  })

  test('keeps a frame split across chunks, mid-line and mid-frame', () => {
    expect(parse('da', 'ta: {"x"', ':1}\n', '\n')).toEqual([
      [],
      [],
      [],
      [{ type: 'message', data: '{"x":1}' }],
    ])
  })

  test('skips comments, so a heartbeat yields no frame', () => {
    expect(parse(': ping\n\n', ':\n\ndata: a\n\n')).toEqual([
      [],
      [{ type: 'message', data: 'a' }],
    ])
  })

  test('joins data lines with a newline and drops only one leading space', () => {
    expect(parse('data:a\ndata:  b\n\n')).toEqual([
      [{ type: 'message', data: 'a\n b' }],
    ])
  })

  test('accepts \\r\\n and \\r line endings, even a \\r\\n split across chunks', () => {
    expect(parse('data: a\r\n\r\ndata: b\r\rdata: c\r', '\n\r\n')).toEqual([
      [
        { type: 'message', data: 'a' },
        { type: 'message', data: 'b' },
      ],
      [{ type: 'message', data: 'c' }],
    ])
  })

  test('a blank line with no data dispatches nothing and resets event:', () => {
    expect(parse('event: history\n\ndata: a\n\n')).toEqual([
      [{ type: 'message', data: 'a' }],
    ])
  })
})

describe('sseFrames', () => {
  test('yields one array per chunk read, and drops an unfinished last frame', async () => {
    const got: Array<Array<string>> = []
    for await (const frames of sseFrames(
      body('data: a\n\ndata: b\n\n', 'data: c\n', '\ndata: cut'),
    )) {
      got.push(frames.map((f) => f.data))
    }
    expect(got).toEqual([['a', 'b'], [], ['c']])
  })
})
