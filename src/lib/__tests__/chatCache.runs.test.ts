import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { getDraft, setDraft } from '../chatDraft'
import {
  BUSY_NOTICE,
  INITIAL_CHAT_STATE,
  UNAVAILABLE_MESSAGE,
  chatCacheKey,
  connectSessionEvents,
  dateNotePart,
  isRunEndEvent,
  isTurnInterrupted,
  rebuildChatState,
  retryInterruptedTurn,
  sendChatMessage,
  stopRun,
} from '../chatCache'
import type { ChatSessionState } from '../chatCache'
import type { AdkEvent } from '../adk'

// Background runs: one live feed per session (`/api/runs/:id/events`) brings
// the stored events, then every run as it happens. The client merges them:
// complete events by id, the run in progress from its replay.

let clock = 0
function ev(
  invocationId: string,
  role: 'user' | 'model',
  text: string,
  extra: Partial<AdkEvent> = {},
): AdkEvent {
  clock++
  return {
    id: `${invocationId}-${clock}`,
    timestamp: clock,
    invocationId,
    author: role === 'user' ? 'user' : 'writer',
    content: { role, parts: [{ text }] },
    ...extra,
  } as AdkEvent
}

const toolCall = (inv: string) =>
  ({
    invocationId: inv,
    author: 'writer',
    content: {
      role: 'model',
      parts: [{ functionCall: { id: 'c1', name: 'search', args: {} } }],
    },
  }) as unknown as AdkEvent

// Frames of the /events feed.
const hist = (e: AdkEvent) => `event: history\ndata: ${JSON.stringify(e)}\n\n`
const msg = (e: AdkEvent) => `data: ${JSON.stringify(e)}\n\n`
/** A run's start: its question, before ADK has named the run. */
const started = (text: string, startedAt: number, sendId?: string) =>
  `event: started\ndata: ${JSON.stringify({
    message: { role: 'user', parts: [{ text }] },
    startedAt,
    sendId,
  })}\n\n`
const end = (outcome = 'completed') => `event: end\ndata: ${outcome}\n\n`
const synced = (running: boolean) =>
  `event: synced\ndata: ${JSON.stringify({ running })}\n\n`

/** A feed response that stays open; frames are pushed in as the test goes. */
function openFeed() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c
    },
  })
  const encoder = new TextEncoder()
  return {
    response: new Response(body, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    }),
    push: (...frames: Array<string>) =>
      controller.enqueue(encoder.encode(frames.join(''))),
    close: () => controller.close(),
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })

const texts = (s: ChatSessionState | undefined) =>
  s?.messages.map((m) => m.parts?.map((p) => p.text ?? '').join('')) ?? []

describe('end of a run', () => {
  test('the writer answer, or a stopped run, ends it', () => {
    expect(isRunEndEvent(ev('a', 'model', 'answer'))).toBe(true)
    expect(isRunEndEvent(ev('a', 'model', 'x', { partial: true }))).toBe(false)
    expect(isRunEndEvent(toolCall('a'))).toBe(false)
    expect(isRunEndEvent(ev('a', 'user', 'q'))).toBe(false)
  })

  test('interrupted: no answer, unless the user stopped it', () => {
    const q = ev('a', 'user', 'q')
    expect(isTurnInterrupted([])).toBe(false)
    expect(isTurnInterrupted([q, ev('a', 'model', 'answer')])).toBe(false)
    expect(isTurnInterrupted([q])).toBe(true) // owner died
    expect(isTurnInterrupted([q, toolCall('a')])).toBe(true)
    // Stopped (by the user, or interrupted: history can't tell).
    const aborted = {
      invocationId: 'a',
      author: 'writer',
      errorCode: 'INVOCATION_ABORTED',
    } as unknown as AdkEvent
    expect(isTurnInterrupted([q, aborted])).toBe(false)
    // A state-only write after the answer doesn't change anything.
    const stateOnly = { invocationId: 'p-1', author: 'user' } as AdkEvent
    expect(isTurnInterrupted([q, ev('a', 'model', 'ok'), stateOnly])).toBe(
      false,
    )
  })
})

