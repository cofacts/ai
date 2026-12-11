/**
 * One blocking XREAD per process over every watched stream key, fanned out
 * to the feeds that watch them.
 */
import { LIMITS } from './keys.server'
import { idAfter, toEntry } from './stream.server'
import type { Redis } from './keys.server'
import type { Entry, RawEntry } from './stream.server'

export class Watcher {
  private queue: Array<Entry> = []
  private waiting: ((e: Entry | null) => void) | null = null

  constructor(
    readonly key: string,
    public last: string,
  ) {}

  push(e: Entry) {
    if (this.waiting) {
      const w = this.waiting
      this.waiting = null
      w(e)
    } else {
      this.queue.push(e)
    }
  }

  /** The next entry, or null after timeoutMs. */
  next(timeoutMs: number): Promise<Entry | null> {
    const e = this.queue.shift()
    if (e) return Promise.resolve(e)
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiting = null
        resolve(null)
      }, timeoutMs)
      this.waiting = (entry) => {
        clearTimeout(timer)
        resolve(entry)
      }
    })
  }
}

/**
 * Reads every watched session stream with one blocking Redis connection.
 *
 * Each open feed waits for its session's next entry. One loop per process
 * blocks on all watched keys at once (XREAD takes many) and hands entries to
 * the feeds. A newly watched key joins the next XREAD, within hubBlockMs. If
 * the hub is already past a new feed's starting point, the feed reads the
 * gap itself (see subscribe), so nothing is missed.
 */
export class StreamHub {
  private watchers = new Map<string, Set<Watcher>>()
  private cursors = new Map<string, string>()
  private running = false
  private closed = false

  // A method, so a read after an await isn't narrowed away by the linter.
  private isClosed() {
    return this.closed
  }

  constructor(private redis: Redis) {}

  /**
   * Starts handing the key's entries after `last` to a new watcher. Returns
   * it, and the id the hub has already reached on this key when that is
   * past `last` (the caller reads that gap itself).
   */
  subscribe(key: string, last: string) {
    const watcher = new Watcher(key, last)
    let set = this.watchers.get(key)
    if (!set) this.watchers.set(key, (set = new Set()))
    set.add(watcher)
    const cur = this.cursors.get(key)
    let gapTo: string | null = null
    if (cur === undefined) this.cursors.set(key, last)
    else if (idAfter(cur, last)) gapTo = cur
    if (!this.running && !this.closed) {
      this.running = true
      void this.loop()
    }
    return { watcher, gapTo }
  }

  unsubscribe(w: Watcher) {
    const set = this.watchers.get(w.key)
    if (!set) return
    set.delete(w)
    if (!set.size) {
      this.watchers.delete(w.key)
      this.cursors.delete(w.key)
    }
  }

  watching() {
    let n = 0
    for (const s of this.watchers.values()) n += s.size
    return n
  }

  /** Stops the loop (process shutdown); open feeds end with their server. */
  close() {
    this.closed = true
  }

  private async loop() {
    try {
      while (this.cursors.size && !this.closed) {
        const keys = [...this.cursors.keys()]
        const ids = keys.map((k) => this.cursors.get(k)!)
        let res: Array<{ name: string; messages: Array<RawEntry> }> | null
        try {
          res = (await this.redis.xRead(
            keys.map((key, i) => ({ key, id: ids[i]! })),
            { BLOCK: LIMITS.hubBlockMs },
          )) as Array<{ name: string; messages: Array<RawEntry> }> | null
        } catch (err) {
          if (this.isClosed()) break
          console.error('[runBus] reading session streams failed', err)
          await new Promise((r) => setTimeout(r, 1000))
          continue
        }
        for (const { name: key, messages: items } of res ?? []) {
          for (const raw of items) {
            const e = toEntry(raw)
            if (this.cursors.has(key)) this.cursors.set(key, e.id)
            for (const w of this.watchers.get(key) ?? []) {
              if (idAfter(e.id, w.last)) {
                w.last = e.id
                w.push(e)
              }
            }
          }
        }
      }
    } finally {
      this.running = false
    }
  }
}
