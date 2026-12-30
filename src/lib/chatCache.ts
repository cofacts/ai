import { handleAuthExpired } from './authExpired'
import { sseFrames } from './sse'
import { UPLOAD_FILENAME_PREFIX } from './adk'
import { formatEditedDraftPart, parseEditedDraftPart } from './factCheckDraft'
import { restoreDraft } from './chatDraft'
import type { DraftFields } from './factCheckDraft'
import type { SseFrame } from './sse'
import type { QueryClient } from '@tanstack/react-query'
import type { AdkEvent, AdkPart, ChatMessage, ToolInvocation } from './adk'
import type {
  CancelResult,
  StartRequest,
  StartedPayload,
  SyncedPayload,
} from './runsApi'

export interface ChatSessionState {
  messages: Array<ChatMessage>
  isStreaming: boolean
  error: string | null
  toolInvocations: Record<string, ToolInvocation>
  lastReplyDraftId: string | null
  /**
   * The user's edits that were sent to the AI with a chat message, by the draft they were based
   * on; the latest one wins (see `factCheckDraft.ts`). Rebuilt from the user events in `rebuildChatState`.
   */
  sentDraftEdits: Record<string, DraftFields>
  /**
   * The session's complete (non-partial) events, as the session API returns
   * them, plus those of runs watched to the end. The screen is computed from
   * these and `live`.
   */
  historyEvents: Array<AdkEvent>
  /**
   * The run being watched and every event received for it, partials
   * included. Its events are trusted over the history's: the stream always
   * replays a run from its first event, so `live` replaces that invocation.
   * invocationId is null until the server names the run; until then,
   * startedAt (epoch seconds, from the run's `started` frame) hides the
   * history's copy of its question, which ADK may already have stored.
   */
  live: {
    invocationId: string | null
    startedAt?: number
    /** Set while the run is this window's send, not yet named. */
    sendId?: string
    events: Array<AdkEvent>
  } | null
  /** One-off message shown above the input. */
  notice: string | null
  /**
   * The last turn ended without an answer and was not stopped by the user,
   * and nothing runs now. Never true while isStreaming.
   */
  interrupted: boolean
  /**
   * This window asked the run to stop and the server hasn't answered yet
   * (the stop waits for a send still on its way), so the stop button shows
   * it is working instead of looking ignored. Never true unless isStreaming.
   */
  stopping: boolean
}

export const INITIAL_CHAT_STATE: ChatSessionState = {
  messages: [],
  isStreaming: false,
  error: null,
  toolInvocations: {},
  lastReplyDraftId: null,
  sentDraftEdits: {},
  historyEvents: [],
  live: null,
  notice: null,
  interrupted: false,
  stopping: false,
}

/** Records the draft edits that `parts` carries, keeping the latest per draft. */
function recordSentDraftEdits(
  sent: Record<string, DraftFields>,
  parts: Array<AdkPart>,
): Record<string, DraftFields> {
  let next = sent
  for (const p of parts) {
    const edited = p.text ? parseEditedDraftPart(p.text) : null
    if (edited) next = { ...next, [edited.basedOn]: edited.fields }
  }
  return next
}

export function chatCacheKey(): readonly ['chat']
export function chatCacheKey(sessionId: string): readonly ['chat', string]
export function chatCacheKey(sessionId?: string) {
  return sessionId ? (['chat', sessionId] as const) : (['chat'] as const)
}

/**
 * Sessions with a send in flight: between the click and the start request's
 * answer (reading attachments, the request). The feed must not decide the
 * session is idle meanwhile.
 */
const pendingSends = new Set<string>()
/** Stop pressed during a send in flight; carried out once the run starts. */
const pendingStops = new Set<string>()
/**
 * Sessions whose run this window stopped and already shows as stopped,
 * until the run's `end` (or a new run's `started`) comes: the server takes
 * a moment longer to settle, and the stopped run's late frames must not
 * bring it back. The value is the stopped run's startedAt, to tell its own
 * `started` (replayed on a feed reconnect) from a new run's.
 */
const stoppedRuns = new Map<string, number | undefined>()

// Messages are only ever appended or have their last entry updated, so a
// message's position is a stable id: recomputing the screen from events
// (when a stream attaches) gives every message the same key it had, and
// React keeps the rendered messages instead of remounting them.
const positionalId = (messages: Array<ChatMessage>) => `msg-${messages.length}`

/** Shown while the server can't run chats (Redis or ADK down, a redeploy). */
export const UNAVAILABLE_MESSAGE = '聊天服務暫時無法使用，請稍後再試。'

