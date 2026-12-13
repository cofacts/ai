/**
 * Background runs, run from the BFF: a turn keeps going after the browser
 * goes away, and every open window watches it live.
 *
 * ADK's /run_sse cancels a run when its HTTP connection closes
 * (google/adk-python#4029). Here the BFF holds that connection itself, not
 * the browser: `start()` opens /run_sse and drains it in a task no request
 * owns, so closing the tab only stops watching. ADK is used as it is.
 *
 * - Every frame the run sends, partial or not, is appended to the session's
 *   Redis Stream, in 50ms batches.
 * - Each open session page keeps one feed, `openEvents()`: the stored events,
 *   then the latest run from its first entry, then every run live as it is
 *   written, from any process. It never ends by itself; the next run wakes
 *   it through the same stream key.
 * - `StreamHub` serves all of a process's feeds with one blocking XREAD over
 *   every watched key, so Redis connections grow with processes, not tabs.
 * - Stop is a request: the RunBus holding the run aborts its /run_sse request, and ADK
 *   cancels the run (and stores its INVOCATION_ABORTED marker). A cancel
 *   that lands on another process goes through a Redis flag.
 *
 * Redis keys (all prefixed and all expiring, since the production Redis is
 * shared with rumors-line-bot and has no `maxmemory`):
 *
 * - `cofacts-ai:run:{user}:{sid}`: the lock. JSON `{runId, owner}` for a
 *   run, `{stateWrite}` while a session-state write happens.
 * - `cofacts-ai:stream:{user}:{sid}`: the stream. Entries are
 *   `{runId, type, partial, data}`; `type` is `started`, `event`, `done` or `pending`.
 * - `cofacts-ai:pending:{user}:{sid}`: a list of messages sent while a run
 *   went, waiting for it to take them in. Every change also writes the whole
 *   list to the stream as a `pending` entry.
 * - `cofacts-ai:cancel:{user}:{sid}`: a cancel request for the run whose
 *   `runId` it holds.
 *
 * The modules here:
 *
 * - `runBus.server.ts`: `RunBus`, which starts, drains, stops and serves runs.
 * - `feed.server.ts`: one viewer's feed, and its catch-up from ADK at a run's end.
 * - `streamHub.server.ts`: `StreamHub`, the process's one XREAD.
 * - `stream.server.ts`: stream entries and `StreamWriter`, the batched XADD.
 * - `keys.server.ts`: key names, `LIMITS` and the lock scripts.
 * - `sse.server.ts`: the SSE frames a feed sends (parsing SSE is src/lib/sse.ts).
 * - `adk.server.ts`: what `RunBus` needs from ADK (`AdkAccess`), so tests can fake it.
 * - `index.server.ts`: the process's `RunBus`, wired to ADK over HTTP, and the routes' middleware.
 *
 * See docs/decisions/20261114-background-runs-redis-streams.md.
 */
import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { createClient } from 'redis'
import { Feed } from './feed.server'
import {
  ENQUEUE_PENDING,
  FINISH_RUN,
  LIMITS,
  PENDING_TTL_S,
  RELEASE_LOCK,
  RENEW_LOCK,
  RESTORE_PENDING,
  TAKE_PENDING,
  WITHDRAW_PENDING,
  cancelKey,
  lockKey,
  pendingKey,
  streamKey,
  trim,
} from './keys.server'
import {
  HEARTBEAT,
  encoder,
  historyFrame,
  pendingFrame,
  syncedFrame,
} from './sse.server'
import {
  assertOwnFileData,
  hasInlineData,
  uploadInlineParts,
} from './attachments.server'
import { StreamWriter, compactBacklog, idAfter, toEntry } from './stream.server'
import { StreamHub } from './streamHub.server'
import type { RawEntry } from './stream.server'
import type { Redis, RunEnd } from './keys.server'
import type { AdkAccess, AdkEvent, RunSseFrame } from './adk.server'
import type { PendingItem, StartRequest, StartedPayload } from '@/lib/runsApi'
import { REWIND_METADATA_KEY, runInvocationId } from '@/lib/runsApi'
import { ARTIFACT_PLACEHOLDER } from '@/lib/adk'
import { applyRewinds } from '@/lib/rewinds'
import { sseFrames } from '@/lib/sse'

