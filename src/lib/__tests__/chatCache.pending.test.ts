// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  ATTACHMENT_REJECTED_MESSAGE,
  INITIAL_CHAT_STATE,
  PENDING_SENT_NOTICE,
  chatCacheKey,
  connectSessionEvents,
  ownFilesOf,
  pendingText,
  rebuildChatState,
  sendChatMessage,
  withdrawPending,
} from '../chatCache'
import { PENDING_IDS_KEY, RUN_INVOCATION_KEY } from '../runsApi'
import type { ChatSessionState } from '../chatCache'
import type { AdkEvent } from '../adk'
import type { PendingItem } from '../runsApi'

// Messages sent while a run goes wait in the server's pending queue; the
// feed's `pending` frames show them, and the run takes them in as a user
// message of its own (an event with its own invocation id that names the
// run's in customMetadata).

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
/** The event the ADK plugin injects into run `runInv`. */
const injected = (
  runInv: string,
  text: string,
  ids: Array<string>,
  ts: number,
) =>
  ev(`e-inj-${text}`, 'user', text, {
    timestamp: ts,
    customMetadata: { [RUN_INVOCATION_KEY]: runInv, [PENDING_IDS_KEY]: ids },
  })

const msg = (e: AdkEvent) => `data: ${JSON.stringify(e)}\n\n`
const hist = (e: AdkEvent) => `event: history\ndata: ${JSON.stringify(e)}\n\n`
const synced = (running: boolean) =>
  `event: synced\ndata: ${JSON.stringify({ running })}\n\n`
const end = (outcome = 'completed') => `event: end\ndata: ${outcome}\n\n`
const pendingFrame = (items: Array<PendingItem>) =>
  `event: pending\ndata: ${JSON.stringify(items)}\n\n`
const item = (id: string, text: string): PendingItem => ({
  id,
  parts: [{ text }, { text: '[SYSTEM] This message was sent at now.' }],
  createdAt: 1,
})

function openFeed() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c
    },
  })
  const encoder = new TextEncoder()
  return {
    response: new Response(body, { status: 200 }),
    push: (...frames: Array<string>) =>
      controller.enqueue(encoder.encode(frames.join(''))),
  }
}
const searching = () => ev('cur', 'model', 'searching')
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })
const texts = (s: ChatSessionState | undefined) =>
  s?.messages.map((m) => m.parts?.map((p) => p.text ?? '').join('')) ?? []

