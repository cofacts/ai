/**
 * Reads a Server-Sent Events response body. Used on both sides: the browser
 * reads the BFF's /api/runs/:sessionId/events, the BFF reads ADK's /run_sse.
 *
 * Follows the SSE format (https://html.spec.whatwg.org/multipage/server-sent-events.html#parsing-an-event-stream):
 * lines end in \n, \r\n or \r; a blank line ends a frame; `data:` lines are
 * joined with \n; one space after the colon is dropped; lines starting with
 * `:` are comments (our heartbeats). `id:` and `retry:` are not used here.
 */

export interface SseFrame {
  /** The `event:` field; "message" when there is none. */
  type: string
  data: string
}

/**
 * The frames of an SSE body, one array per chunk read (possibly empty), so a
 * caller can act once per burst rather than once per frame. Frames without
 * data (comments, heartbeats) are skipped. Cancels the body when the caller
 * stops early or the read fails.
 */
export async function* sseFrames(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<Array<SseFrame>> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  const parser = new SseParser()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      yield parser.push(decoder.decode(value, { stream: true }))
    }
    // A frame without its closing blank line is dropped, as the format says.
  } finally {
    await reader.cancel().catch(() => {})
  }
}

/** Incremental SSE parser: feed it text, get the frames it completes. */
export class SseParser {
  private buffer = ''
  private data: Array<string> = []
  private type = ''

  push(text: string): Array<SseFrame> {
    this.buffer += text
    const frames: Array<SseFrame> = []
    const eol = /\r\n|\r|\n/g
    let start = 0
    for (let m = eol.exec(this.buffer); m; m = eol.exec(this.buffer)) {
      // A \r at the very end may be the first half of \r\n: wait for more.
      if (m[0] === '\r' && m.index === this.buffer.length - 1) break
      this.line(this.buffer.slice(start, m.index), frames)
      start = m.index + m[0].length
    }
    this.buffer = this.buffer.slice(start)
    return frames
  }

  private line(line: string, frames: Array<SseFrame>) {
    if (line === '') {
      if (this.data.length) {
        frames.push({
          type: this.type || 'message',
          data: this.data.join('\n'),
        })
      }
      this.data = []
      this.type = ''
      return
    }
    if (line.startsWith(':')) return
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') this.data.push(value)
    else if (field === 'event') this.type = value
  }
}
