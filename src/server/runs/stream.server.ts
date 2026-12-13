/** Entries of a session's Redis Stream, and the batched writer. */
import { LIMITS, trim } from './keys.server'
import type { Redis, RunEnd } from './keys.server'
import type { StartedPayload } from '@/lib/runsApi'

/**
 * One entry of a session's Redis Stream: the run's start, our envelope
 * around a /run_sse frame, or the run's end. In Redis its fields are all strings
 * (`{runId, type, partial, data}`); `toEntry` reads them into this.
 */
export type Entry = {
  /** Redis stream id ("ms-seq"), not ADK's event id. */
  id: string
  /** RunBus's id for the run; ADK's invocationId comes later, inside data. */
  runId: string
} & (
  | {
      type: 'started'
      /**
       * JSON of a `StartedPayload` (src/lib/runsApi.ts), passed to the
       * browser unparsed as the `started` frame. /run_sse doesn't echo the
       * message, so this is how other windows see the question before ADK
       * answers.
       */
      data: string
    }
  | {
      type: 'event'
      /** Copied from the ADK event, so compaction needn't parse `data`. */
      partial: boolean
      /** One /run_sse frame as ADK sent it: JSON of an AdkEvent, unparsed. */
      data: string
    }
  | { type: 'done'; outcome: RunEnd }
  | {
      type: 'pending'
      /**
       * JSON array of `PendingItem`s: the whole pending list after a change
       * (written by RunBus's scripts and the ADK plugin). Its `runId` is the
       * lock's, or empty when no run held the lock; it belongs to no run.
       */
      data: string
    }
)

const RUN_ENDS: Array<RunEnd> = ['completed', 'cancelled', 'interrupted']

export type RawEntry = { id: string; message: Record<string, string> }

export function toEntry({ id, message: f }: RawEntry): Entry {
  const runId = f.runId ?? ''
  if (f.type === 'done') {
    const outcome = RUN_ENDS.find((o) => o === f.data) ?? 'completed'
    return { id, runId, type: 'done', outcome }
  }
  if (f.type === 'pending') {
    return { id, runId, type: 'pending', data: f.data ?? '[]' }
  }
  if (f.type === 'started') {
    return { id, runId, type: 'started', data: f.data ?? '' }
  }
  return {
    id,
    runId,
    type: 'event',
    partial: f.partial === '1',
    data: f.data ?? '',
  }
}

/** "ms-seq" as a comparable pair. */
export function streamId(id: string): [number, number] {
  const [ms, seq] = id.split('-')
  return [Number(ms), Number(seq ?? 0)]
}
export function idAfter(a: string, b: string) {
  const [am, as] = streamId(a)
  const [bm, bs] = streamId(b)
  return am > bm || (am === bm && as > bs)
}

/**
 * Drops partial entries that a later complete event already covers: only the
 * message still being typed needs its partials.
 */
export function compactBacklog(entries: Array<Entry>) {
  let lastComplete = -1
  entries.forEach((e, i) => {
    if (e.type === 'event' && !e.partial) lastComplete = i
  })
  return entries.filter(
    (e, i) => e.type !== 'event' || !e.partial || i > lastComplete,
  )
}

/** Appends entries to a run's stream in batches (see WRITE_BATCH). */
export class StreamWriter {
  private buf: Array<Record<string, string>> = []
  private timer: ReturnType<typeof setTimeout> | null = null
  private flushing: Promise<void> = Promise.resolve()

  constructor(
    private redis: Redis,
    private key: string,
    private runId: string,
  ) {}

  /** The run's first entry (see Entry's `started`). */
  started(payload: StartedPayload) {
    this.push({
      runId: this.runId,
      type: 'started',
      data: JSON.stringify(payload),
    })
  }

  put(data: string, partial: boolean) {
    this.push({
      runId: this.runId,
      type: 'event',
      partial: partial ? '1' : '0',
      data,
    })
  }

  private push(fields: Record<string, string>) {
    this.buf.push(fields)
    this.timer ??= setTimeout(() => {
      this.timer = null
      void this.flush()
    }, LIMITS.writeBatchMs)
  }

  flush() {
    const batch = this.buf.splice(0)
    if (!batch.length) return this.flushing
    this.flushing = this.flushing.then(async () => {
      try {
        const pipe = this.redis.multi()
        for (const fields of batch) {
          pipe.xAdd(this.key, '*', fields, trim())
        }
        pipe.expire(this.key, LIMITS.streamTtlS)
        await pipe.execAsPipeline()
      } catch (err) {
        // Viewers miss these entries; a feed catches up from the session
        // store at the run's end. The run itself goes on.
        console.error(`[runBus] writing ${batch.length} entries failed`, err)
      }
    })
    return this.flushing
  }

  async close() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    await this.flush()
  }
}