describe('pending messages', () => {
  let qc: QueryClient
  const fetchMock = vi.fn()
  const closers: Array<() => void> = []
  const state = () => qc.getQueryData<ChatSessionState>(chatCacheKey('s'))
  const connect = () => closers.push(connectSessionEvents(qc, 's'))
  function route(
    feedQueue: Array<Response>,
    handlers: Record<string, () => Promise<Response> | Response> = {},
  ) {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith('/api/runs/s/events')) {
        return feedQueue.shift() ?? new Promise(() => {})
      }
      const handler = handlers[url]
      if (handler) return handler()
      throw new Error(`unexpected fetch ${url}`)
    })
  }

  beforeEach(() => {
    qc = new QueryClient()
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
  })
  afterEach(() => {
    closers.splice(0).forEach((close) => close())
    vi.unstubAllGlobals()
  })

  test('a pending frame replaces the list, and survives a rebuild', async () => {
    const feed = openFeed()
    route([feed.response])
    connect()
    feed.push(pendingFrame([item('p1', 'one')]), synced(true))
    await vi.waitFor(() =>
      expect(state()?.pending.map((p) => p.id)).toEqual(['p1']),
    )
    feed.push(pendingFrame([item('p2', 'two'), item('p3', 'three')]))
    await vi.waitFor(() =>
      expect(state()?.pending.map((p) => p.id)).toEqual(['p2', 'p3']),
    )
    expect(
      rebuildChatState(state()!, [], null).pending.map((p) => p.id),
    ).toEqual(['p2', 'p3'])
    feed.push(pendingFrame([]))
    await vi.waitFor(() => expect(state()?.pending).toEqual([]))
    expect(pendingText(item('p', 'a\nb'))).toBe('a\nb') // date note is not shown
  })

  test('sending while a run streams queues the message: optimistic, deduped by the snapshot', async () => {
    const feed = openFeed()
    route([feed.response], {
      '/api/runs/s/start': () => json({ queued: true, pendingId: 'p1' }, 202),
    })
    connect()
    feed.push(hist(ev('cur', 'user', 'q')), msg(searching()), synced(true))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))

    expect(await sendChatMessage(qc, 's', 'later')).toBe(true)
    const call = fetchMock.mock.calls.find((c) => c[0] === '/api/runs/s/start')!
    const body = JSON.parse(call[1].body as string)
    expect(body.newMessage.parts[0]).toEqual({ text: 'later' })
    expect(body.rewindTo).toBeUndefined()
    // Added at once, not as a message of the conversation.
    expect(state()?.pending.map((p) => p.id)).toEqual(['p1'])
    expect(texts(state())).toEqual(['q', 'searching'])
    expect(state()?.isStreaming).toBe(true)

    // The server's snapshot is the truth.
    feed.push(pendingFrame([item('p1', 'later')]))
    await vi.waitFor(() =>
      expect(state()?.pending[0]?.parts[0]).toEqual({ text: 'later' }),
    )
    expect(state()?.pending).toHaveLength(1)
  })

  test('a snapshot that came before the answer wins: no ghost for a message already taken in', async () => {
    const feed = openFeed()
    let answer!: () => void
    const gate = new Promise<void>((r) => (answer = r))
    route([feed.response], {
      '/api/runs/s/start': async () => {
        await gate
        return json({ queued: true, pendingId: 'p1' }, 202)
      },
    })
    connect()
    feed.push(hist(ev('cur', 'user', 'q')), msg(searching()), synced(true))
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    const sent = sendChatMessage(qc, 's', 'later')
    // Queued, then taken in by the run, all before the HTTP answer arrives.
    feed.push(pendingFrame([item('p1', 'later')]), pendingFrame([]))
    await vi.waitFor(() => expect(state()?.pending).toEqual([]))
    answer()
    expect(await sent).toBe(true)
    expect(state()?.pending).toEqual([])
  })

  test('an injected message joins the live run, in time order', async () => {
    const q = ev('cur', 'user', 'q')
    const call = ev('cur', 'model', 'searching', { timestamp: 10 })
    const mid = injected('cur', 'also this', ['p1'], 11.000001)
    const after = ev('cur', 'model', 'answer', { timestamp: 12 })
    const feed = openFeed()
    route([feed.response])
    connect()
    feed.push(
      hist(q),
      msg(call),
      pendingFrame([item('p1', 'also this')]),
      synced(true),
    )
    await vi.waitFor(() => expect(state()?.pending).toHaveLength(1))

    // The injected event reaches the stream before the function response.
    feed.push(msg(mid))
    await vi.waitFor(() => expect(texts(state())).toContain('also this'))
    expect(state()?.pending).toEqual([]) // taken in: no longer waiting
    expect(state()?.live?.invocationId).toBe('cur') // not a new run
    feed.push(msg(ev('cur', 'model', 'between', { timestamp: 11.0000005 })))
    await vi.waitFor(() => expect(texts(state())).toContain('between'))
    expect(texts(state())).toEqual(['q', 'searching', 'between', 'also this'])

    feed.push(msg(after), end())
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(false))
    expect(texts(state())).toEqual([
      'q',
      'searching',
      'between',
      'also this',
      'answer',
    ])
    // Once stored, it is an editable user message of its own.
    expect(state()?.messages.find((m) => m.eventId === mid.id)).toBeTruthy()
  })

  test('history with an injected message: no duplicate while its run is live', async () => {
    const q = ev('cur', 'user', 'q')
    const mid = injected('cur', 'extra', ['p1'], 5)
    const feed = openFeed()
    route([feed.response])
    connect()
    feed.push(
      hist(q),
      hist(mid),
      msg(mid), // the run's replay
      synced(true),
    )
    await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
    expect(texts(state())).toEqual(['q', 'extra'])
  })

  test('rebuild groups an injected message with its run', () => {
    const q = ev('cur', 'user', 'q')
    const mid = injected('cur', 'extra', ['p1'], 5)
    const s = rebuildChatState(INITIAL_CHAT_STATE, [q, mid], {
      invocationId: 'cur',
      events: [q, mid],
    })
    expect(texts(s)).toEqual(['q', 'extra'])
  })

  test('withdrawing: 200 returns the text and removes it; 404 says it was sent', async () => {
    route([], {
      '/api/runs/s/pending/p1': () => json({}, 200),
      '/api/runs/s/pending/p2': () => json({ message: 'Already sent' }, 404),
    })
    qc.setQueryData<ChatSessionState>(chatCacheKey('s'), {
      ...INITIAL_CHAT_STATE,
      pending: [item('p1', 'one'), item('p2', 'two')],
    })
    expect(await withdrawPending(qc, 's', 'p1')).toEqual({
      text: 'one',
      attachments: [],
    })
    expect(fetchMock.mock.calls[0]![1].method).toBe('DELETE')
    expect(state()?.pending.map((p) => p.id)).toEqual(['p2'])
    expect(state()?.notice).toBeNull()

    expect(await withdrawPending(qc, 's', 'p2')).toBeNull()
    expect(state()?.pending).toEqual([])
    expect(state()?.notice).toBe(PENDING_SENT_NOTICE)
  })

  describe('attachments', () => {
    const uploaded = {
      fileData: {
        fileUri: 'gs://bucket/cofacts_ai/u/s/user-upload-a.png/0',
        mimeType: 'image/png',
        displayName: 'user-upload-a.png',
      },
    }
    const queuedWithFile = (id: string): PendingItem => ({
      id,
      parts: [
        { text: 'look' },
        { text: '[Uploaded Artifact: "user-upload-a.png"]' },
        uploaded,
        { text: '[SYSTEM] This message was sent at now.' },
      ],
      createdAt: 1,
    })

    async function streaming(handlers: Parameters<typeof route>[1]) {
      const feed = openFeed()
      route([feed.response], handlers)
      connect()
      feed.push(hist(ev('cur', 'user', 'q')), msg(searching()), synced(true))
      await vi.waitFor(() => expect(state()?.isStreaming).toBe(true))
      return feed
    }

    test('a send with a file while a run streams is queued; the window shows it as uploading, then queued with its own File', async () => {
      let answer!: () => void
      const gate = new Promise<void>((r) => (answer = r))
      await streaming({
        '/api/runs/s/start': async () => {
          await gate
          return json({ queued: true, pendingId: 'p1' }, 202)
        },
      })
      const file = new File(['x'], 'a.png', { type: 'image/png' })
      const sent = sendChatMessage(qc, 's', 'look', [file])
      await vi.waitFor(() => expect(state()?.uploading).toHaveLength(1))
      expect(state()?.uploading[0]).toMatchObject({
        text: 'look',
        attachments: [file],
      })
      expect(state()?.pending).toEqual([])
      answer()
      expect(await sent).toBe(true)
      expect(state()?.uploading).toEqual([])
      expect(state()?.pending.map((p) => p.id)).toEqual(['p1'])
      const call = fetchMock.mock.calls.find(
        (c) => c[0] === '/api/runs/s/start',
      )!
      const parts = JSON.parse(call[1].body as string).newMessage.parts
      expect(parts[1].inlineData).toMatchObject({
        mimeType: 'image/png',
        displayName: 'user-upload-a.png',
      })
      expect(ownFilesOf('s', 'p1')).toEqual([file])
    })

    test('withdrawing your own message gives back the File; another window gets references', async () => {
      route([], {
        '/api/runs/s/pending/p1': () => json({}, 200),
        '/api/runs/s/pending/p2': () => json({}, 200),
      })
      const file = new File(['x'], 'a.png', { type: 'image/png' })
      qc.setQueryData<ChatSessionState>(chatCacheKey('s'), {
        ...INITIAL_CHAT_STATE,
        pending: [queuedWithFile('p1'), queuedWithFile('p2')],
      })
      // p1 was sent by this window.
      await sendLocal(file, 'p1')
      expect(await withdrawPending(qc, 's', 'p1')).toEqual({
        text: 'look',
        attachments: [file],
      })
      expect(ownFilesOf('s', 'p1')).toBeUndefined()
      expect(await withdrawPending(qc, 's', 'p2')).toEqual({
        text: 'look',
        attachments: [
          {
            kind: 'uploaded',
            name: 'user-upload-a.png',
            mimeType: 'image/png',
            fileUri: uploaded.fileData.fileUri,
          },
        ],
      })
    })

    /** Queues a message with `file` from this window, answered with `id`. */
    async function sendLocal(file: File, id: string) {
      qc.setQueryData<ChatSessionState>(chatCacheKey('s'), (prev) => ({
        ...prev!,
        isStreaming: true,
      }))
      fetchMock.mockImplementationOnce(() =>
        Promise.resolve(json({ queued: true, pendingId: id }, 202)),
      )
      await sendChatMessage(qc, 's', 'look', [file])
    }

    test('sending an uploaded reference sends fileData and the placeholder, no bytes', async () => {
      await streaming({
        '/api/runs/s/start': () => json({ queued: true, pendingId: 'p1' }, 202),
      })
      await sendChatMessage(qc, 's', 'again', [
        {
          kind: 'uploaded',
          name: 'user-upload-a.png',
          mimeType: 'image/png',
          fileUri: uploaded.fileData.fileUri,
        },
      ])
      const call = fetchMock.mock.calls.find(
        (c) => c[0] === '/api/runs/s/start',
      )!
      const parts = JSON.parse(call[1].body as string).newMessage.parts
      expect(parts.slice(0, 3)).toEqual([
        { text: 'again' },
        { text: '[Uploaded Artifact: "user-upload-a.png"]' },
        uploaded,
      ])
      expect(ownFilesOf('s', 'p1')).toBeUndefined() // nothing local to restore
    })

    test('a refused upload ends the uploading state and reports it', async () => {
      await streaming({
        '/api/runs/s/start': () => json({ message: 'Invalid' }, 400),
      })
      const file = new File(['x'], 'a.txt', { type: 'text/plain' })
      expect(await sendChatMessage(qc, 's', 'with file', [file])).toBe(false)
      expect(state()?.uploading).toEqual([])
      expect(state()?.pending).toEqual([])
      expect(state()?.error).toBe(ATTACHMENT_REJECTED_MESSAGE)
    })

    test('a message leaving the queue forgets its own files', async () => {
      const feed = await streaming({})
      const file = new File(['x'], 'a.png', { type: 'image/png' })
      await sendLocal(file, 'p1')
      feed.push(pendingFrame([queuedWithFile('p1')]))
      await vi.waitFor(() => expect(state()?.pending).toHaveLength(1))
      feed.push(pendingFrame([]))
      await vi.waitFor(() => expect(state()?.pending).toEqual([]))
      expect(ownFilesOf('s', 'p1')).toBeUndefined()
    })
  })
})