describe('rebuildChatState', () => {
  test('the live run replaces its invocation in the history', () => {
    const history = [
      ev('old', 'user', 'q1'),
      ev('old', 'model', 'a1'),
      ev('cur', 'user', 'q2'), // already stored, also replayed by the stream
    ]
    const live = {
      invocationId: 'cur',
      events: [
        ev('cur', 'user', 'q2'),
        ev('cur', 'model', '部分', { partial: true }),
      ],
    }
    const s = rebuildChatState(INITIAL_CHAT_STATE, history, live)
    expect(texts(s)).toEqual(['q1', 'a1', 'q2', '部分'])
    expect(s.messages.at(-1)?.isStreaming).toBe(true)
    expect(s.interrupted).toBe(false)
  })

  test('a stopped answer keeps the text it had streamed', () => {
    // KeepPartialOnAbortPlugin (adk) puts the streamed text on ADK's abort
    // event, so it shows as the answer, cut where the run stopped.
    const history = [
      ev('a', 'user', 'q'),
      ev('a', 'model', '講到一半', { errorCode: 'INVOCATION_ABORTED' }),
    ]
    const s = rebuildChatState(INITIAL_CHAT_STATE, history, null)
    expect(texts(s)).toEqual(['q', '講到一半'])
    expect(s.messages.at(-1)?.isStreaming).toBe(false)
    expect(s.interrupted).toBe(false)
  })

  test('message ids are positions, so a rebuild keeps them', () => {
    const history = [ev('a', 'user', 'q'), ev('a', 'model', 'x')]
    const s1 = rebuildChatState(INITIAL_CHAT_STATE, history, null)
    const s2 = rebuildChatState(s1, history, null)
    expect(s2.messages.map((m) => m.id)).toEqual(s1.messages.map((m) => m.id))
  })
})