interface Run {
  runId: string
  userId: string
  sessionId: string
  lockValue: string
  controller: AbortController
  end: RunEnd | null
  done: Promise<void>
  /** Epoch seconds, as ADK's event timestamps. */
  startedAt: number
  /** The user's message and the sender's id, for the `started` entry. */
  newMessage: StartRequest['newMessage']
  sendId: string | undefined
  rewindBeforeInvocationId: string | undefined
  token: string | undefined
}

export { InvalidAttachment } from './attachments.server'
export class RunBusUnavailable extends Error {}
/** An edit named an event that isn't a live user message of the session. */
export class RewindTargetNotFound extends Error {}
/** An edit's run to stop did not let go of the session in time. */
export class RewindStopTimeout extends Error {}
/** ADK refused to start the run (e.g. 404 for an unknown session). */
export class AdkRunError extends Error {
  constructor(readonly status: number) {
    super(`ADK answered ${status}`)
  }
}

/**
 * `started`: a run began. `queued`: a run holds the session, so the message
 * waits in the pending queue (the run takes it in, or continues with it when
 * it ends). `started: false`: nothing happened; a run holds the session and
 * the message can't wait (it is an edit, or has parts of other kinds).
 */
export type StartResult =
  | { started: true }
  | { started: false }
  | { queued: true; pendingId: string }

/**
 * Whether a message can wait in the pending queue: text and attachments (the
 * files are saved as artifacts first; see attachments.server.ts).
 */
export function isQueueable(message: StartRequest['newMessage']) {
  const parts = message.parts
  return (
    Array.isArray(parts) &&
    parts.length > 0 &&
    parts.every((p) => typeof p.text === 'string' || p.inlineData || p.fileData)
  )
}

/** The queued messages' parts, then the new message's, as one user message. */
function withPendingParts(
  message: StartRequest['newMessage'],
  taken: Array<string>,
): StartRequest['newMessage'] {
  if (!taken.length) return message
  const queued = taken.flatMap((raw) => {
    try {
      return (JSON.parse(raw) as PendingItem).parts
    } catch {
      return []
    }
  })
  return {
    ...message,
    role: 'user',
    parts: [...queued, ...(message.parts ?? [])],
  }
}

/** What launch() needs beyond the lock it was given. */
interface LaunchArgs {
  userId: string
  sessionId: string
  runId: string
  lockValue: string
  newMessage: StartRequest['newMessage']
  sendId?: string
  rewindTo?: string
  token: string | undefined
  /**
   * Continuing a run that ended with messages waiting: the lock was handed
   * over with these (raw JSON) items already taken, and the stream is kept
   * (the last run's end is in it, and this run's `started` follows).
   */
  continuation?: Array<string>
}

/**
 * The user's message without the attachments' bytes (base64 inline data, up
 * to megabytes): windows that didn't send it show those as named files.
 */
export function withoutAttachmentBytes(
  message: StartRequest['newMessage'],
): StartedPayload['message'] {
  const { parts, ...rest } = message as { parts?: unknown }
  if (!Array.isArray(parts)) return message as StartedPayload['message']
  return {
    ...rest,
    parts: parts.map((part: unknown) => {
      const inline = (part as { inlineData?: Record<string, unknown> } | null)
        ?.inlineData
      if (!inline) return part
      const { data: _bytes, ...meta } = inline
      return { ...(part as object), inlineData: meta }
    }),
  } as StartedPayload['message']
}

/**
 * The message an edit sends: the new text parts from the request (the
 * browser's text and date note; anything else it sent is dropped), then the
 * attachments of the edited event as ADK stored them (`fileData` parts and
 * the `[Uploaded Artifact: ...]` placeholders, in their original order).
 * Attachments never come from the browser on this path.
 */
export function rewindMessage(
  requested: StartRequest['newMessage'],
  edited: AdkEvent,
): StartRequest['newMessage'] {
  const texts = (requested.parts ?? []).filter(
    (p) => typeof p.text === 'string' && p.text !== '',
  )
  const attachments = (edited.content?.parts ?? []).filter(
    (p) =>
      p.fileData ||
      (typeof p.text === 'string' && ARTIFACT_PLACEHOLDER.test(p.text.trim())),
  )
  return { ...requested, role: 'user', parts: [...texts, ...attachments] }
}

/** The stored user message an edit targets, if it is still part of the conversation. */
function editableEvent(stored: Array<AdkEvent>, eventId: string) {
  const event = applyRewinds(stored).find((e) => e.id === eventId)
  if (
    !event ||
    event.author !== 'user' ||
    event.content?.role !== 'user' ||
    !event.invocationId ||
    !event.content.parts?.some((p) => !p.functionResponse && !p.functionCall)
  ) {
    return null
  }
  return event
}

