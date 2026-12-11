/** Entries of a session's Redis Stream, and the batched writer. */
import { LIMITS, trim } from './keys'
import type { Redis } from './keys'

export interface Entry {
  id: string
  runId: string
  type: 'event' | 'done'
  partial: boolean
  data: string
}

export type RawEntry = { id: string; message: Record<string, string> }

export function toEntry({ id, message: f }: RawEntry): Entry {
  return {
    id,
    runId: f.runId ?? '',
    type: f.type === 'done' ? 'done' : 'event',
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
  return entries.filter((e, i) => !e.partial || i > lastComplete)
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

  put(data: string, partial: boolean) {
    this.buf.push({
      runId: this.runId,
      type: 'event',
      partial: partial ? '1' : '0',
      data,
    })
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
