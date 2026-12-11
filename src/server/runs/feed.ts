import { dataFrame, endFrame, historyFrame } from './sse'
import type { AdkAccess, StoredEvent } from './adk'
import type { RunEnd } from './keys'
import type { Entry } from './stream'

/** One feed's view of the runs it has seen. */
export class Feed {
  runId: string | null = null
  invocationId: string | null = null

  constructor(
    private adk: AdkAccess,
    private userId: string,
    private sessionId: string,
    private sent: Set<string>,
  ) {}

  async *take(e: Entry): AsyncGenerator<string> {
    if (e.type === 'done') {
      if (e.runId === this.runId || this.runId === null) {
        yield* this.finish((e.data || 'completed') as RunEnd)
      }
      return
    }
    if (e.runId !== this.runId) {
      if (this.runId !== null && this.invocationId) {
        // The previous run's end never reached this feed.
        yield* this.finish('interrupted')
      }
      this.runId = e.runId
      this.invocationId = null
    }
    if (!e.partial) {
      try {
        const meta = JSON.parse(e.data) as StoredEvent
        this.invocationId ??= meta.invocationId ?? null
        if (meta.id) this.sent.add(meta.id)
      } catch {
        // not JSON: pass it on as is
      }
    }
    yield dataFrame(e.data)
  }

  /**
   * Ends the run: sends its stored events the stream missed (a failed batch
   * write, MAXLEN trimming, ADK's abort marker), then the end.
   */
  async *finish(outcome: RunEnd): AsyncGenerator<string> {
    const stored = await this.adk
      .sessionEvents(this.userId, this.sessionId)
      .catch(() => null)
    // A run stopped before its first frame never named its invocation; the
    // events this feed hasn't sent are then the run's (it held the session),
    // such as the question and ADK's abort marker.
    const missed = (stored ?? []).filter(
      (e) =>
        (!this.invocationId || e.invocationId === this.invocationId) &&
        !e.partial &&
        e.id &&
        !this.sent.has(e.id),
    )
    for (const e of stored ?? []) if (e.id) this.sent.add(e.id)
    if (missed.length) {
      yield missed.map((e) => historyFrame(JSON.stringify(e))).join('')
    }
    this.runId = null
    this.invocationId = null
    yield endFrame(outcome)
  }
}