describe('the session feed', () => {
  let qc: QueryClient
  const fetchMock = vi.fn()
  const closers: Array<() => void> = []
  const state = () => qc.getQueryData<ChatSessionState>(chatCacheKey('s'))
  const connect = () => closers.push(connectSessionEvents(qc, 's'))
  /** Routes fetches by URL; a feed URL takes the next queued feed. */
  function route(
    feedQueue: Array<Response>,
    handlers: Record<string, () => Promise<Response> | Response> = {},
  ) {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith('/api/runs/s/events')) {
        const next = feedQueue.shift()
        if (next) return next
        return new Promise(() => {}) // no more feeds: hang until aborted
      }
      const handler = handlers[url]
      if (handler) return handler()
      throw new Error(`unexpected fetch ${url}`)
    })
  }

  beforeEach(() => {
    setDraft('s', '')
    qc = new QueryClient()
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
  })
  afterEach(() => {
    closers.splice(0).forEach((close) => close())
    vi.unstubAllGlobals()
  })

  test('joining mid-run: replay replaces the stored copy, end finishes it', async () => {
    const q = ev('cur', 'user', 'q')
    const answer = ev('cur', 'model', '一二')
    const feed = openFeed()
    route([feed.response])
    connect()
    feed.push(
      hist(q), // ADK stored the question when the run began
      started('q', q.timestamp!),
      msg(ev('cur', 'model', '一', { partial: true })),
      msg(ev('cur', 'model', '二', { partial: true })),
      synced(true),
    )
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    expect(texts(state())).toEqual(['q', '一二'])
    expect(state()?.messages.at(-1)?.isStreaming).toBe(true)

    feed.push(msg(answer), end())
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(false))
    expect(texts(state())).toEqual(['q', '一二'])
    expect(state()?.live).toBeNull()
    expect(state()?.historyEvents.map((e) => e.id)).toEqual([q.id, answer.id])
  })

  test('an idle feed shows a run started in another window', async () => {
    const feed = openFeed()
    route([feed.response])
    connect()
    feed.push(
      hist(ev('a', 'user', 'q1')),
      hist(ev('a', 'model', 'a1')),
      synced(false),
    )
    await vi.waitFor(() => expect(texts(state())).toEqual(['q1', 'a1']))
    expect(state()?.isStreaming).toBe(false)

    // Another window sends: its run's `started` comes first on this feed,
    // before ADK has answered anything.
    const q2 = ev('b', 'user', 'q2')
    feed.push(started('q2', q2.timestamp!, 'their-send'))
    await vi.waitFor(() => expect(texts(state())).toEqual(['q1', 'a1', 'q2']))
    expect(state()?.isStreaming).toBe(true)
    // ADK's stored question comes with the run's catch-up, before its end.
    feed.push(msg(ev('b', 'model', 'a2')), hist(q2), end())
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(false))
    expect(texts(state())).toEqual(['q1', 'a1', 'q2', 'a2'])
  })

  test('reconnects with since and replays the run without duplicates', async () => {
    const q = ev('cur', 'user', 'q')
    const first = openFeed()
    const second = openFeed()
    route([first.response, second.response])
    connect()
    first.push(
      hist(q),
      started('q', q.timestamp!),
      msg(ev('cur', 'model', '一', { partial: true })),
      synced(true),
    )
    await vi.waitFor(() => expect(texts(state())).toEqual(['q', '一']))
    first.close() // e.g. Cloud Run's request timeout

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      `/api/runs/s/events?since=${encodeURIComponent(q.id)}`,
    )
    second.push(
      started('q', q.timestamp!),
      synced(true),
      msg(ev('cur', 'model', '一', { partial: true })),
      msg(ev('cur', 'model', '二', { partial: true })),
    )
    await vi.waitFor(() => expect(texts(state())).toEqual(['q', '一二']))
    second.push(msg(ev('cur', 'model', '一二')), end())
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(false))
    expect(texts(state())).toEqual(['q', '一二'])
  })

  test('a run that ended while disconnected is not left streaming', async () => {
    const q = ev('cur', 'user', 'q')
    const answer = ev('cur', 'model', 'done')
    const first = openFeed()
    const second = openFeed()
    route([first.response, second.response])
    connect()
    first.push(
      hist(q),
      msg(q),
      msg(ev('cur', 'model', 'do', { partial: true })),
      synced(true),
    )
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    first.close()
    second.push(hist(answer), synced(false))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(false))
    expect(texts(state())).toEqual(['q', 'done'])
  })

  // A run that ended, and whose replay expired, before this window saw its
  // first answer frame: only the stored events and `synced` are left.
  test.each([
    ['started seen', 'the connection drops', true, true],
    ['started seen', 'the page is left and reopened', true, false],
    ['started missed', 'the connection drops', false, true],
    ['started missed', 'the page is left and reopened', false, false],
  ])(
    "own send's run ended unseen (%s, %s): shows the answer",
    async (_seen, _how, startedSeen, drops) => {
      const first = openFeed()
      const second = openFeed()
      route([first.response, second.response], {
        '/api/runs/s/start': () => json({ invocationId: 'cur' }, 202),
      })
      connect()
      first.push(synced(false))
      expect(await sendChatMessage(qc, 's', 'q')).toBe(true)
      const { sendId } = JSON.parse(fetchMock.mock.calls[1]![1].body as string)
      const asked = ev('cur', 'user', 'q')
      if (startedSeen) {
        first.push(started('q', asked.timestamp!, sendId))
        await vi.waitFor(() =>
          expect(state()?.live?.startedAt).toBe(asked.timestamp),
        )
      }
      if (drops) {
        first.close()
      } else {
        closers.splice(0).forEach((close) => close())
        connect()
      }
      second.push(hist(asked), hist(ev('cur', 'model', 'done')), synced(false))
      await vi.waitFor(() => expect(state()?.isStreaming).toBe(false))
      expect(texts(state())).toEqual(['q', 'done'])
      expect(state()?.live).toBeNull()
    },
  )

  test('"not running" from a connection older than the send leaves it alone', async () => {
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/start': () => json({ invocationId: 'cur' }, 202),
    })
    connect()
    expect(await sendChatMessage(qc, 's', 'q')).toBe(true)
    feed.push(synced(false))
    await new Promise((r) => setTimeout(r, 20))
    expect(state()?.isStreaming).toBe(true)
    expect(texts(state())).toEqual(['q'])
  })

  test('events caught up after the end land in time order', async () => {
    const q = ev('cur', 'user', 'q')
    const call = toolCall('cur')
    Object.assign(call, { id: 'call', timestamp: clock + 0.5 })
    const answer = ev('cur', 'model', 'answer')
    const feed = openFeed()
    route([feed.response])
    connect()
    // The tool call's batch never reached Redis; the end catches it up.
    feed.push(synced(false), msg(q), msg(answer), hist(call), end())
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(false))
    expect(state()?.historyEvents.map((e) => e.id)).toEqual([
      q.id,
      'call',
      answer.id,
    ])
  })

  test('send: 202, and the feed replaces the optimistic message', async () => {
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/start': () => json({ invocationId: 'cur' }, 202),
    })
    connect()
    feed.push(synced(false))
    expect(await sendChatMessage(qc, 's', 'hello')).toBe(true)
    expect(texts(state())).toEqual(['hello'])
    const { sendId } = JSON.parse(fetchMock.mock.calls[1]![1].body as string)
    const asked = ev('cur', 'user', 'hello')
    feed.push(
      started('hello', asked.timestamp!, sendId),
      msg(ev('cur', 'model', 'answer')),
    )
    await vi.waitFor(() => expect(texts(state())).toEqual(['hello', 'answer']))
    feed.push(hist(asked), end()) // ADK's stored question, in the catch-up
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(false))
    expect(texts(state())).toEqual(['hello', 'answer'])
    expect(state()?.historyEvents.map((e) => e.id)[0]).toBe(asked.id)
  })

  test("another window's run starting during this send wins; 409 keeps it", async () => {
    let releaseStart!: () => void
    const startGate = new Promise<void>((r) => (releaseStart = r))
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/start': async () => {
        await startGate
        return json({ invocationId: null }, 409)
      },
    })
    connect()
    feed.push(synced(false))
    const sent = sendChatMessage(qc, 's', 'mine')
    await vi.waitFor(() => expect(texts(state())).toEqual(['mine']))
    // The other window's run took the session first.
    feed.push(started('theirs', clock, 'their-send'))
    await vi.waitFor(() => expect(texts(state())).toEqual(['theirs']))
    releaseStart()
    expect(await sent).toBe(false)
    expect(texts(state())).toEqual(['theirs'])
    expect(state()?.isStreaming).toBe(true)
    expect(state()?.notice).toBe(BUSY_NOTICE)
  })

  test("ADK's stored copy of a started run's question is not shown twice", async () => {
    const feed = openFeed()
    route([feed.response])
    connect()
    const q = ev('cur', 'user', 'q')
    // Joined after ADK stored the question, before its first frame.
    feed.push(hist(q), started('q', q.timestamp!), synced(true))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    expect(texts(state())).toEqual(['q'])
  })

  test('send: 409 hands the draft back; the feed shows the other run', async () => {
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/start': () => json({ invocationId: 'other' }, 409),
    })
    connect()
    feed.push(started('theirs', clock), synced(true))
    await vi.waitFor(() => expect(texts(state())).toEqual(['theirs']))
    expect(await sendChatMessage(qc, 's', 'mine')).toBe(false)
    expect(texts(state())).toEqual(['theirs'])
    expect(state()?.notice).toBe(BUSY_NOTICE)
  })

  test('the feed saying "not running" leaves a send in flight alone', async () => {
    let releaseStart!: () => void
    const startGate = new Promise<void>((r) => (releaseStart = r))
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/start': async () => {
        await startGate
        return json({ invocationId: 'cur' }, 202)
      },
    })
    const sent = sendChatMessage(qc, 's', 'hello')
    connect() // the session page mounts after the landing page's send
    feed.push(synced(false))
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    await new Promise((r) => setTimeout(r, 10))
    expect(texts(state())).toEqual(['hello'])
    expect(state()?.isStreaming).toBe(true)
    releaseStart()
    expect(await sent).toBe(true)
  })

  test.each([409, 503])(
    'a send after a stop that fails (%i) leaves the page idle',
    async (status) => {
      let releaseStart!: () => void
      const startGate = new Promise<void>((r) => (releaseStart = r))
      const feed = openFeed()
      route([feed.response], {
        '/api/runs/s/cancel': () => json({ questionStored: true }, 202),
        '/api/runs/s/start': async () => {
          await startGate
          return json({ message: 'no' }, status)
        },
      })
      connect()
      feed.push(
        synced(false),
        started('q', clock),
        msg(ev('cur', 'model', 'half', { partial: true })),
      )
      await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
      await stopRun(qc, 's')
      const sent = sendChatMessage(qc, 's', 'q2')
      feed.push(end('cancelled')) // the stopped run's, while the send is out
      await new Promise((r) => setTimeout(r, 20))
      releaseStart()
      expect(await sent).toBe(false)
      // Nothing runs: no stopped run brought back as streaming.
      expect(state()?.isStreaming).toBe(false)
      expect(state()?.live).toBeNull()
    },
  )

  test("a reconnect replaying the stopped run's started doesn't undo the stop", async () => {
    const first = openFeed()
    const second = openFeed()
    route([first.response, second.response], {
      '/api/runs/s/cancel': () => json({ questionStored: false }, 202),
    })
    connect()
    const at = clock
    first.push(synced(false), started('q', at))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    await stopRun(qc, 's')
    expect(getDraft('s')).toBe('q')
    first.close() // the feed drops while the stopped run still settles
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    second.push(started('q', at), synced(true))
    await new Promise((r) => setTimeout(r, 20))
    expect(state()?.isStreaming).toBe(false)
    expect(state()?.messages).toEqual([])
    // A new run's started still counts.
    second.push(end('cancelled'), started('q2', at + 1))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
  })

  test("the stopped run's end after the next send's 202 doesn't flicker", async () => {
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/cancel': () => json({ questionStored: true }, 202),
      '/api/runs/s/start': () => json({}, 202),
    })
    connect()
    feed.push(synced(false), started('q', clock))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    await stopRun(qc, 's')
    expect(await sendChatMessage(qc, 's', 'q2')).toBe(true)
    feed.push(end('cancelled')) // the stopped run's, late
    await new Promise((r) => setTimeout(r, 20))
    expect(state()?.isStreaming).toBe(true)
    expect(state()?.messages.at(-1)?.role).toBe('user')
  })

  test('stop pressed while the start request is in flight cancels the run', async () => {
    let releaseStart!: () => void
    const startGate = new Promise<void>((r) => (releaseStart = r))
    route([], {
      '/api/runs/s/start': async () => {
        await startGate
        return json({ invocationId: 'cur' }, 202)
      },
      '/api/runs/s/cancel': () => json({ questionStored: true }, 202),
    })
    const sent = sendChatMessage(qc, 's', 'hello')
    await stopRun(qc, 's') // no lock yet: remembered, not sent
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/api/runs/s/start'])
    releaseStart()
    await sent
    expect(fetchMock.mock.calls.map((c) => c[0])).toContain(
      '/api/runs/s/cancel',
    )
  })

  test("a stop parked for a send that 409s doesn't leave the button stuck", async () => {
    const feed = openFeed()
    let releaseStart!: () => void
    const startGate = new Promise<void>((r) => (releaseStart = r))
    route([feed.response], {
      '/api/runs/s/start': async () => {
        await startGate
        return json({ message: 'busy' }, 409)
      },
      '/api/runs/s/cancel': () => json({ questionStored: true }, 202),
    })
    connect()
    // Another window's run, which this window's send then collides with.
    feed.push(synced(false), started('other', clock))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    const sent = sendChatMessage(qc, 's', 'hello')
    await stopRun(qc, 's') // parked until the start answers
    expect(state()?.stopping).toBe(true)
    releaseStart()
    expect(await sent).toBe(false)
    // The other run still shows, and this window can stop it.
    expect(state()?.isStreaming).toBe(true)
    expect(state()?.stopping).toBe(false)
    expect(fetchMock.mock.calls.map((c) => c[0])).not.toContain(
      '/api/runs/s/cancel',
    )
  })

  test('a stop shows as stopped once the server answers', async () => {
    let answer!: () => void
    const cancelGate = new Promise<void>((r) => (answer = r))
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/cancel': async () => {
        await cancelGate
        return json({ questionStored: true }, 202)
      },
    })
    connect()
    feed.push(
      synced(false),
      started('q', clock),
      msg(ev('cur', 'model', 'half', { partial: true })),
    )
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    const stopping = stopRun(qc, 's')
    expect(state()?.stopping).toBe(true)
    answer()
    await stopping
    // Stopped right away: no need to wait for the run's end.
    expect(state()?.isStreaming).toBe(false)
    expect(state()?.stopping).toBe(false)
    expect(state()?.messages.map((m) => m.isStreaming)).not.toContain(true)
    // The stopped run's late frames don't bring it back.
    feed.push(
      msg(ev('cur', 'model', 'half more', { partial: true })),
      synced(true),
    )
    await new Promise((r) => setTimeout(r, 20))
    expect(state()?.isStreaming).toBe(false)
    feed.push(end('cancelled'))
    await vi.waitFor(() => expect(state()?.live).toBeNull())
    expect(state()?.isStreaming).toBe(false)
  })

  test('a stop before ADK stored the question gives its text back', async () => {
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/cancel': () => json({ questionStored: false }, 202),
    })
    connect()
    feed.push(synced(false), started('q', clock))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    expect(state()?.messages.map((m) => m.role)).toEqual(['user'])
    await stopRun(qc, 's')
    // Off the screen and back in the input box, without the hidden date.
    expect(state()?.messages).toEqual([])
    expect(getDraft('s')).toBe('q')
    expect(state()?.isStreaming).toBe(false)
    feed.push(end('cancelled'))
    await new Promise((r) => setTimeout(r, 20))
    expect(state()?.messages).toEqual([])
  })

  test('sending right after a stop keeps the new question through the old end', async () => {
    let releaseStart!: () => void
    const startGate = new Promise<void>((r) => (releaseStart = r))
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/cancel': () => json({ questionStored: false }, 202),
      // The server waits for the stopped run to let go before answering.
      '/api/runs/s/start': async () => {
        await startGate
        return json({}, 202)
      },
    })
    connect()
    feed.push(synced(false), started('q', clock))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    await stopRun(qc, 's')
    const sent = sendChatMessage(qc, 's', 'q2')
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    feed.push(end('cancelled')) // the stopped run's
    await new Promise((r) => setTimeout(r, 20))
    expect(state()?.messages.map((m) => m.role)).toEqual(['user'])
    expect(state()?.isStreaming).toBe(true)
    releaseStart()
    expect(await sent).toBe(true)
  })

  test('a stop after ADK stored the question keeps it on screen', async () => {
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/cancel': () => json({ questionStored: true }, 202),
    })
    connect()
    feed.push(synced(false), started('q', clock))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    await stopRun(qc, 's')
    expect(state()?.messages.map((m) => m.role)).toEqual(['user'])
    expect(getDraft('s')).toBe('')
    feed.push(end('cancelled'))
    await vi.waitFor(() => expect(state()?.live).toBeNull())
  })

  test('a stop request that fails lets the button work again', async () => {
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/cancel': () => json({ message: 'boom' }, 500),
    })
    connect()
    feed.push(synced(false), started('q', clock))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    await stopRun(qc, 's')
    expect(state()?.stopping).toBe(false)
    expect(state()?.isStreaming).toBe(true)
  })

  test('503 (shutting down, or Redis down) gives the draft back', async () => {
    route([], {
      '/api/runs/s/start': () =>
        json({ detail: { reason: 'shutting_down' } }, 503),
    })
    // Not sent: the draft goes back to the input.
    expect(await sendChatMessage(qc, 's', 'hello')).toBe(false)
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/api/runs/s/start'])
    expect(state()?.isStreaming).toBe(false)
    expect(state()?.error).toBe(UNAVAILABLE_MESSAGE)
  })

  test('a start that never reaches the server gives the draft back', async () => {
    route([], {
      '/api/runs/s/start': () => Promise.reject(new TypeError('offline')),
    })
    expect(await sendChatMessage(qc, 's', 'hello')).toBe(false)
    expect(state()?.isStreaming).toBe(false)
    expect(state()?.error).toMatch(/offline/)
  })

  test('a feed answering 503 says so, retries, and clears it once it connects', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const feed = openFeed()
      route([json({ message: 'Redis is unreachable' }, 503), feed.response])
      connect()
      await vi.waitFor(() => expect(state()?.error).toBe(UNAVAILABLE_MESSAGE))
      await vi.advanceTimersByTimeAsync(3_000)
      feed.push(hist(ev('a', 'user', 'old')), synced(false))
      await vi.waitFor(() => expect(texts(state())).toEqual(['old']))
      expect(state()?.error).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  test('409 after the other run already ended leaves the page idle', async () => {
    let releaseStart!: () => void
    const startGate = new Promise<void>((r) => (releaseStart = r))
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/start': async () => {
        await startGate
        return json({ invocationId: 'other' }, 409)
      },
    })
    connect()
    feed.push(started('theirs', clock), synced(true))
    await vi.waitFor(() => expect(texts(state())).toEqual(['theirs']))
    const sent = sendChatMessage(qc, 's', 'mine')
    // The other run ends while this send's request is still out.
    feed.push(msg(ev('other', 'model', 'done')), end())
    await vi.waitFor(() => expect(state()?.live).toBeNull())
    releaseStart()
    expect(await sent).toBe(false)
    expect(state()?.isStreaming).toBe(false)
    expect(state()?.notice).toBe(BUSY_NOTICE)
  })

  test('an attachment that fails to read gives the draft back', async () => {
    route([])
    const OriginalReader = globalThis.FileReader
    class FailingReader {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      error = new Error('read failed')
      readAsDataURL() {
        setTimeout(() => this.onerror?.())
      }
    }
    vi.stubGlobal('FileReader', FailingReader)
    try {
      const file = new File(['x'], 'a.png', { type: 'image/png' })
      expect(await sendChatMessage(qc, 's', 'hi', [file])).toBe(false)
    } finally {
      vi.stubGlobal('FileReader', OriginalReader)
    }
    expect(state()?.isStreaming).toBe(false)
    expect(state()?.error).toMatch(/read failed/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('a burst of stored events rebuilds the screen once', async () => {
    const feed = openFeed()
    route([feed.response])
    const writes = vi.spyOn(qc, 'setQueryData')
    connect()
    const events = Array.from({ length: 50 }, (_, i) =>
      ev('h', i % 2 ? 'model' : 'user', `m${i}`),
    )
    feed.push(...events.map(hist), synced(false))
    await vi.waitFor(() => expect(state()?.historyEvents).toHaveLength(50))
    // One write for the history, one for `synced`.
    expect(writes.mock.calls.length).toBeLessThanOrEqual(2)
  })
  test('an interrupted end offers to ask again', async () => {
    const feed = openFeed()
    route([feed.response])
    connect()
    const q = ev('cur', 'user', 'q')
    feed.push(
      synced(false),
      msg(q),
      msg(ev('cur', 'model', '一', { partial: true })),
    )
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    feed.push(
      hist({
        id: 'abort',
        invocationId: 'cur',
        author: 'writer',
        timestamp: clock + 1,
        errorCode: 'INVOCATION_ABORTED',
      } as unknown as AdkEvent),
      end('interrupted'),
    )
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(false))
    expect(state()?.interrupted).toBe(true)
  })
  test("each send carries today's date for ADK, never shown (#217)", async () => {
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/start': () => json({}, 202),
    })
    connect()
    feed.push(synced(false))
    expect(await sendChatMessage(qc, 's', 'hello')).toBe(true)
    const { newMessage } = JSON.parse(
      fetchMock.mock.calls[1]![1].body as string,
    ) as { newMessage: { parts: Array<{ text?: string }> } }
    expect(newMessage.parts).toHaveLength(2)
    expect(newMessage.parts[1]!.text).toMatch(
      /^\[SYSTEM\] This message was sent at /,
    )
    expect(texts(state())).toEqual(['hello'])
  })

  test('retrying sends the question with a new date, not the stored one', async () => {
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/start': () => json({}, 202),
    })
    connect()
    const old = new Date(2026, 0, 1)
    const q = ev('cur', 'user', 'q', {
      content: { role: 'user', parts: [{ text: 'q' }, dateNotePart(old)] },
    } as Partial<AdkEvent>)
    feed.push(
      synced(false),
      hist(q),
      hist({
        id: 'abort',
        invocationId: 'cur',
        author: 'writer',
        timestamp: clock + 1,
        errorCode: 'INVOCATION_ABORTED',
      } as unknown as AdkEvent),
    )
    await vi.waitFor(() => expect(texts(state())).toEqual(['q']))
    retryInterruptedTurn(qc, 's')
    await vi.waitFor(() => expect(fetchMock.mock.calls).toHaveLength(2))
    const { newMessage } = JSON.parse(
      fetchMock.mock.calls[1]![1].body as string,
    ) as { newMessage: { parts: Array<{ text?: string }> } }
    expect(newMessage.parts).toHaveLength(2)
    expect(newMessage.parts[0]!.text).toBe('q')
    expect(newMessage.parts[1]!.text).toMatch(
      /^\[SYSTEM\] This message was sent at /,
    )
    expect(newMessage.parts[1]!.text).not.toContain(old.toString())
  })

  test("an interrupted end during this window's next send offers nothing", async () => {
    let releaseStart!: () => void
    const startGate = new Promise<void>((r) => (releaseStart = r))
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/start': async () => {
        await startGate
        return json({ invocationId: 'next' }, 202)
      },
    })
    connect()
    feed.push(synced(true), msg(ev('cur', 'user', 'q')))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    const sent = sendChatMessage(qc, 's', 'again')
    feed.push(end('interrupted'))
    await new Promise((r) => setTimeout(r, 10))
    expect(state()?.isStreaming).toBe(true)
    expect(state()?.interrupted).toBe(false)
    releaseStart()
    await sent
  })
})
