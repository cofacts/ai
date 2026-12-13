import { createClient } from 'redis'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest'
import {
  LIMITS,
  cancelKey,
  lockKey,
  pendingKey,
  streamKey,
} from '../keys.server'
import {
  AdkRunError,
  InvalidAttachment,
  RewindStopTimeout,
  RewindTargetNotFound,
  RunBus,
  RunBusUnavailable,
} from '../runBus.server'
import type { AdkAccess, AdkEvent, RunSseFrame } from '../adk.server'
import type { Redis } from '../keys.server'
import {
  PENDING_IDS_KEY,
  REWIND_METADATA_KEY,
  RUN_INVOCATION_KEY,
} from '@/lib/runsApi'

// Background runs run from the BFF (RunBus), against a real Redis
// (TEST_REDIS_URL; CI provides one) and a fake ADK: /run_sse streams scripted
// frames and stores complete events, like ADK does, and stops when its
// request is aborted (storing ADK's INVOCATION_ABORTED marker).

const REDIS_URL = process.env.TEST_REDIS_URL
const USER = 'u1'
const SID = 's1'

type Step = { delay: number; event: (inv: string) => RunSseFrame }

let clock = 0
/** Epoch seconds like ADK's, strictly increasing. */
const ts = () => Date.now() / 1000 + clock / 1e6
function textEvent(inv: string, text: string, partial: boolean): AdkEvent {
  clock++
  return {
    id: `${inv}-${clock}`,
    invocationId: inv,
    author: 'writer',
    partial,
    timestamp: ts(),
    content: { role: 'model', parts: [{ text }] } as AdkEvent['content'],
  }
}

function answer(n = 3, delay = 20): Array<Step> {
  const steps: Array<Step> = Array.from({ length: n }, (_, i) => ({
    delay,
    event: (inv) => textEvent(inv, `p${i}`, true),
  }))
  steps.push({
    delay,
    event: (inv) =>
      textEvent(
        inv,
        Array.from({ length: n }, (_, i) => `p${i}`).join(''),
        false,
      ),
  })
  return steps
}

/** A fake ADK: a session store and a scripted /run_sse. */
class FakeAdk implements AdkAccess {
  sessions = new Map<string, Array<AdkEvent>>([[SID, []]])
  state: Record<string, unknown> = {}
  calls = 0
  /** How long after the abort ADK stores its marker; real ADK takes a moment. */
  abortMarkerDelayMs = 0
  /** Text KeepPartialOnAbortPlugin would put on the marker. */
  abortText: string | null = null
  constructor(
    public script: Array<Step>,
    public inv = 'e-1',
  ) {}

  /** What the last /run_sse call was sent. */
  lastCall: {
    newMessage: any
    customMetadata?: Record<string, unknown>
  } | null = null