export class RunBus {
  readonly ownerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`
  readonly hub: StreamHub
  private runs = new Map<string, Run>()
  private closing = false

  constructor(
    readonly redis: Redis,
    hubRedis: Redis,
    readonly adk: AdkAccess,
  ) {
    this.hub = new StreamHub(hubRedis)
  }

  private static k(userId: string, sessionId: string) {
    return `${userId}\u0000${sessionId}`
  }

  async readLock(userId: string, sessionId: string) {
    const raw = await this.redis.get(lockKey(userId, sessionId))
    if (raw === null) return null
    try {
      return JSON.parse(raw) as {
        runId?: string
        owner?: string
        stateWrite?: string
      }
    } catch {
      return null
    }
  }

  /** The lock if a run holds it; null when free or held by a state write. */
  async readRunLock(userId: string, sessionId: string) {
    const lock = await this.readLock(userId, sessionId)
    return lock?.runId ? lock : null
  }

  async lockHeld(userId: string, sessionId: string, runId: string) {
    return (await this.readRunLock(userId, sessionId))?.runId === runId
  }

  private release(key: string, value: string) {
    return this.redis.eval(RELEASE_LOCK, { keys: [key], arguments: [value] })
  }

  /**
   * Starts a run. When the session already has one, a text message is
   * queued behind it (`queued`; see isQueueable) and anything else is
   * refused (`started: false`). Returns once ADK has accepted the run; its
   * events then come on the feed. Messages left waiting from before (the
   * last run was stopped, say) go along with the new one.
   */
  async start(args: {
    userId: string
    sessionId: string
    newMessage: StartRequest['newMessage']
    /** The sending window's id for this send, echoed in `started`. */
    sendId?: string
    /**
     * Editing: the id of the stored user event to rewind to. A run in
     * progress is stopped first (RewindStopTimeout if it won't let go) and
     * the queued messages are dropped, `newMessage` carries the new text only (see rewindMessage), and ADK
     * rewinds before storing it. RewindTargetNotFound for an unknown event.
     */
    rewindTo?: string
    token: string | undefined
  }): Promise<StartResult> {
    const { userId, sessionId, rewindTo } = args
    let newMessage = args.newMessage
    if (this.closing) throw new RunBusUnavailable('shutting down')
    // An edit takes its attachments from ADK's stored copy, not the browser.
    if (!rewindTo) {
      await assertOwnFileData(this.adk, userId, sessionId, newMessage)
    }
    if (rewindTo) {
      // An edit throws away what waits, then stops the run.
      await this.takePending(userId, sessionId, '')
      await this.stopForRewind(userId, sessionId)
    }

    const runId = randomUUID().replaceAll('-', '')
    const lockValue = JSON.stringify({ runId, owner: this.ownerId })
    const key = lockKey(userId, sessionId)
    const deadline = Date.now() + LIMITS.stateWriteLockMs
    while (
      (await this.redis.set(key, lockValue, {
        condition: 'NX',
        expiration: { type: 'PX', value: LIMITS.lockTtlMs },
      })) !== 'OK'
    ) {
      if (await this.readRunLock(userId, sessionId)) {
        // A run holds the session. A text message waits for it (queued in
        // the same script that checks the lock, so it can't miss the run's
        // end); an edit or attachments can't wait.
        if (rewindTo || !isQueueable(newMessage)) return { started: false }
        // Files wait as artifact references, uploaded before the queue push.
        // If the run ends meanwhile, the run we start takes the same parts
        // (a `fileData` goes through ADK's upload plugin untouched).
        if (hasInlineData(newMessage)) {
          newMessage = await uploadInlineParts(
            this.adk,
            userId,
            sessionId,
            newMessage,
          )
        }
        const pendingId = await this.enqueue(userId, sessionId, newMessage)
        if (pendingId) return { queued: true, pendingId }
        continue // the run ended meanwhile: take the lock
      }
      // A session-state write holds it for a moment: wait it out.
      if (Date.now() > deadline) return { started: false }
      await new Promise((r) => setTimeout(r, 50))
    }

    await this.launch({
      userId,
      sessionId,
      runId,
      lockValue,
      newMessage,
      sendId: args.sendId,
      rewindTo,
      token: args.token,
    })
    return { started: true }
  }

  /** Queues a message behind the session's run. Null when no run holds it. */
  private async enqueue(
    userId: string,
    sessionId: string,
    message: StartRequest['newMessage'],
  ) {
    const id = randomUUID().replaceAll('-', '')
    const item: PendingItem = {
      id,
      parts: message.parts ?? [],
      createdAt: Date.now() / 1000,
    }
    const queued = await this.redis.eval(ENQUEUE_PENDING, {
      keys: [
        lockKey(userId, sessionId),
        pendingKey(userId, sessionId),
        streamKey(userId, sessionId),
      ],
      arguments: [
        JSON.stringify(item),
        String(PENDING_TTL_S),
        String(LIMITS.streamMaxLen),
        String(LIMITS.streamTtlS),
      ],
    })
    return queued === 1 ? id : null
  }

  /**
   * Takes a queued message back before the run takes it in. False when it
   * has been sent (or never existed).
   */
  async withdraw(userId: string, sessionId: string, pendingId: string) {
    const removed = await this.redis.eval(WITHDRAW_PENDING, {
      keys: [
        lockKey(userId, sessionId),
        pendingKey(userId, sessionId),
        streamKey(userId, sessionId),
      ],
      arguments: [
        pendingId,
        String(LIMITS.streamMaxLen),
        String(LIMITS.streamTtlS),
      ],
    })
    return removed === 1
  }

  /** Takes every queued message (raw JSON items); the stream gets `[]`. */
  private async takePending(userId: string, sessionId: string, runId: string) {
    return (await this.redis.eval(TAKE_PENDING, {
      keys: [pendingKey(userId, sessionId), streamKey(userId, sessionId)],
      arguments: [
        runId,
        String(LIMITS.streamMaxLen),
        String(LIMITS.streamTtlS),
      ],
    })) as Array<string>
  }

  /** Puts taken messages back (the run they were taken for didn't start). */
  private async restorePending(
    userId: string,
    sessionId: string,
    taken: Array<string>,
  ) {
    if (!taken.length) return
    await this.redis
      .eval(RESTORE_PENDING, {
        keys: [pendingKey(userId, sessionId), streamKey(userId, sessionId)],
        arguments: [
          String(PENDING_TTL_S),
          String(LIMITS.streamMaxLen),
          String(LIMITS.streamTtlS),
          ...taken,
        ],
      })
      .catch((err: unknown) => {
        console.error('[runBus] putting back pending messages failed', err)
      })
  }

  /**
   * Starts a run that holds `lockValue` (taken by start(), or handed over by
   * a run that ended with messages waiting): asks ADK and begins draining.
   * Releases the lock and throws when ADK doesn't take the run.
   */
  private async launch(a: LaunchArgs) {
    const { userId, sessionId, rewindTo, runId, lockValue } = a
    const key = lockKey(userId, sessionId)
    const controller = new AbortController()
    const startedAt = Date.now() / 1000
    let response: Response
    let newMessage = a.newMessage
    let rewindBeforeInvocationId: string | undefined
    let taken = a.continuation ?? []
    try {
      // shutdown() may have begun while we took the lock; it won't see us.
      if (this.isClosing()) throw new RunBusUnavailable('shutting down')
      if (rewindTo) {
        // Read under the lock: nothing can add events meanwhile.
        const stored = await this.adk.sessionEvents(userId, sessionId)
        const edited = stored && editableEvent(stored, rewindTo)
        if (!edited) throw new RewindTargetNotFound(rewindTo)
        newMessage = rewindMessage(a.newMessage, edited)
        rewindBeforeInvocationId = edited.invocationId
      }
      if (!a.continuation) {
        // The stream key is per session; drop whatever a previous run left.
        await this.redis.del(streamKey(userId, sessionId))
        // Messages left waiting (e.g. the last run was stopped) go along
        // with this one; an edit throws them away.
        taken = await this.takePending(userId, sessionId, runId)
        if (rewindTo) taken = []
        else newMessage = withPendingParts(newMessage, taken)
      }
      response = await this.adk.runSse({
        userId,
        sessionId,
        newMessage,
        ...(rewindBeforeInvocationId
          ? {
              customMetadata: {
                [REWIND_METADATA_KEY]: rewindBeforeInvocationId,
              },
            }
          : {}),
        token: a.token,
        signal: controller.signal,
      })
      if (!response.ok || !response.body) {
        throw new AdkRunError(response.status)
      }
    } catch (err) {
      // No drain task yet to release the lock.
      await this.restorePending(userId, sessionId, taken)
      await this.release(key, lockValue).catch(() => {})
      throw err
    }

    const run: Run = {
      runId,
      userId,
      sessionId,
      lockValue,
      controller,
      end: null,
      done: Promise.resolve(),
      startedAt,
      newMessage,
      sendId: a.sendId,
      rewindBeforeInvocationId,
      token: a.token,
    }
    this.runs.set(RunBus.k(userId, sessionId), run)
    run.done = this.drain(run, response.body)
  }

  /**
   * Stops the session's run, wherever it runs, and waits until it has ended
   * and released the lock (which includes ADK storing its abort marker), so
   * an edit can rewind a quiet session. Bounded by LIMITS.rewindStopWaitMs.
   */
  private async stopForRewind(userId: string, sessionId: string) {
    const deadline = Date.now() + LIMITS.rewindStopWaitMs
    // A run that ended with messages waiting hands the lock to a
    // continuation; the queue was cleared above, but a message that slipped
    // in may have started one. Stop whatever holds the lock until it is free.
    for (;;) {
      const lock = await this.readRunLock(userId, sessionId)
      if (!lock?.runId) return
      if (Date.now() > deadline) throw new RewindStopTimeout(sessionId)
      const run = this.runs.get(RunBus.k(userId, sessionId))
      if (run) {
        if (!run.controller.signal.aborted) this.stop(run, 'cancelled')
      } else {
        // Another process owns it; it checks this key every second.
        await this.redis.set(cancelKey(userId, sessionId), lock.runId, {
          expiration: { type: 'EX', value: LIMITS.cancelTtlS },
        })
      }
      await new Promise((r) => setTimeout(r, 50))
    }
  }

  /**
   * Waits for ADK to store the marker of a run we aborted. ADK writes it
   * after it notices the closed connection, with the text the stopped
   * message had streamed (KeepPartialOnAbortPlugin), so the run's end, and
   * the feeds' catch-up at that end, must come after it. Holding the lock
   * until then also keeps a new run from starting while ADK still writes.
   */
  private async abortMarker(run: Run, invocationId: string | undefined) {
    const { userId, sessionId } = run
    const deadline = Date.now() + LIMITS.abortMarkerWaitMs
    while (Date.now() < deadline) {
      const stored = await this.adk
        .sessionEvents(userId, sessionId)
        .catch(() => null)
      if (
        stored?.some(
          (e) =>
            e.errorCode === 'INVOCATION_ABORTED' &&
            // Stopped before the first frame named the invocation: any
            // marker stored since this run started is its own (a run holds
            // the session, so no other invocation can abort meanwhile).
            (invocationId
              ? e.invocationId === invocationId
              : (e.timestamp ?? 0) >= run.startedAt),
        )
      ) {
        return
      }
      await new Promise((r) => setTimeout(r, 100))
    }
  }

  /** Asks the run to stop: aborts its /run_sse request. */
  private stop(run: Run, end: RunEnd) {
    run.end ??= end
    run.controller.abort()
  }

  private async drain(run: Run, body: ReadableStream<Uint8Array>) {
    const { userId, sessionId } = run
    const key = streamKey(userId, sessionId)
    const writer = new StreamWriter(this.redis, key, run.runId)
    // /run_sse never echoes the user's message, and its first frame waits
    // for the model. Other windows learn of the run, and see its question,
    // from this entry; ADK's stored copy reaches them at the run's end.
    const started: StartedPayload = {
      message: withoutAttachmentBytes(run.newMessage),
      startedAt: run.startedAt,
      sendId: run.sendId,
      ...(run.rewindBeforeInvocationId
        ? { rewindBeforeInvocationId: run.rewindBeforeInvocationId }
        : {}),
    }
    writer.started(started)
    const timeout = setTimeout(
      () => this.stop(run, 'interrupted'),
      LIMITS.runTimeoutMs,
    )
    let ticks = 0
    const keeper = setInterval(() => {
      ticks++
      void (async () => {
        try {
          const requested = await this.redis.get(cancelKey(userId, sessionId))
          if (requested === run.runId) this.stop(run, 'cancelled')
          if ((ticks * LIMITS.cancelPollMs) % LIMITS.lockRenewMs === 0) {
            await this.redis.eval(RENEW_LOCK, {
              keys: [lockKey(userId, sessionId)],
              arguments: [run.lockValue, String(LIMITS.lockTtlMs)],
            })
            await this.redis.expire(key, LIMITS.streamTtlS)
          }
        } catch (err) {
          console.error(`[runBus] keeping run ${run.runId} alive failed`, err)
        }
      })()
    }, LIMITS.cancelPollMs)

    let invocationId: string | undefined
    try {
      let first = true
      for await (const frames of sseFrames(body)) {
        for (const { data } of frames) {
          let frame: RunSseFrame
          try {
            frame = JSON.parse(data) as RunSseFrame
          } catch {
            continue
          }
          if ('error' in frame) {
            // The agent raised (e.g. Vertex 429); ADK then ends the stream
            // normally. Not an event: the run ends as interrupted.
            console.error(
              `[runBus] run ${run.runId} failed in ADK`,
              frame.error,
            )
            run.end ??= 'interrupted'
            continue
          }
          const event = frame
          if (first && event.invocationId) {
            first = false
            invocationId = runInvocationId(event)
          }
          writer.put(data, event.partial === true)
        }
      }
      run.end ??= 'completed'
    } catch (err) {
      if (!run.controller.signal.aborted) {
        console.error(`[runBus] run ${run.runId} failed`, err)
      }
      run.end ??= 'interrupted'
    } finally {
      clearTimeout(timeout)
      clearInterval(keeper)
      await writer.close()
      if (run.controller.signal.aborted) {
        await this.abortMarker(run, invocationId)
      }
      try {
        await this.redis
          .multi()
          .xAdd(
            key,
            '*',
            {
              runId: run.runId,
              type: 'done',
              partial: '0',
              data: run.end ?? 'completed',
            },
            trim(),
          )
          .expire(key, LIMITS.streamTtlAfterDoneS)
          .exec()
      } catch (err) {
        console.error(`[runBus] writing the end of ${run.runId} failed`, err)
      }
      // Separately: a lock left behind makes the session look busy.
      let next: {
        runId: string
        lockValue: string
        items: Array<string>
      } | null = null
      try {
        // Messages sent during the run, not taken in by it, get a run of
        // their own. Also after a stop: stopping with messages queued means
        // "stop that, answer these instead". Not after an interruption (a
        // redeploy, the time limit, an ADK error): the run is broken, so the
        // messages stay queued and go along with the next one.
        const carryOn = run.end !== 'interrupted' && !this.isClosing()
        if (!carryOn) {
          await this.release(lockKey(userId, sessionId), run.lockValue)
        } else {
          const nextRunId = randomUUID().replaceAll('-', '')
          const nextLock = JSON.stringify({
            runId: nextRunId,
            owner: this.ownerId,
          })
          const items = (await this.redis.eval(FINISH_RUN, {
            keys: [
              lockKey(userId, sessionId),
              pendingKey(userId, sessionId),
              key,
            ],
            arguments: [
              run.lockValue,
              nextLock,
              String(LIMITS.lockTtlMs),
              nextRunId,
              String(LIMITS.streamMaxLen),
              String(LIMITS.streamTtlS),
            ],
          })) as Array<string> | null
          if (items?.length) {
            next = { runId: nextRunId, lockValue: nextLock, items }
          }
        }
        await this.redis.del(cancelKey(userId, sessionId))
      } catch (err) {
        console.error(`[runBus] releasing ${run.runId} failed`, err)
      }
      if (this.runs.get(RunBus.k(userId, sessionId)) === run) {
        this.runs.delete(RunBus.k(userId, sessionId))
      }
      if (next) {
        try {
          await this.launch({
            userId,
            sessionId,
            runId: next.runId,
            lockValue: next.lockValue,
            newMessage: withPendingParts(
              { role: 'user', parts: [] },
              next.items,
            ),
            token: run.token,
            continuation: next.items,
          })
        } catch (err) {
          // launch() gave the messages back and released the lock.
          console.error(`[runBus] continuing after ${run.runId} failed`, err)
        }
      }
    }
  }

  /** Stops the session's run, wherever it runs. False when there is none. */
  async cancel(userId: string, sessionId: string) {
    const run = this.runs.get(RunBus.k(userId, sessionId))
    if (run) {
      this.stop(run, 'cancelled')
      return true
    }
    const lock = await this.readRunLock(userId, sessionId)
    if (!lock?.runId) return false
    // Another process owns it; it checks this key every second.
    await this.redis.set(cancelKey(userId, sessionId), lock.runId, {
      expiration: { type: 'EX', value: LIMITS.cancelTtlS },
    })
    return true
  }

  /**
   * Writes session state unless a run is going. Returns true if deferred.
   *
   * Any write to the session while a run is going makes the run's next write
   * fail with StaleSessionError, killing it. The write holds the session
   * lock while it happens, so no run can start in between (start() waits
   * for it). Another state write is waited out; only a run defers.
   */
  async writeState(
    userId: string,
    sessionId: string,
    stateDelta: Record<string, unknown>,
  ): Promise<boolean> {
    const key = lockKey(userId, sessionId)
    const token = JSON.stringify({ stateWrite: randomUUID() })
    const deadline = Date.now() + LIMITS.stateWriteLockMs
    while (
      (await this.redis.set(key, token, {
        condition: 'NX',
        expiration: { type: 'PX', value: LIMITS.stateWriteLockMs },
      })) !== 'OK'
    ) {
      if (await this.readRunLock(userId, sessionId)) return true
      if (Date.now() > deadline) return true
      await new Promise((r) => setTimeout(r, 50))
    }
    // Renewed while the write is out: if the lock expired first, a run could
    // start and then be killed by this write landing.
    const renew = setInterval(() => {
      void this.redis
        .eval(RENEW_LOCK, {
          keys: [key],
          arguments: [token, String(LIMITS.stateWriteLockMs)],
        })
        .catch(() => {})
    }, LIMITS.stateWriteLockMs / 2)
    try {
      await this.adk.patchState(userId, sessionId, stateDelta)
    } finally {
      clearInterval(renew)
      await this.release(key, token).catch(() => {})
    }
    return false
  }

  /**
   * Stops every run this process owns (redeploy, scale-in). Each ends as
   * interrupted, so its viewers can offer to ask again.
   */
  async shutdown() {
    this.closing = true
    const runs = [...this.runs.values()]
    for (const run of runs) this.stop(run, 'interrupted')
    await Promise.race([
      Promise.allSettled(runs.map((r) => r.done)),
      new Promise((r) => setTimeout(r, 2_500)),
    ])
    // Only now: this process's feeds read each run's end through the hub.
    this.hub.close()
  }

  /** Read through a method: it changes while start() awaits. */
  private isClosing() {
    return this.closing
  }

  runningCount() {
    return this.runs.size
  }

  /**
   * Whether Redis is connected, waiting up to `waitMs` for a connection in
   * progress. Commands fail fast while it is down (no offline queue), so
   * callers check this and fall back to working without background runs.
   */
  available(waitMs = 1_000): Promise<boolean> {
    if (this.redis.isReady) return Promise.resolve(true)
    return new Promise((resolve) => {
      const done = (ok: boolean) => {
        clearTimeout(timer)
        this.redis.off('ready', onReady)
        resolve(ok)
      }
      const onReady = () => done(true)
      const timer = setTimeout(() => done(false), waitMs)
      this.redis.on('ready', onReady)
    })
  }

  // ---- the feed ------------------------------------------------------------

  /**
   * The session's live feed (SSE bytes). Throws SessionNotFound for an
   * unknown session. Never ends by itself; in order:
   *
   * 1. `event: history`: stored events after the event id `since` (all of
   *    them without it, or if it isn't found).
   * 2. The latest run in the Redis stream, from its first entry (plain
   *    `data:` frames, partials included), and its `event: end` if it ended.
   * 3. `event: pending` with the messages waiting for the run (a JSON
   *    array), then `event: synced` with `{"running": bool}`.
   * 4. Live: each run's frames, each followed by its `event: end`, and
   *    `event: pending` whenever the waiting list changes.
   *    Heartbeats every feedBlockMs.
   *
   * Complete events can arrive twice (stored, and from a replay); they carry
   * ADK's event `id` for the client to drop repeats.
   */
  async openEvents(
    userId: string,
    sessionId: string,
    since: string | null,
    signal: AbortSignal,
  ): Promise<ReadableStream<Uint8Array>> {
    const stored = await this.adk.sessionEvents(userId, sessionId)
    if (stored === null) throw new SessionNotFound(sessionId)
    const frames = this.feedFrames(userId, sessionId, stored, since, signal)
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await frames.next()
          if (done) controller.close()
          else controller.enqueue(encoder.encode(value))
        } catch (err) {
          controller.error(err)
        }
      },
      async cancel() {
        await frames.return(undefined)
      },
    })
  }

  private async *feedFrames(
    userId: string,
    sessionId: string,
    stored: Array<AdkEvent>,
    since: string | null,
    signal: AbortSignal,
  ): AsyncGenerator<string> {
    let start = 0
    if (since) {
      const idx = stored.findIndex((e) => e.id === since)
      if (idx >= 0) start = idx + 1
    }
    const sent = new Set(stored.map((e) => e.id).filter(Boolean))
    const history = stored
      .slice(start)
      .filter((e) => !e.partial)
      .map((e) => historyFrame(JSON.stringify(e)))
    if (history.length) yield history.join('')

    const key = streamKey(userId, sessionId)
    const feed = new Feed(this.adk, userId, sessionId, sent)
    const raw: Array<RawEntry> = await this.redis.xRange(key, '-', '+')
    const entries = raw.map(toEntry)
    let last = entries.at(-1)?.id ?? '0-0'
    // Pending snapshots belong to no run (the current list is read below).
    const runEntries = entries.filter((x) => x.type !== 'pending')
    const latest = runEntries.at(-1)?.runId
    if (latest) {
      const replay: Array<string> = []
      for (const e of compactBacklog(
        runEntries.filter((x) => x.runId === latest),
      )) {
        for await (const f of feed.take(e)) replay.push(f)
      }
      if (replay.length) yield replay.join('')
    }
    const lock = await this.readRunLock(userId, sessionId)
    const lockRun = lock?.runId ?? null
    if (feed.runId !== null && feed.runId !== lockRun) {
      // The stream's latest run never wrote its end: the RunBus that held it is gone.
      for await (const f of feed.finish('interrupted')) yield f
    }
    // A run with the lock but no entries yet is running too.
    feed.runId ??= lockRun
    // The list as it is now; snapshots written after `last` follow live.
    const waiting = await this.redis.lRange(
      pendingKey(userId, sessionId),
      0,
      -1,
    )
    yield pendingFrame(`[${waiting.join(',')}]`)
    yield syncedFrame(feed.runId !== null)

    const { watcher, gapTo } = this.hub.subscribe(key, last)
    try {
      if (gapTo !== null) {
        // The hub was already past our starting point; read the gap.
        const gap: Array<RawEntry> = await this.redis.xRange(
          key,
          `(${last}`,
          gapTo,
        )
        for (const r of gap) {
          const e = toEntry(r)
          last = e.id
          for await (const f of feed.take(e)) yield f
        }
      }
      while (!signal.aborted) {
        const e = await watcher.next(LIMITS.feedBlockMs)
        if (e === null) {
          if (
            feed.runId !== null &&
            !(await this.lockHeld(userId, sessionId, feed.runId))
          ) {
            for await (const f of feed.finish('interrupted')) yield f
          }
          yield HEARTBEAT
          continue
        }
        if (!idAfter(e.id, last)) continue // already read with the gap
        last = e.id
        for await (const f of feed.take(e)) yield f
      }
    } finally {
      this.hub.unsubscribe(watcher)
    }
  }
}

export class SessionNotFound extends Error {}

// ---- the process-wide instance ---------------------------------------------

/**
 * Connects in the background; commands sent meanwhile wait in the client's
 * queue. node-redis reconnects by itself, and an 'error' listener is
 * required, or a dropped connection would crash the process.
 */
function connect(client: Redis, name: string) {
  client.on('error', (err) => {
    console.error(`[runBus] Redis (${name})`, err)
  })
  client.connect().catch((err: unknown) => {
    console.error(`[runBus] connecting to Redis (${name}) failed`, err)
  })
  return client
}

let bus: RunBus | undefined

/**
 * The process's RunBus. Background runs need Redis: without REDIS_URL this
 * throws RunBusUnavailable, and the chat answers 503.
 */
export function getRunBus(adk: () => AdkAccess): RunBus {
  if (bus) return bus
  const url = process.env.REDIS_URL
  if (!url) throw new RunBusUnavailable('REDIS_URL is not set')
  // Without an offline queue, a command sent while Redis is down fails at
  // once instead of hanging the request that waits on it.
  const redis = connect(
    createClient({ url, disableOfflineQueue: true }),
    'commands',
  )
  // XREAD BLOCK holds its connection; the hub gets one of its own.
  const hubRedis = connect(redis.duplicate(), 'stream reader')
  bus = new RunBus(redis, hubRedis, adk())
  const instance = bus
  // Nitro closes the server on SIGTERM and exits a few seconds later; stop
  // the runs first so their viewers get each run's end.
  process.once('SIGTERM', () => void instance.shutdown())
  return bus
}