/** Text shown when the user sends while another window's run is going. */
export const BUSY_NOTICE =
  '另一個視窗正在處理這個對話，已幫你接上它的進度。你的訊息還沒送出，等它完成後再送一次。'

/**
 * Reads a browser File into an ADK inline-data part (base64).
 *
 * Conversion happens here — as late as possible, right before the message is
 * sent — so the composer only ever holds native File objects, not large base64
 * strings. The backend's SaveFilesAsArtifactsPlugin turns this inline data into
 * a gs:// fileData reference in the artifact store.
 */
function fileToInlineDataPart(file: File): Promise<AdkPart> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      // readAsDataURL yields "data:<mime>;base64,<data>" — strip the prefix to
      // keep just the base64 payload. The browser does the encoding natively
      // and asynchronously, avoiding a UI-blocking byte-by-byte loop on large
      // files.
      const result = reader.result as string
      resolve({
        inlineData: {
          data: result.slice(result.indexOf(',') + 1),
          mimeType: file.type || 'application/octet-stream',
          displayName: UPLOAD_FILENAME_PREFIX + file.name,
        },
      })
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

function setChat(
  queryClient: QueryClient,
  sessionId: string,
  update: (prev: ChatSessionState) => ChatSessionState,
) {
  queryClient.setQueryData<ChatSessionState>(
    chatCacheKey(sessionId),
    (prev) => {
      const next = update(prev ?? INITIAL_CHAT_STATE)
      // Asking again only makes sense while nothing runs. E.g. an interrupted
      // run's `end` can arrive while this window's next send is on its way.
      if (next.interrupted && next.isStreaming) {
        return { ...next, interrupted: false }
      }
      // Nothing to stop any more.
      if (next.stopping && !next.isStreaming)
        return { ...next, stopping: false }
      return next
    },
  )
}

/**
 * Recomputes the screen: the history without the live run's invocation,
 * then the live run's events.
 */
export function rebuildChatState(
  prev: ChatSessionState,
  historyEvents: Array<AdkEvent>,
  live: ChatSessionState['live'],
): ChatSessionState {
  let state: ChatSessionState = {
    ...INITIAL_CHAT_STATE,
    historyEvents,
    live,
    isStreaming: prev.isStreaming,
    error: prev.error,
    notice: prev.notice,
    stopping: prev.stopping,
  }
  const liveId = live?.invocationId
  const liveSince = liveId ? undefined : live?.startedAt
  for (const event of historyEvents) {
    if (liveId && event.invocationId === liveId) continue
    if (liveSince !== undefined && (event.timestamp ?? 0) >= liveSince) continue
    state = applyEventToState(state, event)
  }
  state = {
    ...state,
    messages: state.messages.map((m) =>
      m.isStreaming ? { ...m, isStreaming: false } : m,
    ),
  }
  for (const event of live?.events ?? []) {
    state = applyEventToState(state, event)
  }
  return {
    ...state,
    interrupted: !live && isTurnInterrupted(historyEvents),
  }
}

/** True when the event ends a run: the writer's answer, or a stopped run. */
export function isRunEndEvent(event: AdkEvent): boolean {
  if (event.partial) return false
  const parts = event.content?.parts ?? []
  return (
    event.content?.role === 'model' &&
    parts.some((p) => p.text) &&
    !parts.some((p) => p.functionCall)
  )
}

/**
 * Whether the last turn ended without an answer for a reason other than the
 * user pressing stop: a redeploy, the time limit, a crash. The screen then
 * offers to ask again.
 */
export function isTurnInterrupted(events: Array<AdkEvent>): boolean {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i] as AdkEvent
    // A stopped run. ADK stores the same marker for a user's stop and an
    // interruption (redeploy, timeout), so history reads both as a stop;
    // only a window that watched the run's end knows it was interrupted.
    if (event.errorCode === 'INVOCATION_ABORTED') return false
    if (!event.content?.parts?.length) continue // state-only events
    return !isRunEndEvent(event)
  }
  return false
}

/**
 * Sends a message from the user, updating the cache immediately and starting
 * a background run.
 *
 * Attachments are passed as native File objects and converted to base64
 * inline-data parts here, just before sending.
 *
 * Resolves to false when the message was not sent because another window's
 * run holds the session; the caller should give the user their draft back.
 */