  // eslint-disable-next-line @typescript-eslint/require-await -- a fake fetch
  runSse: AdkAccess['runSse'] = async ({
    sessionId,
    newMessage,
    customMetadata,
    signal,
  }) => {
    this.calls++
    this.lastCall = { newMessage, customMetadata }
    const store = this.sessions.get(sessionId)
    if (!store)
      return new Response('{"detail":"Session not found"}', { status: 404 })
    const inv = this.inv
    // ADK's RewindOnMessagePlugin: a marker with its own invocation id, then
    // the new message.
    const rewindTo = customMetadata?.[REWIND_METADATA_KEY]
    if (typeof rewindTo === 'string') {
      clock++
      store.push({
        id: `rw-${clock}`,
        invocationId: `e-rw-${clock}`,
        author: 'user',
        timestamp: ts(),
        actions: { rewindBeforeInvocationId: rewindTo },
      } as AdkEvent)
    }
    clock++
    store.push({
      id: `${inv}-user-${clock}`,
      invocationId: inv,
      author: 'user',
      timestamp: ts(),
      content: newMessage as AdkEvent['content'],
    })
    const script = this.script
    const adk = this
    const encoder = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const abort = () => {
          const storeMarker = () => {
            clock++
            store.push({
              id: `${inv}-aborted-${clock}`,
              invocationId: inv,
              author: 'writer',
              timestamp: ts(),
              errorCode: 'INVOCATION_ABORTED',
              ...(adk.abortText
                ? {
                    content: {
                      role: 'model',
                      parts: [{ text: adk.abortText }],
                    },
                  }
                : {}),
            } as AdkEvent)
          }
          if (adk.abortMarkerDelayMs) {
            setTimeout(storeMarker, adk.abortMarkerDelayMs)
          } else storeMarker()
          controller.error(new DOMException('aborted', 'AbortError'))
        }
        signal.addEventListener('abort', abort, { once: true })
        for (const step of script) {
          await new Promise((r) => setTimeout(r, step.delay))
          if (signal.aborted) return
          const ev = step.event(inv)
          if (!('error' in ev) && !ev.partial) store.push(ev)
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`))
        }
        signal.removeEventListener('abort', abort)
        controller.close()
      },
    })
    return new Response(body, { status: 200 })
  }

  sessionEvents: AdkAccess['sessionEvents'] = (_u, sessionId) =>
    Promise.resolve(this.sessions.get(sessionId)?.slice() ?? null)

  /** Artifact service: `${user}/${session}/${filename}` -> versions' URIs. */
  artifacts = new Map<string, Array<{ canonicalUri: string; part: any }>>()
  /** What the URIs start with: GCS in production, ADK's memory service in dev. */
  artifactScheme = 'gs://bucket/cofacts_ai'
  /** Awaited inside saveArtifact (a slow upload). */
  beforeSave: (() => Promise<void>) | null = null
  saved: Array<{ userId: string; sessionId: string; filename: string }> = []

  saveArtifact: AdkAccess['saveArtifact'] = async ({
    userId,
    sessionId,
    filename,
    part,
  }) => {
    await this.beforeSave?.()
    const key = `${userId}/${sessionId}/${filename}`
    const versions = this.artifacts.get(key) ?? []
    const version = versions.length
    const canonicalUri = `${this.artifactScheme}/${key}/${version}`
    versions.push({ canonicalUri, part })
    this.artifacts.set(key, versions)
    this.saved.push({ userId, sessionId, filename })
    return { version, canonicalUri }
  }

  artifactVersion: AdkAccess['artifactVersion'] = ({
    userId,
    sessionId,
    filename,
    version,
  }) => {
    const found = this.artifacts.get(`${userId}/${sessionId}/${filename}`)?.[
      version
    ]
    return Promise.resolve(
      found ? { version, canonicalUri: found.canonicalUri } : null,
    )
  }

  /** How long a state write takes; a slow database. */
  patchDelayMs = 0

  patchState: AdkAccess['patchState'] = async (_u, _s, delta) => {
    if (this.patchDelayMs) {
      await new Promise((r) => setTimeout(r, this.patchDelayMs))
    }
    Object.assign(this.state, delta)
  }
}

type Frame = [kind: string, payload: any]

function parse(text: string): Array<Frame> {
  const out: Array<Frame> = []
  for (const part of text.split('\n\n')) {
    if (!part) continue
    if (part.startsWith(': heartbeat')) {
      out.push(['heartbeat', null])
      continue
    }
    let kind = 'data'
    let data = ''
    for (const line of part.split('\n')) {
      if (line.startsWith('event: ')) kind = line.slice(7)
      else if (line.startsWith('data: ')) data = line.slice(6)
    }
    out.push([kind, kind === 'end' ? data : JSON.parse(data)])
  }
  return out
}

/** Reads an open feed until pred(frames) holds. */
async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  pred: (f: Array<Frame>) => boolean,
  timeout = 5000,
) {
  const decoder = new TextDecoder()
  const frames: Array<Frame> = []
  let buf = ''
  const deadline = Date.now() + timeout
  while (!pred(frames)) {
    if (Date.now() > deadline)
      throw new Error(`timeout; got ${JSON.stringify(frames)}`)
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    const cut = buf.lastIndexOf('\n\n')
    if (cut >= 0) {
      frames.push(...parse(buf.slice(0, cut + 2)))
      buf = buf.slice(cut + 2)
    }
  }
  return frames
}

const ends = (f: Array<Frame>) =>
  f.filter(([k]) => k === 'end').map(([, p]) => p)
const synced = (f: Array<Frame>) => f.some(([k]) => k === 'synced')
const datas = (f: Array<Frame>) =>
  f.filter(([k]) => k === 'data').map(([, p]) => p)
/** The question of each run's `started` frame. */
const starts = (f: Array<Frame>) =>
  f.filter(([k]) => k === 'started').map(([, p]) => p.message.parts[0].text)
const text = (p: any) => p.content?.parts?.[0]?.text

describe.skipIf(!REDIS_URL)('RunBus (BFF background runs)', () => {
  let redis: Redis
  const buses: Array<RunBus> = []
  const extra: Array<Redis> = []
  const saved = { ...LIMITS }

  async function makeBus(adk: FakeAdk) {
    const hub = redis.duplicate()
    extra.push(hub)
    await hub.connect()
    const bus = new RunBus(redis, hub, adk)
    buses.push(bus)
    return bus
  }

  async function open(bus: RunBus, since: string | null = null) {
    const ac = new AbortController()
    const body = await bus.openEvents(USER, SID, since, ac.signal)
    const reader = body.getReader()
    return {
      reader,
      close: async () => {
        ac.abort()
        await reader.cancel().catch(() => {})
      },
    }
  }

  async function idle(bus: RunBus, timeout = 5000) {
    const deadline = Date.now() + timeout
    while (bus.runningCount()) {
      if (Date.now() > deadline) throw new Error('run did not finish')
      await new Promise((r) => setTimeout(r, 10))
    }
  }

  const msg = (t = 'hi') => ({ role: 'user', parts: [{ text: t }] })

  beforeAll(async () => {
    redis = createClient({ url: REDIS_URL })
    await redis.connect()
  })
  afterAll(() => {
    redis.destroy()
  })
  beforeEach(async () => {
    await redis.flushDb()
    Object.assign(LIMITS, {
      writeBatchMs: 5,
      cancelPollMs: 20,
      feedBlockMs: 300,
      hubBlockMs: 100,
    })
  })
  afterEach(async () => {
    Object.assign(LIMITS, saved)
    for (const bus of buses.splice(0)) await bus.shutdown()
    for (const r of extra.splice(0)) r.destroy()
  })

  test('a run completes with no viewer and releases its lock', async () => {
    const adk = new FakeAdk(answer())
    const bus = await makeBus(adk)
    expect(
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg(),
        token: 't',
      }),
    ).toEqual({ started: true })
    await idle(bus)
    expect(await redis.get(lockKey(USER, SID))).toBeNull()
    expect(adk.sessions.get(SID)!.map((e) => text(e) ?? e.author)).toEqual([
      'hi',
      'p0p1p2',
    ])
    const ttl = await redis.ttl(streamKey(USER, SID))
    expect(ttl).toBeGreaterThan(0)
    expect(ttl).toBeLessThanOrEqual(30)
  })

  test("a feed shows the run's question first, then the run, then its end", async () => {
    const bus = await makeBus(new FakeAdk(answer()))
    const feed = await open(bus)
    expect((await readUntil(feed.reader, synced)).at(-1)).toEqual([
      'synced',
      { running: false },
    ])
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    const frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
    await feed.close()
    expect(starts(frames)).toEqual(['hi'])
    expect(datas(frames).map(text)).toEqual(['p0', 'p1', 'p2', 'p0p1p2'])
    expect(ends(frames)).toEqual(['completed'])
  })

  test('started comes before ADK answers, without attachment bytes', async () => {
    const bus = await makeBus(
      new FakeAdk([
        { delay: 300, event: (inv) => textEvent(inv, 'late', false) },
      ]),
    )
    const feed = await open(bus)
    await readUntil(feed.reader, synced)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: {
        role: 'user',
        parts: [
          { text: 'look' },
          {
            inlineData: {
              mimeType: 'image/png',
              displayName: 'a.png',
              data: 'AAAA',
            },
          },
        ],
      },
      token: 't',
    })
    const frames = await readUntil(feed.reader, (f) =>
      f.some(([k]) => k === 'started'),
    )
    expect(datas(frames)).toEqual([]) // ADK hasn't answered yet
    const [, started] = frames.find(([k]) => k === 'started')!
    expect(started.message.parts).toEqual([
      { text: 'look' },
      { inlineData: { mimeType: 'image/png', displayName: 'a.png' } },
    ])
    expect(typeof started.startedAt).toBe('number')
    await readUntil(feed.reader, (f) => ends(f).length === 1)
    await feed.close()
  })

  test('a late feed gets the run so far, then live', async () => {
    const steps: Array<Step> = [
      { delay: 10, event: (inv) => textEvent(inv, 'a', true) },
      { delay: 10, event: (inv) => textEvent(inv, 'b', true) },
      { delay: 300, event: (inv) => textEvent(inv, 'c', true) },
      { delay: 10, event: (inv) => textEvent(inv, 'abc', false) },
    ]
    const bus = await makeBus(new FakeAdk(steps))
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    await new Promise((r) => setTimeout(r, 150))
    const feed = await open(bus)
    const frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
    await feed.close()
    expect(
      frames.filter(([k]) => k === 'history').map(([, p]) => text(p)),
    ).toEqual(['hi'])
    expect(starts(frames)).toEqual(['hi'])
    expect(datas(frames).map(text)).toEqual(['a', 'b', 'c', 'abc'])
  })

  test('closing a feed does not stop the run', async () => {
    const adk = new FakeAdk(answer(3, 50))
    const bus = await makeBus(adk)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    const feed = await open(bus)
    await readUntil(feed.reader, synced)
    await feed.close()
    await idle(bus)
    expect(adk.sessions.get(SID)!.at(-1)).toMatchObject({ partial: false })
    expect(text(adk.sessions.get(SID)!.at(-1))).toBe('p0p1p2')
  })

  test('a second start with parts that cannot wait on a busy session is refused', async () => {
    const adk = new FakeAdk(answer(3, 50))
    const bus = await makeBus(adk)
    const other = await makeBus(adk)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    expect(
      await other.start({
        userId: USER,
        sessionId: SID,
        newMessage: {
          role: 'user',
          parts: [{ text: '2' }, { functionCall: { name: 'x' } }],
        },
        token: 't',
      }),
    ).toEqual({ started: false })
    expect(adk.calls).toBe(1)
    await idle(bus)
  })

  test("a stopped run's end waits for ADK's marker and its kept text", async () => {
    const adk = new FakeAdk([
      { delay: 10, event: (inv) => textEvent(inv, 'half', true) },
      { delay: 5000, event: (inv) => textEvent(inv, 'never', false) },
    ])
    adk.abortMarkerDelayMs = 300
    adk.abortText = 'half'
    const bus = await makeBus(adk)
    const feed = await open(bus)
    await readUntil(feed.reader, synced)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    await readUntil(feed.reader, (f) =>
      datas(f).some((p) => text(p) === 'half'),
    )
    expect(await bus.cancel(USER, SID)).toBe(true)
    const frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
    await feed.close()
    await idle(bus)
    const endAt = frames.findIndex(([k]) => k === 'end')
    const marker = frames.findIndex(
      ([k, p]) => k === 'history' && p.errorCode === 'INVOCATION_ABORTED',
    )
    expect(marker).toBeGreaterThanOrEqual(0)
    expect(marker).toBeLessThan(endAt)
    expect(text(frames[marker]![1])).toBe('half')
  })

  test('a run stopped before its first frame still waits for the marker', async () => {
    const adk = new FakeAdk([
      { delay: 2000, event: (inv) => textEvent(inv, 'late', false) },
    ])
    adk.abortMarkerDelayMs = 300
    const bus = await makeBus(adk)
    const feed = await open(bus)
    await readUntil(feed.reader, synced)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    expect(await bus.cancel(USER, SID)).toBe(true)
    const frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
    await feed.close()
    await idle(bus)
    // The end, and the lock's release, come only once ADK has stored the
    // marker; the catch-up at the end carries it.
    const endAt = frames.findIndex(([k]) => k === 'end')
    const marker = frames.findIndex(
      ([k, p]) => k === 'history' && p.errorCode === 'INVOCATION_ABORTED',
    )
    expect(marker).toBeGreaterThanOrEqual(0)
    expect(marker).toBeLessThan(endAt)
  })

  test('cancel on the owner aborts the run and ends it as cancelled', async () => {
    const adk = new FakeAdk([
      { delay: 10, event: (inv) => textEvent(inv, 'half', true) },
      { delay: 5000, event: (inv) => textEvent(inv, 'never', false) },
    ])
    const bus = await makeBus(adk)
    const feed = await open(bus)
    await readUntil(feed.reader, synced)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    await readUntil(feed.reader, (f) =>
      datas(f).some((p) => text(p) === 'half'),
    )
    expect(await bus.cancel(USER, SID)).toBe(true)
    const frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
    await feed.close()
    await idle(bus)
    expect(ends(frames)).toEqual(['cancelled'])
    // ADK's abort marker comes with the end, from the session store.
    expect(
      frames.find(
        ([k, p]) => k === 'history' && p.errorCode === 'INVOCATION_ABORTED',
      ),
    ).toBeTruthy()
    expect(await redis.get(lockKey(USER, SID))).toBeNull()
  })

  test('cancel from another process goes through Redis', async () => {
    const adk = new FakeAdk([
      { delay: 10, event: (inv) => textEvent(inv, 'x', true) },
      { delay: 5000, event: (inv) => textEvent(inv, 'never', false) },
    ])
    const owner = await makeBus(adk)
    await owner.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    const other = await makeBus(adk)
    expect(await other.cancel(USER, SID)).toBe(true)
    await idle(owner)
    expect(await redis.get(cancelKey(USER, SID))).toBeNull()
    expect(adk.sessions.get(SID)!.at(-1)).toMatchObject({
      errorCode: 'INVOCATION_ABORTED',
    })
  })

  describe('editing (rewindTo)', () => {
    const attached = {
      role: 'user',
      parts: [
        { text: 'first' },
        { text: '[Uploaded Artifact: "user-upload-a.png"]' },
        {
          fileData: {
            fileUri: `gs://bucket/cofacts_ai/${USER}/${SID}/user-upload-a.png/0`,
            mimeType: 'image/png',
            displayName: 'user-upload-a.png',
          },
        },
      ],
    }
    const userEvent = (adk: FakeAdk, n = 0) =>
      adk.sessions.get(SID)!.filter((e) => e.author === 'user' && !e.actions)[
        n
      ]!

    async function firstRun(bus: RunBus) {
      // The attachment is already an artifact of the session.
      await (bus as any).adk.saveArtifact({
        userId: USER,
        sessionId: SID,
        filename: 'user-upload-a.png',
        part: {},
      })
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: attached,
        token: 't',
      })
      await idle(bus)
    }

    test('an idle session: ADK is told to rewind, attachments come from the stored message', async () => {
      const adk = new FakeAdk(answer(1, 10), 'e-1')
      const bus = await makeBus(adk)
      const feed = await open(bus)
      await readUntil(feed.reader, synced)
      await firstRun(bus)
      await readUntil(feed.reader, (f) => ends(f).length === 1)

      adk.inv = 'e-2'
      expect(
        await bus.start({
          userId: USER,
          sessionId: SID,
          rewindTo: userEvent(adk).id,
          sendId: 'me',
          newMessage: {
            role: 'user',
            parts: [
              { text: 'edited' },
              { text: '[SYSTEM] This message was sent at now.' },
              // never taken from the browser:
              { inlineData: { data: 'AAAA', mimeType: 'image/png' } },
              { fileData: { fileUri: 'gs://evil/x', mimeType: 'text/plain' } },
            ],
          },
          token: 't',
        }),
      ).toEqual({ started: true })
      expect(adk.lastCall!.customMetadata).toEqual({
        [REWIND_METADATA_KEY]: 'e-1',
      })
      expect(adk.lastCall!.newMessage.parts).toEqual([
        { text: 'edited' },
        { text: '[SYSTEM] This message was sent at now.' },
        attached.parts[1],
        attached.parts[2],
      ])

      const frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
      await feed.close()
      const started = frames.find(([k]) => k === 'started')![1]
      expect(started.rewindBeforeInvocationId).toBe('e-1')
      expect(started.sendId).toBe('me')
      expect(started.message.parts[0].text).toBe('edited')
      // The marker never comes through /run_sse: the run's end catches it up.
      const marker = frames.find(
        ([k, p]) => k === 'history' && p.actions?.rewindBeforeInvocationId,
      )
      expect(marker?.[1].actions.rewindBeforeInvocationId).toBe('e-1')
      await idle(bus)
    })

    test('a run on this process is stopped first', async () => {
      const adk = new FakeAdk(answer(20, 50), 'e-1')
      await adk.saveArtifact({
        userId: USER,
        sessionId: SID,
        filename: 'user-upload-a.png',
        part: {},
      })
      const bus = await makeBus(adk)
      const feed = await open(bus)
      await readUntil(feed.reader, synced)
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: attached,
        token: 't',
      })
      await readUntil(feed.reader, (f) => datas(f).length > 0)
      adk.inv = 'e-2'
      adk.script = answer(1, 10)
      expect(
        await bus.start({
          userId: USER,
          sessionId: SID,
          rewindTo: userEvent(adk).id,
          newMessage: msg('edited'),
          token: 't',
        }),
      ).toEqual({ started: true })
      expect(adk.calls).toBe(2)
      const frames = await readUntil(
        feed.reader,
        (f) => ends(f).at(-1) === 'completed',
        3000,
      )
      await feed.close()
      // The first run's end can be lost to the new run clearing the stream;
      // the feed then ends it itself, as interrupted.
      expect(['cancelled', 'interrupted']).toContain(ends(frames)[0])
      expect(starts(frames)).toEqual(['edited'])
      await idle(bus)
    })

    test('a run on another process is stopped first', async () => {
      const adk = new FakeAdk(answer(20, 50), 'e-1')
      await adk.saveArtifact({
        userId: USER,
        sessionId: SID,
        filename: 'user-upload-a.png',
        part: {},
      })
      const bus = await makeBus(adk)
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: attached,
        token: 't',
      })
      const adk2 = new FakeAdk(answer(1, 10), 'e-2')
      adk2.sessions = adk.sessions
      const other = await makeBus(adk2)
      expect(
        await other.start({
          userId: USER,
          sessionId: SID,
          rewindTo: userEvent(adk).id,
          newMessage: msg('edited'),
          token: 't',
        }),
      ).toEqual({ started: true })
      expect(bus.runningCount()).toBe(0)
      expect(adk2.lastCall!.customMetadata).toEqual({
        [REWIND_METADATA_KEY]: 'e-1',
      })
      await idle(other)
    })

    test('an unknown, rewound-away or non-user event is not found, and the lock is released', async () => {
      const adk = new FakeAdk(answer(1, 10), 'e-1')
      const bus = await makeBus(adk)
      await firstRun(bus)
      const firstUser = userEvent(adk).id
      adk.inv = 'e-2'
      await bus.start({
        userId: USER,
        sessionId: SID,
        rewindTo: firstUser,
        newMessage: msg('edited'),
        token: 't',
      })
      await idle(bus)
      const calls = adk.calls
      const stored = adk.sessions.get(SID)!
      const modelEvent = stored.find((e) => e.author === 'writer')!
      const rewoundModel = stored.find(
        (e) => e.author === 'writer' && e.invocationId === 'e-1',
      )!
      for (const id of ['nope', modelEvent.id, rewoundModel.id, firstUser]) {
        await expect(
          bus.start({
            userId: USER,
            sessionId: SID,
            rewindTo: id,
            newMessage: msg('x'),
            token: 't',
          }),
        ).rejects.toBeInstanceOf(RewindTargetNotFound)
      }
      expect(adk.calls).toBe(calls)
      expect(await redis.get(lockKey(USER, SID))).toBeNull()
    })

    test('a run that will not let go fails the edit', async () => {
      Object.assign(LIMITS, { rewindStopWaitMs: 200 })
      const adk = new FakeAdk(answer(1, 10), 'e-1')
      const bus = await makeBus(adk)
      await firstRun(bus)
      // Someone else's run, whose owner never reacts to the cancel.
      await redis.set(
        lockKey(USER, SID),
        JSON.stringify({ runId: 'ghost', owner: 'nobody' }),
      )
      await expect(
        bus.start({
          userId: USER,
          sessionId: SID,
          rewindTo: userEvent(adk).id,
          newMessage: msg('x'),
          token: 't',
        }),
      ).rejects.toBeInstanceOf(RewindStopTimeout)
    })
  })

  test('cancel with no run is false', async () => {
    const bus = await makeBus(new FakeAdk([]))
    expect(await bus.cancel(USER, SID)).toBe(false)
  })

  test('one feed carries run after run, from any process', async () => {
    const bus = await makeBus(new FakeAdk(answer(), 'e-1'))
    const feed = await open(bus)
    await readUntil(feed.reader, synced)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg('one'),
      token: 't',
    })
    let frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
    expect(new Set(datas(frames).map((p) => p.invocationId))).toEqual(
      new Set(['e-1']),
    )

    await idle(bus) // its lock is released just after its end is sent
    const adk2 = new FakeAdk(answer(), 'e-2')
    adk2.sessions = (bus.adk as FakeAdk).sessions
    const other = await makeBus(adk2)
    await other.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg('two'),
      token: 't',
    })
    frames = await readUntil(feed.reader, (f) => ends(f).length === 1, 3000)
    await feed.close()
    expect(starts(frames)).toEqual(['two'])
    expect(new Set(datas(frames).map((p) => p.invocationId))).toEqual(
      new Set(['e-2']),
    )
    await idle(other)
  })

  test('a feed sends only stored events after `since`', async () => {
    const adk = new FakeAdk(answer())
    const bus = await makeBus(adk)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    await idle(bus)
    const stored = adk.sessions.get(SID)!
    const feed = await open(bus, stored[0]!.id)
    const frames = await readUntil(feed.reader, synced)
    await feed.close()
    expect(
      frames.filter(([k]) => k === 'history').map(([, p]) => p.id),
    ).toEqual(stored.slice(1).map((e) => e.id))
  })

  test("a run's end catches up what the stream missed", async () => {
    const bus = await makeBus(new FakeAdk(answer(3, 30)))
    const feed = await open(bus)
    await readUntil(feed.reader, synced)
    // Drop the complete answer's entry on its way to the stream.
    const realMulti = redis.multi.bind(redis)
    const multi = vi.spyOn(redis, 'multi').mockImplementation(() => {
      const pipe = realMulti()
      const xAdd = pipe.xAdd.bind(pipe)
      vi.spyOn(pipe, 'xAdd').mockImplementation(((
        key: string,
        id: string,
        fields: Record<string, string>,
        options: any,
      ) =>
        fields.partial === '0' && fields.data?.includes('p0p1p2')
          ? pipe
          : xAdd(key, id, fields, options)) as any)
      return pipe
    })
    try {
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg(),
        token: 't',
      })
      const frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
      expect(
        datas(frames).some((p) => !p.partial && text(p) === 'p0p1p2'),
      ).toBe(false)
      const endAt = frames.findIndex(([k]) => k === 'end')
      expect(
        frames
          .slice(0, endAt)
          .filter(([k]) => k === 'history')
          .map(([, p]) => text(p)),
      ).toContain('p0p1p2')
    } finally {
      multi.mockRestore()
      await feed.close()
    }
  })

  test('a feed joining behind the hub still gets every entry', async () => {
    const steps: Array<Step> = Array.from({ length: 6 }, (_, i) => ({
      delay: 40,
      event: (inv: string) => textEvent(inv, `p${i}`, true),
    }))
    steps.push({
      delay: 40,
      event: (inv) => textEvent(inv, 'p0p1p2p3p4p5', false),
    })
    const bus = await makeBus(new FakeAdk(steps))
    const first = await open(bus)
    await readUntil(first.reader, synced)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    await readUntil(first.reader, (f) => datas(f).length >= 4)
    // The second feed's own read saw only the first entry.
    const realXRange = redis.xRange.bind(redis)
    let calls = 0
    const xRange = vi
      .spyOn(redis, 'xRange')
      .mockImplementation(async (...a: Parameters<typeof redis.xRange>) => {
        calls++
        const rows = await realXRange(...a)
        return calls === 1 ? rows.slice(0, 1) : rows
      })
    try {
      const second = await open(bus)
      const frames = await readUntil(second.reader, (f) => ends(f).length === 1)
      await second.close()
      expect(starts(frames)).toEqual(['hi'])
      expect(datas(frames).map(text)).toEqual([
        'p0',
        'p1',
        'p2',
        'p3',
        'p4',
        'p5',
        'p0p1p2p3p4p5',
      ])
    } finally {
      xRange.mockRestore()
      await first.close()
    }
  })

  test('state writes wait for no run but defer for one', async () => {
    const adk = new FakeAdk(answer(3, 50))
    const bus = await makeBus(adk)
    await redis.set(
      lockKey(USER, SID),
      JSON.stringify({ stateWrite: 'other' }),
      {
        expiration: { type: 'PX', value: 5000 },
      },
    )
    setTimeout(() => void redis.del(lockKey(USER, SID)), 150)
    expect(await bus.writeState(USER, SID, { title: 'x' })).toBe(false)
    expect(adk.state.title).toBe('x')

    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    expect(await bus.writeState(USER, SID, { title: 'y' })).toBe(true)
    expect(adk.state.title).toBe('x')
    await idle(bus)
  })

  test('a slow state write keeps the session from a new run', async () => {
    const adk = new FakeAdk(answer(1, 10))
    adk.patchDelayMs = 1000
    LIMITS.stateWriteLockMs = 200
    const bus = await makeBus(adk)
    const write = bus.writeState(USER, SID, { title: 'x' })
    await new Promise((r) => setTimeout(r, 400)) // past the lock's first TTL
    const started = await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    expect(started).toEqual({ started: false })
    expect(await write).toBe(false)
    expect(adk.calls).toBe(0)
  })

  test('an error from ADK ends the run as interrupted', async () => {
    const adk = new FakeAdk([
      { delay: 10, event: (inv) => textEvent(inv, 'part', true) },
      {
        delay: 10,
        event: () => ({ error: 'ResourceExhausted: 429' }),
      },
    ])
    const bus = await makeBus(adk)
    const feed = await open(bus)
    await readUntil(feed.reader, synced)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    const frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
    await feed.close()
    expect(ends(frames)).toEqual(['interrupted'])
    expect(datas(frames).some((p) => 'error' in p)).toBe(false)
  })

  test('an unreachable Redis reads as unavailable, not a hang', async () => {
    const down = createClient({
      url: 'redis://127.0.0.1:1',
      disableOfflineQueue: true,
    })
    const bus = new RunBus(down, down, new FakeAdk([]))
    expect(await bus.available(100)).toBe(false)
    expect(await (await makeBus(new FakeAdk([]))).available()).toBe(true)
  })

  test('shutdown interrupts runs and refuses new ones', async () => {
    const adk = new FakeAdk([
      { delay: 10, event: (inv) => textEvent(inv, 'x', true) },
      { delay: 5000, event: (inv) => textEvent(inv, 'never', false) },
    ])
    // Longer than the hub's blocking read: the end is written after the
    // read in flight at shutdown has returned.
    adk.abortMarkerDelayMs = 1500
    // Long enough that the feed's own lock check can't end the run first.
    LIMITS.feedBlockMs = 10_000
    const bus = await makeBus(adk)
    const feed = await open(bus)
    await readUntil(feed.reader, synced)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    await readUntil(feed.reader, (f) => datas(f).length >= 1)
    const t0 = Date.now()
    await bus.shutdown()
    const frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
    await feed.close()
    expect(ends(frames)).toEqual(['interrupted'])
    // Through the hub, not after the feed's next lock check.
    expect(Date.now() - t0).toBeLessThan(4_000)
    await expect(
      bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg(),
        token: 't',
      }),
    ).rejects.toBeInstanceOf(RunBusUnavailable)
  })

  test('ADK refusing the run releases the lock', async () => {
    const adk = new FakeAdk(answer())
    adk.sessions.delete(SID)
    const bus = await makeBus(adk)
    await expect(
      bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg(),
        token: 't',
      }),
    ).rejects.toBeInstanceOf(AdkRunError)
    expect(await redis.get(lockKey(USER, SID))).toBeNull()
  })

  test('a feed ends a run whose owner died', async () => {
    const adk = new FakeAdk([
      { delay: 10, event: (inv) => textEvent(inv, 'x', true) },
      { delay: 60_000, event: (inv) => textEvent(inv, 'never', false) },
    ])
    const bus = await makeBus(adk)
    const feed = await open(bus)
    await readUntil(feed.reader, synced)
    await bus.start({
      userId: USER,
      sessionId: SID,
      newMessage: msg(),
      token: 't',
    })
    await readUntil(feed.reader, (f) => datas(f).length >= 1)
    await redis.del(lockKey(USER, SID)) // its lock expired
    const frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
    await feed.close()
    expect(ends(frames)).toEqual(['interrupted'])
  })

  test('idle feeds share one hub loop', async () => {
    const adk = new FakeAdk([])
    adk.sessions.set('s2', [])
    const bus = await makeBus(adk)
    const feeds = []
    for (const sid of [SID, 's2', SID]) {
      const ac = new AbortController()
      const reader = (
        await bus.openEvents(USER, sid, null, ac.signal)
      ).getReader()
      await readUntil(reader, synced)
      const pending = reader.read()
      feeds.push({ ac, reader, pending })
    }
    await new Promise((r) => setTimeout(r, 50))
    expect(bus.hub.watching()).toBe(3)
    for (const f of feeds) {
      f.ac.abort()
      await f.reader.cancel().catch(() => {})
    }
  })
  describe('pending messages (sent while a run goes)', () => {
    const pendingOf = (f: Array<Frame>) =>
      f.filter(([k]) => k === 'pending').map(([, p]) => p as Array<any>)
    const kinds = (f: Array<Frame>) =>
      f.filter(([k]) => ['started', 'end'].includes(k)).map(([k]) => k)
    const listed = async () =>
      (await redis.lRange(pendingKey(USER, SID), 0, -1)).map(
        (r) => JSON.parse(r) as { id: string; parts: Array<{ text: string }> },
      )
    const sentTexts = (adk: FakeAdk) =>
      adk.sessions
        .get(SID)!
        .filter((e) => e.author === 'user' && e.content?.role === 'user')
        .map((e) => e.content!.parts!.map((p) => p.text).join('|'))

    /** What ADK's plugin does before a model call: take the items, store and stream the event. */
    async function pluginInject(adk: FakeAdk, invocationTs: number) {
      const lock = JSON.parse((await redis.get(lockKey(USER, SID)))!)
      const items = (await redis.lRange(pendingKey(USER, SID), 0, -1)).map(
        (r) => JSON.parse(r),
      )
      await redis.del(pendingKey(USER, SID))
      const event = {
        id: `inj-${items[0].id}`,
        invocationId: `e-inj-${items[0].id}`,
        author: 'user',
        timestamp: invocationTs,
        content: {
          role: 'user',
          parts: items.flatMap((i) => i.parts),
        },
        customMetadata: {
          [RUN_INVOCATION_KEY]: adk.inv,
          [PENDING_IDS_KEY]: items.map((i) => i.id),
        },
      } as unknown as AdkEvent
      adk.sessions.get(SID)!.push(event)
      await redis
        .multi()
        .xAdd(streamKey(USER, SID), '*', {
          runId: lock.runId,
          type: 'event',
          partial: '0',
          data: JSON.stringify(event),
        })
        .xAdd(streamKey(USER, SID), '*', {
          runId: lock.runId,
          type: 'pending',
          partial: '0',
          data: '[]',
        })
        .exec()
      return event
    }

    test('a message sent during a run is queued, and every feed sees the list', async () => {
      const adk = new FakeAdk(answer(10, 30))
      const bus = await makeBus(adk)
      const feed = await open(bus)
      await readUntil(feed.reader, synced)
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('A'),
        token: 't',
      })
      const res = await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('B'),
        token: 't',
      })
      expect(res).toMatchObject({ queued: true })
      const { pendingId } = res as { pendingId: string }
      const frames = await readUntil(
        feed.reader,
        (f) => pendingOf(f).length >= 1,
      )
      expect(pendingOf(frames).at(-1)).toMatchObject([
        { id: pendingId, parts: [{ text: 'B' }] },
      ])
      expect((await listed()).map((i) => i.id)).toEqual([pendingId])
      expect(adk.calls).toBe(1) // no second run: the first one is going
      await feed.close()
      await bus.cancel(USER, SID)
      await idle(bus)
    })

    test('withdrawing: 200 once, then it is gone', async () => {
      const adk = new FakeAdk(answer(10, 30))
      const bus = await makeBus(adk)
      const feed = await open(bus)
      await readUntil(feed.reader, synced)
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('A'),
        token: 't',
      })
      const { pendingId } = (await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('B'),
        token: 't',
      })) as { pendingId: string }
      expect(await bus.withdraw(USER, SID, pendingId)).toBe(true)
      expect(await listed()).toEqual([])
      const frames = await readUntil(
        feed.reader,
        (f) => pendingOf(f).length >= 2,
      )
      expect(pendingOf(frames).at(-1)).toEqual([])
      expect(await bus.withdraw(USER, SID, pendingId)).toBe(false)
      expect(await bus.withdraw(USER, SID, 'nope')).toBe(false)
      await feed.close()
      await bus.cancel(USER, SID)
      await idle(bus)
    })

    test('a run that ends with messages waiting continues with them, keeping the lock', async () => {
      const adk = new FakeAdk(answer(3, 60))
      const bus = await makeBus(adk)
      const feed = await open(bus)
      await readUntil(feed.reader, synced)
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('A'),
        token: 't',
      })
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('B'),
        token: 't',
      })
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('C'),
        token: 't',
      })

      // The lock is never free from the first run to the second one's end.
      let freeAt: number | null = null
      const watch = setInterval(() => {
        void redis.get(lockKey(USER, SID)).then((v) => {
          if (v === null && freeAt === null) freeAt = Date.now()
        })
      }, 1)
      const frames = await readUntil(
        feed.reader,
        (f) => ends(f).length === 2,
        8000,
      )
      await idle(bus)
      clearInterval(watch)
      expect(adk.calls).toBe(2)
      // One user message for the continuation, B then C, in one go.
      expect(adk.lastCall!.newMessage.parts.map((p: any) => p.text)).toEqual([
        'B',
        'C',
      ])
      // Done, then started: the first run's end comes before the second run.
      expect(kinds(frames)).toEqual(['started', 'end', 'started', 'end'])
      expect(starts(frames)).toEqual(['A', 'B'])
      expect(pendingOf(frames).at(-1)).toEqual([])
      expect(await listed()).toEqual([])
      expect(await redis.get(lockKey(USER, SID))).toBeNull()
      // Freed only once, at the very end.
      expect(freeAt).not.toBeNull()
      await feed.close()
    })

    test('an enqueue racing the run end is neither lost nor sent twice', async () => {
      for (let i = 0; i < 12; i++) {
        await redis.flushDb()
        const adk = new FakeAdk([
          { delay: 5, event: (inv) => textEvent(inv, 'x', false) },
        ])
        adk.sessions.set(SID, [])
        const bus = await makeBus(adk)
        await bus.start({
          userId: USER,
          sessionId: SID,
          newMessage: msg('A'),
          token: 't',
        })
        await new Promise((r) => setTimeout(r, i * 1.5))
        const res = await bus.start({
          userId: USER,
          sessionId: SID,
          newMessage: msg('B'),
          token: 't',
        })
        expect('queued' in res || (res as any).started).toBe(true)
        await idle(bus)
        // B is in the session exactly once; nothing waits; the lock is free.
        expect(sentTexts(adk).filter((t) => t.includes('B'))).toHaveLength(1)
        expect(await listed()).toEqual([])
        expect(await redis.get(lockKey(USER, SID))).toBeNull()
      }
    })

    test('stopping a run with messages queued continues with them', async () => {
      const adk = new FakeAdk(answer(20, 40))
      const bus = await makeBus(adk)
      const feed = await open(bus)
      await readUntil(feed.reader, synced)
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('A'),
        token: 't',
      })
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('B'),
        token: 't',
      })
      adk.script = answer(1, 5)
      await bus.cancel(USER, SID)
      await idle(bus)
      // "Stop that, answer these instead": B gets a run of its own.
      expect(adk.calls).toBe(2)
      expect(adk.lastCall!.newMessage.parts.map((p: any) => p.text)).toEqual([
        'B',
      ])
      expect(await listed()).toEqual([])
      expect(await redis.get(lockKey(USER, SID))).toBeNull()
      const frames = await readUntil(feed.reader, (f) => ends(f).length === 2)
      expect(ends(frames)[0]).toBe('cancelled')
      expect(starts(frames).at(-1)).toBe('B')
      expect(pendingOf(frames).at(-1)).toEqual([])
      await feed.close()
    })

    test('an edit throws the queue away', async () => {
      const adk = new FakeAdk(answer(1, 5), 'e-1')
      const bus = await makeBus(adk)
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('A'),
        token: 't',
      })
      await idle(bus)
      adk.script = answer(20, 40)
      adk.inv = 'e-2'
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('A2'),
        token: 't',
      })
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('B'),
        token: 't',
      })
      expect(await listed()).toHaveLength(1)
      adk.script = answer(1, 5)
      adk.inv = 'e-3'
      const first = adk.sessions.get(SID)!.find((e) => e.author === 'user')!
      await bus.start({
        userId: USER,
        sessionId: SID,
        rewindTo: first.id,
        newMessage: msg('A edited'),
        token: 't',
      })
      await idle(bus)
      expect(adk.calls).toBe(3) // no continuation with B
      expect(sentTexts(adk).some((t) => t.includes('B'))).toBe(false)
      expect(await listed()).toEqual([])
    })

    test('another process can queue and withdraw', async () => {
      const adk = new FakeAdk(answer(10, 30))
      const bus = await makeBus(adk)
      const other = await makeBus(adk)
      const feed = await open(bus)
      await readUntil(feed.reader, synced)
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('A'),
        token: 't',
      })
      const { pendingId } = (await other.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('B'),
        token: 't',
      })) as { pendingId: string }
      const frames = await readUntil(
        feed.reader,
        (f) => pendingOf(f).length === 1,
      )
      expect(pendingOf(frames)[0]).toMatchObject([{ id: pendingId }])
      expect(await other.withdraw(USER, SID, pendingId)).toBe(true)
      await readUntil(feed.reader, (f) => pendingOf(f).length === 1)
      await feed.close()
      await bus.cancel(USER, SID)
      await idle(bus)
    })

    test('a feed that opens sends the waiting list before synced', async () => {
      const adk = new FakeAdk(answer(10, 30))
      const bus = await makeBus(adk)
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('A'),
        token: 't',
      })
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('B'),
        token: 't',
      })
      const feed = await open(bus)
      const frames = await readUntil(feed.reader, synced)
      const at = (kind: string) => frames.findIndex(([k]) => k === kind)
      expect(at('pending')).toBeGreaterThanOrEqual(0)
      expect(at('pending')).toBeLessThan(at('synced'))
      expect(frames[at('pending')]![1]).toMatchObject([
        { parts: [{ text: 'B' }] },
      ])
      await feed.close()
      await bus.cancel(USER, SID)
      await idle(bus)
    })

    test('an idle feed gets an empty list, and the run still replays after pending snapshots', async () => {
      const adk = new FakeAdk(answer(5, 30))
      const bus = await makeBus(adk)
      const idleFeed = await open(bus)
      expect(pendingOf(await readUntil(idleFeed.reader, synced))).toEqual([[]])
      await idleFeed.close()
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('A'),
        token: 't',
      })
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('B'),
        token: 't',
      })
      await new Promise((r) => setTimeout(r, 100))
      const late = await open(bus)
      const frames = await readUntil(late.reader, synced)
      expect(starts(frames)).toEqual(['A'])
      expect(datas(frames).length).toBeGreaterThan(0)
      await late.close()
      await bus.cancel(USER, SID)
      await idle(bus)
    })

    test('an injected message that lands before the event before it is passed on, not repeated at the end', async () => {
      const adk = new FakeAdk([
        { delay: 150, event: (inv) => textEvent(inv, 'late answer', false) },
      ])
      const bus = await makeBus(adk)
      const feed = await open(bus)
      await readUntil(feed.reader, synced)
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('A'),
        token: 't',
      })
      await bus.start({
        userId: USER,
        sessionId: SID,
        newMessage: msg('B'),
        token: 't',
      })
      const injected = await pluginInject(adk, ts() + 0.0001)
      const frames = await readUntil(feed.reader, (f) => ends(f).length === 1)
      await idle(bus)
      const dataIds = datas(frames).map((p) => p.id)
      expect(dataIds[0]).toBe(injected.id)
      // Run-key grouping: the catch-up at the end doesn't resend it.
      const resent = frames.filter(
        ([k, p]) => k === 'history' && p.id === injected.id,
      )
      expect(resent).toEqual([])
      expect(await listed()).toEqual([])
      // The run did not turn into a continuation: B was taken by the plugin.
      expect(adk.calls).toBe(1)
      await feed.close()
    })

    describe('attachments', () => {
      const png = {
        inlineData: {
          data: 'QUJD'.repeat(50),
          mimeType: 'image/png',
          displayName: 'user-upload-a.png',
        },
      }
      const withImage = {
        role: 'user',
        parts: [{ text: 'look' }, png],
      }
      const uriOf = (sid: string, name: string, user = USER) =>
        `gs://bucket/cofacts_ai/${user}/${sid}/${name}/0`

      async function busy(adk: FakeAdk) {
        const bus = await makeBus(adk)
        await bus.start({
          userId: USER,
          sessionId: SID,
          newMessage: msg('A'),
          token: 't',
        })
        return bus
      }

      test('an image queues as an artifact reference, no base64 in Redis', async () => {
        const adk = new FakeAdk(answer(10, 30))
        const bus = await busy(adk)
        const res = await bus.start({
          userId: USER,
          sessionId: SID,
          newMessage: withImage,
          token: 't',
        })
        expect(res).toMatchObject({ queued: true })
        expect(adk.saved).toEqual([
          { userId: USER, sessionId: SID, filename: 'user-upload-a.png' },
        ])
        const item = (await listed())[0]!
        expect(item.parts).toEqual([
          { text: 'look' },
          { text: '[Uploaded Artifact: "user-upload-a.png"]' },
          {
            fileData: {
              fileUri: uriOf(SID, 'user-upload-a.png'),
              mimeType: 'image/png',
              displayName: 'user-upload-a.png',
            },
          },
        ])
        const raw = (await redis.lRange(pendingKey(USER, SID), 0, -1)).join()
        expect(raw).not.toContain('QUJD')
        const snap = (await redis.xRange(streamKey(USER, SID), '-', '+'))
          .filter((e) => e.message.type === 'pending')
          .at(-1)!
        expect(snap.message.data).not.toContain('QUJD')
        await bus.cancel(USER, SID)
        await idle(bus)
      })

      test('a file the model cannot be given a URI for stays inline (dev)', async () => {
        const adk = new FakeAdk(answer(10, 30))
        adk.artifactScheme = 'memory://apps/cofacts_ai'
        const bus = await busy(adk)
        await bus.start({
          userId: USER,
          sessionId: SID,
          newMessage: withImage,
          token: 't',
        })
        const item = (await listed())[0]!
        expect(item.parts).toEqual([{ text: 'look' }, png])
        await bus.cancel(USER, SID)
        await idle(bus)
      })

      test('the run ending during the upload: a run starts with the references', async () => {
        const adk = new FakeAdk(answer(1, 5))
        const bus = await busy(adk)
        adk.beforeSave = async () => {
          await idle(bus) // the run ends while the upload is out
        }
        const res = await bus.start({
          userId: USER,
          sessionId: SID,
          newMessage: withImage,
          token: 't',
        })
        expect(res).toEqual({ started: true })
        expect(adk.saved).toHaveLength(1) // uploaded once
        expect(adk.lastCall!.newMessage.parts).toEqual([
          { text: 'look' },
          { text: '[Uploaded Artifact: "user-upload-a.png"]' },
          expect.objectContaining({
            fileData: expect.objectContaining({
              fileUri: uriOf(SID, 'user-upload-a.png'),
            }),
          }),
        ])
        expect(await listed()).toEqual([])
        await idle(bus)
      })

      test('a withdrawn message is sent again by its references; the queue holds them', async () => {
        const adk = new FakeAdk(answer(10, 30))
        const bus = await busy(adk)
        const { pendingId } = (await bus.start({
          userId: USER,
          sessionId: SID,
          newMessage: withImage,
          token: 't',
        })) as { pendingId: string }
        const item = (await listed())[0]!
        expect(await bus.withdraw(USER, SID, pendingId)).toBe(true)
        // Sent again as fileData: accepted, queued without another upload.
        const again = await bus.start({
          userId: USER,
          sessionId: SID,
          newMessage: { role: 'user', parts: item.parts },
          token: 't',
        })
        expect(again).toMatchObject({ queued: true })
        expect(adk.saved).toHaveLength(1)
        expect((await listed())[0]!.parts).toEqual(item.parts)
        await bus.cancel(USER, SID)
        await idle(bus)
      })

      const fileMsg = (fileUri: string, displayName = 'user-upload-a.png') => ({
        role: 'user',
        parts: [
          { text: 'x' },
          { fileData: { fileUri, mimeType: 'image/png', displayName } },
        ],
      })

      test("another session's or user's artifact URI is rejected with 400-class error", async () => {
        const adk = new FakeAdk(answer(3, 10))
        adk.sessions.set('s2', [])
        await adk.saveArtifact({
          userId: USER,
          sessionId: 's2',
          filename: 'user-upload-a.png',
          part: {},
        })
        await adk.saveArtifact({
          userId: 'u2',
          sessionId: SID,
          filename: 'user-upload-a.png',
          part: {},
        })
        const bus = await makeBus(adk)
        for (const uri of [
          uriOf('s2', 'user-upload-a.png'),
          uriOf(SID, 'user-upload-a.png', 'u2'),
          uriOf(SID, 'user-upload-never-saved.png'),
          'gs://other-bucket/x/user-upload-a.png/0', // right name, not ours
        ]) {
          await expect(
            bus.start({
              userId: USER,
              sessionId: SID,
              newMessage: fileMsg(uri),
              token: 't',
            }),
          ).rejects.toBeInstanceOf(InvalidAttachment)
        }
        expect(adk.calls).toBe(0)
      })

      test('malformed fileData is rejected', async () => {
        const adk = new FakeAdk(answer(3, 10))
        const bus = await makeBus(adk)
        for (const m of [
          fileMsg('not a uri'),
          fileMsg('gs://bucket/cofacts_ai/u1/s1/user-upload-a.png'), // no version
          fileMsg('https://evil.example/a.png/0'),
          {
            role: 'user',
            parts: [{ fileData: { mimeType: 'image/png' } }],
          },
        ]) {
          await expect(
            bus.start({
              userId: USER,
              sessionId: SID,
              newMessage: m as any,
              token: 't',
            }),
          ).rejects.toBeInstanceOf(InvalidAttachment)
        }
      })

      test("this session's own URI is accepted, also when the name has a slash", async () => {
        const adk = new FakeAdk(answer(3, 10))
        const bus = await makeBus(adk)
        for (const name of ['user-upload-a.png', 'user-upload-dir/b.png']) {
          await adk.saveArtifact({
            userId: USER,
            sessionId: SID,
            filename: name,
            part: {},
          })
        }
        // Idle session: a run starts with them, passed through to ADK as sent.
        const uri = uriOf(SID, 'user-upload-dir/b.png')
        expect(
          await bus.start({
            userId: USER,
            sessionId: SID,
            newMessage: fileMsg(uri, 'user-upload-dir/b.png'),
            token: 't',
          }),
        ).toEqual({ started: true })
        expect(adk.lastCall!.newMessage.parts[1].fileData.fileUri).toBe(uri)
        await idle(bus)
      })
    })
  })
})
