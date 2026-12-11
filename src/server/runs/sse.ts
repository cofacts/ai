/** SSE frames: the ones feeds send, and reading /run_sse's. */
export const encoder = new TextEncoder()
export const HEARTBEAT = ': heartbeat\n\n'
export const dataFrame = (data: string) => `data: ${data}\n\n`
export const historyFrame = (data: string) =>
  `event: history\ndata: ${data}\n\n`
export const endFrame = (outcome: string) => `event: end\ndata: ${outcome}\n\n`
export const syncedFrame = (running: boolean) =>
  `event: synced\ndata: ${JSON.stringify({ running })}\n\n`

/** The `data:` payloads of an SSE body, one per frame. */
export async function* sseData(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split('\n\n')
      buffer = parts.pop() ?? ''
      for (const part of parts) {
        let data = ''
        for (const line of part.split('\n')) {
          if (line.startsWith('data: ')) data += line.slice(6)
        }
        if (data) yield data
      }
    }
  } finally {
    reader.releaseLock()
  }
}