export function sendChatMessage(
  queryClient: QueryClient,
  sessionId: string,
  text: string,
  files: Array<File> = [],
  /** The user's unsent edits to the latest draft, sent along for the AI to revise from. */
  editedDraft?: { draftId: string; fields: DraftFields },
): Promise<boolean> {
  return trackSend(queryClient, sessionId, () =>
    buildAndSend(queryClient, sessionId, text, files, editedDraft),
  )
}

async function buildAndSend(
  queryClient: QueryClient,
  sessionId: string,
  text: string,
  files: Array<File>,
  editedDraft?: { draftId: string; fields: DraftFields },
): Promise<boolean> {
  // Before any async work, so that components mounting during file reading
  // (e.g. after navigate()) don't see isStreaming:false and trigger other
  // state changes like markSessionOpened.
  beginSend(queryClient, sessionId)

  // Build the message parts: text first (when present), then one inline-data
  // part per attachment.
  const parts: Array<AdkPart> = []
  if (text) parts.push({ text })
  if (editedDraft) {
    parts.push({
      text: formatEditedDraftPart(editedDraft.draftId, editedDraft.fields),
    })
  }
  if (files.length > 0) {
    try {
      parts.push(...(await Promise.all(files.map(fileToInlineDataPart))))
    } catch (err) {
      // Nothing was sent: show the error and give the draft back.
      failStream(queryClient, sessionId, err)
      return false
    }
  }
  return sendParts(queryClient, sessionId, parts)
}

/** Shows the session as sending: streaming, with the last error and notice cleared. */
function beginSend(queryClient: QueryClient, sessionId: string) {
  setChat(queryClient, sessionId, (prev) => ({
    ...prev,
    isStreaming: true,
    error: null,
    notice: null,
    interrupted: false,
    stopping: false,
  }))
}

/** Marks a send in flight until `send` has attached (or failed). */
async function trackSend<T>(
  queryClient: QueryClient,
  sessionId: string,
  send: () => Promise<T>,
) {
  pendingSends.add(sessionId)
  try {
    return await send()
  } finally {
    pendingSends.delete(sessionId)
    // A stop parked for a send that started nothing (409, 503, network) was
    // never sent: the button must work again, e.g. on the other window's
    // run that a 409 shows.
    if (pendingStops.delete(sessionId)) {
      setChat(queryClient, sessionId, (prev) => ({ ...prev, stopping: false }))
    }
  }
}

/** Sends the last user message of an interrupted turn again. */
export function retryInterruptedTurn(
  queryClient: QueryClient,
  sessionId: string,
) {
  const state = queryClient.getQueryData<ChatSessionState>(
    chatCacheKey(sessionId),
  )
  const lastUser = state?.historyEvents
    .slice()
    .reverse()
    .find((e) => e.content?.role === 'user' && e.author === 'user')
  const parts = (lastUser?.content?.parts ?? []).filter(
    (p) =>
      !p.functionResponse &&
      !(
        p.text &&
        (ARTIFACT_PLACEHOLDER.test(p.text.trim()) ||
          p.text.startsWith(DATE_NOTE_PREFIX))
      ),
  )
  if (parts.length === 0) return
  beginSend(queryClient, sessionId)
  void trackSend(queryClient, sessionId, () =>
    sendParts(queryClient, sessionId, parts),
  )
}

