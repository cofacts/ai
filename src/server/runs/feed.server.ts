import {
  dataFrame,
  endFrame,
  historyFrame,
  pendingFrame,
  startedFrame,
} from './sse.server'
import type { AdkAccess, AdkEvent } from './adk.server'
import type { RunEnd } from './keys.server'
import type { Entry } from './stream.server'
import type { StartedPayload } from '@/lib/runsApi'
import { runInvocationId } from '@/lib/runsApi'

/** ADK stamps events on its own clock; allow for it differing from ours. */
const CLOCK_SLACK_S = 5

/** One feed's view of the runs it has seen. */
export class Feed {
  runId: string | null = null
  invocationId: string | null = null
  /** Epoch seconds, from the run's `started` entry. */
  private startedAt: number | null = null

  constructor(
    private adk: AdkAccess,
    private userId: string,
    private sessionId: string,
    private sent: Set<string>,
  ) {}

  async *take(e: Entry): AsyncGenerator<string> {
    if (e.type === 'pending') {
      // The pending list belongs to the session, not to a run.
      yield pendingFrame(e.data)
      return
    }
    if (e.type === 'done') {
      if (e.runId === this.runId || this.runId === null) {
        yield* this.finish(e.outcome)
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
    if (e.type === 'started') {
      try {
        const { startedAt } = JSON.parse(e.data) as StartedPayload
        if (typeof startedAt === 'number') this.startedAt = startedAt
      } catch {
        // the frame is passed on as is
      }
      yield startedFrame(e.data)
      return
    }
    if (!e.partial) {
      try {
        const meta = JSON.parse(e.data) as AdkEvent
        // An injected message joins the run it was injected into.
        this.invocationId ??= runInvocationId(meta) ?? null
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
    //
    // Events stored since the run started count too: an edit's rewind marker
    // carries ADK's own invocation id and never comes through /run_sse.
    const since =
      this.startedAt === null ? null : this.startedAt - CLOCK_SLACK_S
    const missed = (stored ?? []).filter(
      (e) =>
        (!this.invocationId ||
          runInvocationId(e) === this.invocationId ||
          (since !== null && (e.timestamp ?? 0) >= since)) &&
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
    this.startedAt = null
    yield endFrame(outcome)
  }
}