async function sendParts(
  queryClient: QueryClient,
  sessionId: string,
  parts: Array<AdkPart>,
): Promise<boolean> {
  // The date goes to ADK only (#217); applyEventToState hides it on screen.
  const newMessage = { role: 'user', parts: [...parts, dateNotePart()] }
  // Comes back in the run's `started` frame, so this window can tell its
  // own run from one another window started at the same moment.
  const sendId = crypto.randomUUID()

  // Shown right away; ADK's stored copy replaces it when the run ends.
  const optimistic = pendingQuestion(newMessage)
  // What the screen showed before: put back if this send starts nothing.
  let before: ChatSessionState['live'] = null
  setChat(queryClient, sessionId, (prev) => {
    // A run this window already shows as stopped is over: if this send
    // starts nothing, don't put it back as running (its `end` may well have
    // come and gone while the send was out).
    before = stoppedRuns.has(sessionId) ? null : prev.live
    return {
      ...applyEventToState(prev, optimistic),
      live: { invocationId: null, sendId, events: [optimistic] },
    }
  })

  let response: Response
  try {
    response = await fetch(`/api/runs/${encodeURIComponent(sessionId)}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newMessage, sendId } satisfies StartRequest),
    })
  } catch (err) {
    // Nothing started: show the error and give the draft back.
    failSend(queryClient, sessionId, sendId, before, err)
    return false
  }

  if (response.status === 401) {
    handleAuthExpired()
    failSend(
      queryClient,
      sessionId,
      sendId,
      before,
      new Error('Authentication required'),
    )
    return true
  }

  if (response.status === 409) {
    // Another window's run holds the session; the feed shows it. Hand the
    // user's draft back.
    setChat(queryClient, sessionId, (prev) => {
      const live = prev.live?.sendId === sendId ? before : prev.live
      return {
        ...rebuildChatState(prev, prev.historyEvents, live),
        // The other run may have ended while this request was out; then
        // its `end` has already come and gone on the feed.
        isStreaming: live !== null,
        notice: BUSY_NOTICE,
      }
    })
    return false
  }

  if (!response.ok) {
    // Nothing started (e.g. 503 during a redeploy, or Redis down): show the
    // error and give the draft back.
    failSend(
      queryClient,
      sessionId,
      sendId,
      before,
      new Error(
        response.status === 503
          ? UNAVAILABLE_MESSAGE
          : `ADK request failed: HTTP ${response.status}`,
      ),
    )
    return false
  }

  // The run's `started` frame, then its events, come on the feed.
  if (pendingStops.delete(sessionId)) void requestCancel(queryClient, sessionId)
  return true
}

/**
 * A send that started nothing: drop its question, putting back what the
 * screen showed before it (`before`), and show the error. If another
 * window's run took over the screen meanwhile, the feed shows that run and
 * only the error is added.
 */
function failSend(
  queryClient: QueryClient,
  sessionId: string,
  sendId: string,
  before: ChatSessionState['live'],
  err: unknown,
) {
  console.error(`Run error for session ${sessionId}:`, err)
  const message = err instanceof Error ? err.message : 'Unknown error'
  setChat(queryClient, sessionId, (prev) => {
    if (prev.live?.sendId !== sendId) return { ...prev, error: message }
    return {
      ...rebuildChatState(prev, prev.historyEvents, before),
      isStreaming: before !== null,
      error: message,
    }
  })
}

function failStream(queryClient: QueryClient, sessionId: string, err: unknown) {
  console.error(`Run error for session ${sessionId}:`, err)
  const message = err instanceof Error ? err.message : 'Unknown error'
  setChat(queryClient, sessionId, (prev) => ({
    ...rebuildChatState(prev, prev.historyEvents, null),
    isStreaming: false,
    error: message,
  }))
}

/**
 * Open /events feeds, counted per session: several components can show the
 * same session, and the feed closes when the last one goes away.
 */
const feeds = new Map<string, { refs: number; controller: AbortController }>()

/**
 * Keeps the session's live feed open while `close` hasn't been called.
 *
 * The feed (`GET /api/runs/:id/events`) sends the stored events, then every
 * run as it happens, from this window or any other, and never ends by
 * itself. When the connection drops it reconnects with `since`, the last
 * stored event it has, so only what's new comes again.
 */
export function connectSessionEvents(
  queryClient: QueryClient,
  sessionId: string,
): () => void {
  const existing = feeds.get(sessionId)
  if (existing) {
    existing.refs++
  } else {
    const controller = new AbortController()
    feeds.set(sessionId, { refs: 1, controller })
    void runFeed(queryClient, sessionId, controller.signal)
  }
  let closed = false
  return () => {
    if (closed) return
    closed = true
    const feed = feeds.get(sessionId)
    if (!feed) return
    if (--feed.refs > 0) return
    feeds.delete(sessionId)
    feed.controller.abort()
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function runFeed(
  queryClient: QueryClient,
  sessionId: string,
  signal: AbortSignal,
) {
  // A function, not `signal.aborted` inline: it changes while awaiting, and
  // TypeScript would narrow the property to its value at the loop check.
  const aborted = () => signal.aborted
  let failures = 0
  while (!aborted()) {
    const state = queryClient.getQueryData<ChatSessionState>(
      chatCacheKey(sessionId),
    )
    const since = state?.historyEvents.at(-1)?.id
    // Per connection: the first run frame starts the replay of the run in
    // progress, which replaces what this window had for it.
    const conn = { fresh: true }
    try {
      const response = await fetch(
        `/api/runs/${encodeURIComponent(sessionId)}/events` +
          (since ? `?since=${encodeURIComponent(since)}` : ''),
        { signal },
      )
      if (response.status === 401) {
        handleAuthExpired()
        return
      }
      if (response.status === 503) {
        // Redis or ADK is down (or redeploying): say so, and keep retrying.
        setChat(queryClient, sessionId, (prev) => ({
          ...prev,
          error: UNAVAILABLE_MESSAGE,
        }))
        throw new Error('Feed unavailable: HTTP 503')
      }
      if (response.status === 404) {
        failStream(queryClient, sessionId, new Error('Session not found'))
        return
      }
      if (!response.ok || !response.body) {
        throw new Error(`Feed request failed: HTTP ${response.status}`)
      }
      const shown = queryClient.getQueryData<ChatSessionState>(
        chatCacheKey(sessionId),
      )
      if (shown?.error === UNAVAILABLE_MESSAGE) {
        setChat(queryClient, sessionId, (prev) => ({ ...prev, error: null }))
      }
      // Stored events come in bursts (the whole history when a feed
      // opens). Rebuilding the screen once per burst, not once per event,
      // keeps opening a long session linear.
      const stored: Array<AdkEvent> = []
      const flush = () => {
        if (!stored.length) return
        const batch = stored.splice(0)
        setChat(queryClient, sessionId, (prev) =>
          rebuildChatState(
            prev,
            withEvents(prev.historyEvents, batch),
            prev.live,
          ),
        )
      }
      for await (const frames of sseFrames(response.body)) {
        for (const frame of frames) {
          if (frame.type === 'history') {
            const event = parseEvent(frame.data)
            if (event) stored.push(event)
            continue
          }
          flush()
          applyFrame(queryClient, sessionId, frame, conn)
        }
        flush()
      }
      failures = 0 // closed by the server or a proxy (e.g. Cloud Run's timeout)
    } catch (err) {
      if (aborted()) return
      failures++
      console.warn(`Feed for ${sessionId} dropped:`, err)
    }
    if (aborted()) return
    await sleep(failures ? Math.min(1000 * 2 ** failures, 15_000) : 500)
  }
}

function applyFrame(
  queryClient: QueryClient,
  sessionId: string,
  frame: SseFrame,
  conn: { fresh: boolean },
) {
  switch (frame.type) {
    case 'synced': {
      const { running } = JSON.parse(frame.data) as SyncedPayload
      if (running) {
        if (stoppedRuns.has(sessionId)) return
        setChat(queryClient, sessionId, (prev) => ({
          ...prev,
          isStreaming: true,
          interrupted: false,
        }))
        return
      }
      // Nothing running: drop what this window still had as live (a run that
      // ended while it was disconnected), unless its own send is on the way
      // or was just accepted (its `started` hasn't come yet).
      if (pendingSends.has(sessionId)) return
      setChat(queryClient, sessionId, (prev) =>
        prev.live?.sendId
          ? prev
          : {
              ...rebuildChatState(prev, prev.historyEvents, null),
              isStreaming: false,
            },
      )
      return
    }
    case 'started': {
      // A run began, from this window or another; its frames come next.
      conn.fresh = false
      let started: Partial<StartedPayload> = {}
      try {
        started = JSON.parse(frame.data) as StartedPayload
      } catch {
        // keep the defaults: still a run
      }
      if (stoppedRuns.has(sessionId)) {
        const stoppedAt = stoppedRuns.get(sessionId)
        // A reconnect replays the stopped run from its `started`: still over.
        if (stoppedAt !== undefined && stoppedAt === started.startedAt) return
        stoppedRuns.delete(sessionId)
      }
      setChat(queryClient, sessionId, (prev) => {
        const own =
          started.sendId !== undefined && prev.live?.sendId === started.sendId
        const live = own
          ? // This window's send: keep its question (it has the previews).
            { ...prev.live!, startedAt: started.startedAt }
          : {
              invocationId: null,
              startedAt: started.startedAt,
              events: started.message ? [pendingQuestion(started.message)] : [],
            }
        return {
          ...rebuildChatState(prev, prev.historyEvents, live),
          isStreaming: true,
          interrupted: false,
        }
      })
      return
    }
    case 'end': {
      stoppedRuns.delete(sessionId)
      setChat(queryClient, sessionId, (prev) => {
        // A send right after a stop may be on its way, or already accepted
        // with its `started` still to come (the stopped run's `end` can
        // arrive after the new run's 202): keep its question, still running.
        const ownNext = !!prev.live?.sendId && prev.live.startedAt === undefined
        const live = ownNext ? prev.live : null
        const next = rebuildChatState(prev, prev.historyEvents, live)
        return {
          ...next,
          // The stored history can't tell a redeploy or the time limit from
          // the user's stop (ADK stores the same abort marker for both); the
          // end's outcome can, while this window watches.
          interrupted: next.interrupted || frame.data === 'interrupted',
          // This window may already be sending the next message.
          isStreaming: pendingSends.has(sessionId) || ownNext,
          stopping: false,
        }
      })
      // Refresh session list so lastEventTime (written by agent callback) is picked up immediately.
      queryClient.invalidateQueries({ queryKey: ['sessions'] })
      return
    }
    case 'message': {
      const event = parseEvent(frame.data)
      if (!event) return
      if (stoppedRuns.has(sessionId)) {
        // The stopped run's last frames, sent before the abort reached it:
        // keep complete events for the history, show nothing new.
        if (!event.partial) {
          setChat(queryClient, sessionId, (prev) => ({
            ...prev,
            historyEvents: withEvent(prev.historyEvents, event),
          }))
        }
        return
      }
      const fresh = conn.fresh
      conn.fresh = false
      setChat(queryClient, sessionId, (prev) => {
        const historyEvents = event.partial
          ? prev.historyEvents
          : withEvent(prev.historyEvents, event)
        const live = prev.live
        const startsRun =
          fresh ||
          !live ||
          live.invocationId !== event.invocationId ||
          // The question shown before the run was named.
          live.events.some((e) => !e.invocationId)
        if (startsRun) {
          return {
            ...rebuildChatState(prev, historyEvents, {
              invocationId: event.invocationId,
              events: [...askedIn(live, historyEvents, event), event],
            }),
            isStreaming: true,
            interrupted: false,
          }
        }
        return {
          ...applyEventToState(prev, event),
          historyEvents,
          isStreaming: true,
          live: { ...live, events: [...live.events, event] },
        }
      })
      return
    }
  }
}

/** A question shown before ADK has named its run. */
function pendingQuestion(content: unknown): AdkEvent {
  return { invocationId: '', author: 'user', content } as AdkEvent
}

/**
 * The question to show at the head of a run that `event` starts: /run_sse
 * never sends it. The one shown before the run was named (this window's
 * send, or another window's `started`), now named; else ADK's stored copy,
 * if the history has it.
 */
function askedIn(
  live: ChatSessionState['live'],
  historyEvents: Array<AdkEvent>,
  event: AdkEvent,
): Array<AdkEvent> {
  const pending =
    live && !live.invocationId ? live.events.filter((e) => !e.invocationId) : []
  if (pending.length) {
    return pending.map((e) => ({ ...e, invocationId: event.invocationId }))
  }
  return historyEvents.filter(
    (e) => e.invocationId === event.invocationId && e.author === 'user',
  )
}

function parseEvent(data: string): AdkEvent | null {
  try {
    return JSON.parse(data) as AdkEvent
  } catch {
    return null
  }
}

/**
 * Adds complete events to the history once each (by id), in time order.
 * The same event can arrive stored and again from a run's replay, and a
 * run's catch-up after its end can bring an event from its middle.
 */
function withEvents(history: Array<AdkEvent>, events: Array<AdkEvent>) {
  const ids = new Set(history.map((e) => e.id))
  const added = events.filter((e) => {
    if (e.id && ids.has(e.id)) return false
    ids.add(e.id)
    return true
  })
  if (!added.length) return history
  const next = [...history, ...added]
  const time = (e: AdkEvent | undefined) => e?.timestamp ?? 0
  const sorted = next.every((e, i) => i === 0 || time(next[i - 1]) <= time(e))
  return sorted ? next : next.sort((a, b) => time(a) - time(b))
}

function withEvent(history: Array<AdkEvent>, event: AdkEvent) {
  return withEvents(history, [event])
}

/** The stop button: asks the server to stop the run. */
export async function stopRun(queryClient: QueryClient, sessionId: string) {
  setChat(queryClient, sessionId, (prev) =>
    prev.isStreaming ? { ...prev, stopping: true } : prev,
  )
  if (pendingSends.has(sessionId)) {
    // The run has no lock yet, so a cancel now would find nothing.
    pendingStops.add(sessionId)
    return
  }
  // The feed then shows the stopped message and the run's end. 404: it had
  // already ended.
  await requestCancel(queryClient, sessionId)
}

/**
 * POST .../cancel. If the stop didn't go through, the button works again.
 * If ADK hadn't stored the question yet (the stop cancelled the run's
 * setup), the question leaves the screen and its text goes back to the
 * input box, to edit and send again.
 */
async function requestCancel(queryClient: QueryClient, sessionId: string) {
  const asked = questionText(
    queryClient.getQueryData<ChatSessionState>(chatCacheKey(sessionId))?.live,
  )
  let result: CancelResult | null = null
  try {
    const response = await fetch(
      `/api/runs/${encodeURIComponent(sessionId)}/cancel`,
      { method: 'POST' },
    )
    if (response.ok) result = (await response.json()) as CancelResult
  } catch (err) {
    console.error(`Stop failed for session ${sessionId}:`, err)
  }
  if (!result) {
    setChat(queryClient, sessionId, (prev) => ({ ...prev, stopping: false }))
    return
  }
  // Stopped, as far as this window is concerned: the server still waits for
  // ADK to settle (up to a few seconds) before the run's `end`, but a send
  // meanwhile waits for that on the server instead of failing.
  stoppedRuns.set(
    sessionId,
    queryClient.getQueryData<ChatSessionState>(chatCacheKey(sessionId))?.live
      ?.startedAt,
  )
  setChat(queryClient, sessionId, (prev) => {
    const live =
      prev.live && !result.questionStored
        ? {
            ...prev.live,
            events: prev.live.events.filter((e) => e.author !== 'user'),
          }
        : prev.live
    const next = rebuildChatState(prev, prev.historyEvents, live)
    return {
      ...next,
      messages: next.messages.map((m) =>
        m.isStreaming ? { ...m, isStreaming: false } : m,
      ),
      isStreaming: false,
      stopping: false,
    }
  })
  if (!result.questionStored && asked) restoreDraft(sessionId, asked)
}

/** The text of the question at the head of `live`, as the user typed it. */
function questionText(live: ChatSessionState['live'] | undefined) {
  const question = live?.events.find((e) => e.author === 'user')
  return (question?.content?.parts ?? [])
    .map((p) => p.text)
    .filter(
      (t): t is string =>
        !!t &&
        !ARTIFACT_PLACEHOLDER.test(t.trim()) &&
        !t.startsWith(DATE_NOTE_PREFIX),
    )
    .join('\n')
}

/**
 * SaveFilesAsArtifactsPlugin inserts a standalone text part whose entire
 * content is this placeholder — the file is already shown via AttachmentPart.
 */
const ARTIFACT_PLACEHOLDER = /^\[Uploaded Artifact: ".*"\]$/

/**
 * The part sendChatMessage adds to every message it sends, so the writer
 * knows today's date (cofacts/ai#217). It is the user's own clock and time
 * zone: they are the one sitting at the computer. The part is sent to ADK but
 * never shown; applyEventToState strips it from history like the placeholder.
 */
const DATE_NOTE_PREFIX = '[SYSTEM] This message was sent at '

export function dateNotePart(now: Date = new Date()): AdkPart {
  // toString() carries the date, time and the browser's time zone, e.g.
  // "Tue Dec 08 2026 01:52:52 GMT+0800 (台北標準時間)". The note is stored with
  // its message and never changes, so the exact format does not matter.
  return { text: `${DATE_NOTE_PREFIX}${now.toString()}.` }
}

/**
 * Applies a single ADK event to the chat session state.
 * Refactored from processEventIntoCache to be pure and reusable.
 */
export function applyEventToState(
  prev: ChatSessionState,
  event: AdkEvent,
): ChatSessionState {
  if (!event.content?.parts) return prev

  // console.info('applyEventToState', event);

  // Build toolInvocations from functionCall and functionResponse parts
  const toolInvocations = { ...prev.toolInvocations }
  let lastReplyDraftId = prev.lastReplyDraftId

  for (const part of event.content.parts) {
    // Skip partial events: ADK assigns a fresh adk-<uuid> to every event via
    // populate_client_function_call_id(), so partial and complete events get
    // different IDs for the same call. Only the complete event's ID matches the
    // session history and the incoming functionResponse.
    if (part.functionCall?.id && event.partial !== true) {
      const { id, name, args } = part.functionCall
      if (id && name) {
        toolInvocations[id] = {
          ...toolInvocations[id],
          id,
          name,
          args: (args ?? {}) as ToolInvocation['args'],
          resp: toolInvocations[id]?.resp ?? null,
        } as ToolInvocation
      }
    }
    if (part.functionResponse) {
      const key = part.functionResponse.id ?? part.functionResponse.name
      if (key && toolInvocations[key]) {
        const response = (part.functionResponse.response ??
          null) as ToolInvocation['resp']
        toolInvocations[key] = {
          ...toolInvocations[key],
          resp: response,
        } as ToolInvocation
        // Only pop the drawer for a SUCCESSFUL proposal: draft_factcheck_response
        // is re-callable (cofacts/ai#117), so a gate-rejected call (missing
        // sources, unconfirmed claims, etc.) must not overwrite a prior good
        // draft as "the" one auto-shown when the turn ends.
        if (
          toolInvocations[key].name === 'draft_factcheck_response' &&
          (response as { success?: boolean } | null)?.success === true
        ) {
          lastReplyDraftId = key
        }
      }
    }
  }

  // Exclude function response parts from chat messages
  const eventParts = event.content.parts.filter((p) => !p.functionResponse)

  if (event.content.role === 'user') {
    // Strip artifact placeholder parts inserted by SaveFilesAsArtifactsPlugin —
    // the file is already present as a fileData part rendered by AttachmentPart —
    // and the date part sendChatMessage adds for the writer.
    const userParts = eventParts.filter(
      (p) =>
        !p.text ||
        !(
          ARTIFACT_PLACEHOLDER.test(p.text.trim()) ||
          p.text.startsWith(DATE_NOTE_PREFIX)
        ),
    )

    // Don't insert user message if it's just function responses / placeholders
    if (userParts.length === 0)
      return { ...prev, toolInvocations, lastReplyDraftId }

    // event is user message, just append message
    return {
      ...prev,
      toolInvocations,
      lastReplyDraftId,
      sentDraftEdits: recordSentDraftEdits(prev.sentDraftEdits, userParts),
      messages: [
        ...prev.messages,
        {
          id: positionalId(prev.messages),
          role: 'user',
          author: event.author || 'user',
          parts: [...userParts],
          timestamp: new Date(),
        },
      ],
    }
  }

  let messages = prev.messages

  // Agent parts (text & tool calls)
  if (event.content.role === 'model') {
    const last = messages[messages.length - 1]
    const isLastStillStreaming =
      last?.role === 'model' &&
      last.isStreaming &&
      (last.author || 'writer') === (event.author || 'writer')

    if (!isLastStillStreaming) {
      messages = [
        ...messages,
        {
          id: positionalId(messages),
          role: 'model',
          author: event.author || 'writer',
          // Partial events carry ephemeral adk-<uuid> IDs; exclude functionCall parts and
          // wait for the canonical IDs from the complete event (handled in else-if branch).
          // Complete events (including history replay) already have canonical IDs — include all.
          parts:
            event.partial === true
              ? eventParts.filter((p) => !p.functionCall)
              : eventParts,
          isStreaming: event.partial === true,
          timestamp: new Date(),
          langfuseTraceId: event.customMetadata?.['langfuse_trace_id'] as
            | string
            | undefined,
        },
      ]
    } else if (!event.partial) {
      // Last event still streaming but not this event, mark last event as not streaming.
      // ADK marks the end of streaming by setting `partial: false` with a full message.
      // The streaming content was appended to the last message in previous iterations.
      // We also append any functionCall parts now: we skipped them during partial events
      // so that only the canonical adk-<uuid> IDs (from this complete event) are used.
      const canonicalFCParts = eventParts.filter((p) => p.functionCall)
      const updatedParts = [...(last.parts ?? []), ...canonicalFCParts]

      messages = [
        ...messages.slice(0, -1),
        {
          ...last,
          parts: updatedParts,
          isStreaming: false,
        },
      ]
    } else {
      // Last event is still streaming and this event still streaming, append to it
      const updatedParts = [...(last.parts || [])]

      for (const part of eventParts) {
        if (!part.text) {
          if (part.functionCall) continue // ephemeral ID; canonical version added on complete event
          updatedParts.push({ ...part })
          continue
        }

        // If last part is not a text part, push the text part as a new part
        const lastPart = updatedParts[updatedParts.length - 1]
        if (lastPart?.text === undefined) {
          updatedParts.push({ ...part })
          continue
        }

        // Append the text part to the last text part
        updatedParts[updatedParts.length - 1] = {
          ...lastPart,
          text: lastPart.text + part.text,
        }
      }

      messages = [
        ...messages.slice(0, -1),
        {
          ...last,
          parts: updatedParts,
          isStreaming: true,
        },
      ]
    }
  }

  return { ...prev, messages, toolInvocations, lastReplyDraftId }
}
