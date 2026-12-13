import { handleAuthExpired } from './authExpired'
import { sseFrames } from './sse'
import {
  ARTIFACT_PLACEHOLDER,
  UPLOAD_FILENAME_PREFIX,
  stripUploadPrefix,
} from './adk'
import { applyRewinds } from './rewinds'
import { PENDING_IDS_KEY, isUploadedRef, runInvocationId } from './runsApi'
import type { SseFrame } from './sse'
import type { QueryClient } from '@tanstack/react-query'
import type { AdkEvent, AdkPart, ChatMessage, ToolInvocation } from './adk'
import type {
  Attachment,
  PendingItem,
  StartRequest,
  StartResponse,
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
  /**
   * Messages sent while a run went, waiting for it to take them in, oldest
   * first. The server's `pending` frames replace the list.
   */
  pending: Array<PendingItem>
  /**
   * Messages this window is sending while a run goes, whose files are still
   * being uploaded (the server's `pending` item replaces each one).
   */
  uploading: Array<UploadingItem>
  /** One-off message shown above the input. */
  notice: string | null
  /**
   * The last turn ended without an answer and was not stopped by the user,
   * and nothing runs now. Never true while isStreaming.
   */
  interrupted: boolean
}

/** A message of this window on its way into the queue, files and all. */
export interface UploadingItem {
  id: string
  text: string
  attachments: Array<Attachment>
}

export const INITIAL_CHAT_STATE: ChatSessionState = {
  messages: [],
  isStreaming: false,
  error: null,
  toolInvocations: {},
  lastReplyDraftId: null,
  historyEvents: [],
  live: null,
  pending: [],
  uploading: [],
  notice: null,
  interrupted: false,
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
/**
 * Counts `pending` frames per session. A queued send adds its message
 * optimistically only if no snapshot came meanwhile: a snapshot is
 * authoritative, and the message may already be gone from it (taken in).
 */
const pendingSeq = new Map<string, number>()
const seqOf = (sessionId: string) => pendingSeq.get(sessionId) ?? 0

/** Stop pressed during a send in flight; carried out once the run starts. */
const pendingStops = new Set<string>()

// Messages are only ever appended or have their last entry updated, so a
// message's position is a stable id: recomputing the screen from events
// (when a stream attaches) gives every message the same key it had, and
// React keeps the rendered messages instead of remounting them.
const positionalId = (messages: Array<ChatMessage>) => `msg-${messages.length}`

/** Shown while the server can't run chats (Redis or ADK down, a redeploy). */
export const UNAVAILABLE_MESSAGE = '聊天服務暫時無法使用，請稍後再試。'

/** An edit whose message the server doesn't find (e.g. rewound in another window). */
export const EDIT_NOT_FOUND_MESSAGE =
  '找不到要修改的訊息，對話可能已在其他視窗變動，請重新整理後再試。'

/** An edit that could not stop the running reply in time. */
export const EDIT_STOP_TIMEOUT_MESSAGE = '無法停止正在進行的回覆，請稍後再試。'

/** The server refused a file reference: it isn't one of the session's files. */
export const ATTACHMENT_REJECTED_MESSAGE =
  '附件無法使用，請移除後重新附加檔案。'

/** Withdrawing a queued message that the run has already taken in. */
export const PENDING_SENT_NOTICE = '這則訊息已送給 AI，如需修改請使用編輯。'

/** Shown when an edit lost a race for the session. */
export const BUSY_NOTICE =
  '這個對話正在進行中，你的訊息還沒送出，等它完成後再送一次。'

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

/**
 * The parts for a message's attachments: a new file as inline data (base64),
 * an uploaded one as the reference and placeholder ADK would have made, so
 * nothing is uploaded twice.
 */
async function attachmentParts(
  attachments: Array<Attachment>,
): Promise<Array<AdkPart>> {
  const parts = await Promise.all(
    attachments.map(async (a): Promise<Array<AdkPart>> => {
      if (!isUploadedRef(a)) return [await fileToInlineDataPart(a)]
      return [
        { text: `[Uploaded Artifact: "${a.name}"]` },
        {
          fileData: {
            fileUri: a.fileUri,
            mimeType: a.mimeType,
            displayName: a.name,
          },
        },
      ]
    }),
  )
  return parts.flat()
}

/**
 * The files this window sent with each queued message, by session and
 * pending id: taking the message back puts these (with their previews) in
 * the input instead of references. Forgotten once the message leaves the queue.
 */
const ownFiles = new Map<string, Array<File>>()
const ownKey = (sessionId: string, id: string) => `${sessionId}\u0000${id}`
export const ownFilesOf = (sessionId: string, id: string) =>
  ownFiles.get(ownKey(sessionId, id))

function forgetOwnFiles(sessionId: string, ids: Iterable<string>) {
  for (const id of ids) ownFiles.delete(ownKey(sessionId, id))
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
      return next.interrupted && next.isStreaming
        ? { ...next, interrupted: false }
        : next
    },
  )
}

const STAND_IN_KEY = 'cofacts_rewind_stand_in'

/**
 * A rewind marker made here, for a rewind that ADK has not stored yet (an
 * edit's marker is stored inside the run it starts, and only reaches the
 * windows when that run ends). It has an empty `id` and invocation, so it never
 * counts as a stored event; it sits after everything stored so far.
 */
function standInMarker(
  history: Array<AdkEvent>,
  rewindBeforeInvocationId: string,
): AdkEvent {
  const timestamp = history.reduce(
    (max, e) => Math.max(max, e.timestamp ?? 0),
    0,
  )
  return {
    id: '',
    invocationId: '',
    author: 'user',
    timestamp,
    actions: { rewindBeforeInvocationId },
    customMetadata: { [STAND_IN_KEY]: true },
  } as AdkEvent
}

const isStandIn = (e: AdkEvent) => e.customMetadata?.[STAND_IN_KEY] === true

/**
 * The history with a stand-in marker for the rewind, unless the history
 * already rewinds there (a stand-in, or the real marker ADK stored).
 */
function withStandIn(history: Array<AdkEvent>, invocationId: string) {
  if (
    history.some((e) => e.actions?.rewindBeforeInvocationId === invocationId)
  ) {
    return history
  }
  return [...history, standInMarker(history, invocationId)]
}

function withoutStandIn(history: Array<AdkEvent>, invocationId?: string) {
  if (!invocationId) return history
  const next = history.filter(
    (e) =>
      !(isStandIn(e) && e.actions?.rewindBeforeInvocationId === invocationId),
  )
  return next.length === history.length ? history : next
}

/** The id of the last stored event: where a reconnecting feed resumes. */
function lastStoredId(history: Array<AdkEvent>) {
  for (let i = history.length - 1; i >= 0; i--) {
    const e = history[i] as AdkEvent
    if (e.id && !isStandIn(e)) return e.id
  }
  return undefined
}

/**
 * Recomputes the screen: the history (minus what rewinds dropped) without
 * the live run's invocation, then the live run's events.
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
    pending: prev.pending,
    uploading: prev.uploading,
    notice: prev.notice,
  }
  const liveId = live?.invocationId
  const liveSince = liveId ? undefined : live?.startedAt
  for (const event of applyRewinds(historyEvents)) {
    // A message injected into the run is part of it.
    if (liveId && runInvocationId(event) === liveId) continue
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
export function isTurnInterrupted(stored: Array<AdkEvent>): boolean {
  const events = applyRewinds(stored)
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
  files: Array<Attachment> = [],
): Promise<boolean> {
  const state = queryClient.getQueryData<ChatSessionState>(
    chatCacheKey(sessionId),
  )
  // A run is going: the message, files too, waits for it.
  if (state?.isStreaming && (text || files.length > 0)) {
    return trackSend(sessionId, async () => {
      try {
        return await queueMessage(queryClient, sessionId, text, files)
      } finally {
        // The run's `end` may have come while the request was out (it keeps
        // the screen streaming for a send in flight); a run that goes on
        // shows itself with its `started` frame.
        setChat(queryClient, sessionId, (prev) =>
          prev.isStreaming && prev.live === null
            ? { ...prev, isStreaming: false }
            : prev,
        )
      }
    })
  }
  return trackSend(sessionId, () =>
    buildAndSend(queryClient, sessionId, text, files),
  )
}

/**
 * Sends a message while a run is going. The server queues it (`pending`
 * frames show the queue), or starts a run if the session turned out to be
 * idle (the feed then shows it).
 */
async function queueMessage(
  queryClient: QueryClient,
  sessionId: string,
  text: string,
  attachments: Array<Attachment>,
): Promise<boolean> {
  // Files take a while to upload: show the message as uploading meanwhile.
  const uploadingId = attachments.length > 0 ? crypto.randomUUID() : null
  if (uploadingId) {
    setChat(queryClient, sessionId, (prev) => ({
      ...prev,
      error: null,
      uploading: [...prev.uploading, { id: uploadingId, text, attachments }],
    }))
  }
  const stopUploading = () => {
    if (!uploadingId) return
    setChat(queryClient, sessionId, (prev) => ({
      ...prev,
      uploading: prev.uploading.filter((u) => u.id !== uploadingId),
    }))
  }
  const seq = seqOf(sessionId)
  const fail = (message: string | null, notice?: string) => {
    setChat(queryClient, sessionId, (prev) => ({
      ...prev,
      uploading: prev.uploading.filter((u) => u.id !== uploadingId),
      error: message,
      notice: notice ?? prev.notice,
    }))
    return false
  }
  let parts: Array<AdkPart>
  let response: Response
  try {
    parts = [
      ...(text ? [{ text }] : []),
      ...(await attachmentParts(attachments)),
      dateNotePart(),
    ]
    response = await postStart(sessionId, { role: 'user', parts })
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Unknown error')
  }
  if (response.status === 401) {
    stopUploading()
    handleAuthExpired()
    return true
  }
  if (!response.ok) {
    return response.status === 409
      ? fail(null, BUSY_NOTICE)
      : fail(
          response.status === 503
            ? UNAVAILABLE_MESSAGE
            : response.status === 400
              ? ATTACHMENT_REJECTED_MESSAGE
              : `ADK request failed: HTTP ${response.status}`,
        )
  }
  const body = (await response
    .json()
    .catch(() => null)) as Partial<StartResponse> | null
  if (body?.queued && body.pendingId) {
    const files = attachments.filter((a): a is File => !isUploadedRef(a))
    // Only a snapshot that still has the message may forget these.
    if (files.length > 0) ownFiles.set(ownKey(sessionId, body.pendingId), files)
    addOptimisticPending(queryClient, sessionId, seq, body.pendingId, parts)
  }
  stopUploading()
  return true
}

function postStart(
  sessionId: string,
  newMessage: StartRequest['newMessage'],
  extra: Partial<StartRequest> = {},
) {
  return fetch(`/api/runs/${encodeURIComponent(sessionId)}/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      newMessage,
      sendId: crypto.randomUUID(),
      ...extra,
    } satisfies StartRequest),
  })
}

/** Shows a queued message at once, unless a snapshot has come since `seq`. */
function addOptimisticPending(
  queryClient: QueryClient,
  sessionId: string,
  seq: number,
  id: string,
  parts: Array<AdkPart>,
) {
  if (seqOf(sessionId) !== seq) return
  setChat(queryClient, sessionId, (prev) =>
    prev.pending.some((p) => p.id === id)
      ? prev
      : {
          ...prev,
          pending: [
            ...prev.pending,
            { id, parts, createdAt: Date.now() / 1000 },
          ],
        },
  )
}

/** A queued message taken back: its text, and its files for the input. */
export interface WithdrawnMessage {
  text: string
  attachments: Array<Attachment>
}

/**
 * The files of a queued message, for the input: the `File`s this window
 * sent (with previews) when it still has them, otherwise references to the
 * uploaded artifacts. (A file kept inline, in local development, is turned
 * back into a File.)
 */
export function pendingAttachments(
  sessionId: string,
  item: PendingItem,
): Array<Attachment> {
  const own = ownFilesOf(sessionId, item.id)
  if (own) return own
  const out: Array<Attachment> = []
  for (const part of item.parts) {
    const ref = part.fileData
    if (ref?.fileUri) {
      out.push({
        kind: 'uploaded',
        name: ref.displayName || ref.fileUri.split('/').slice(-2)[0] || '',
        mimeType: ref.mimeType || 'application/octet-stream',
        fileUri: ref.fileUri,
      })
    } else if (part.inlineData?.data) {
      const { data, mimeType, displayName } = part.inlineData
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      out.push(
        new File([bytes], stripUploadPrefix(displayName || 'attachment'), {
          type: mimeType ?? '',
        }),
      )
    }
  }
  return out
}

/** What a queued message says, for putting it back into the input. */
export function pendingText(item: PendingItem) {
  return item.parts
    .map((p) => p.text)
    .filter(
      (t): t is string =>
        !!t &&
        !t.startsWith(DATE_NOTE_PREFIX) &&
        !ARTIFACT_PLACEHOLDER.test(t.trim()),
    )
    .join('\n\n')
}

/**
 * Takes a queued message back before the run takes it in. Resolves to its
 * text and files, or null when it can't be taken back: the run already has it (the
 * notice says so) or the request failed (the error says so).
 */
export async function withdrawPending(
  queryClient: QueryClient,
  sessionId: string,
  id: string,
): Promise<WithdrawnMessage | null> {
  const state = queryClient.getQueryData<ChatSessionState>(
    chatCacheKey(sessionId),
  )
  const item = state?.pending.find((p) => p.id === id)
  const without = (prev: ChatSessionState) => ({
    ...prev,
    pending: prev.pending.filter((p) => p.id !== id),
  })
  let response: Response
  try {
    response = await fetch(
      `/api/runs/${encodeURIComponent(sessionId)}/pending/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    )
  } catch (err) {
    setChat(queryClient, sessionId, (prev) => ({
      ...prev,
      error: err instanceof Error ? err.message : 'Unknown error',
    }))
    return null
  }
  if (response.status === 401) {
    handleAuthExpired()
    return null
  }
  if (response.status === 404) {
    // Sent already; its snapshot (or the message itself) is on its way.
    setChat(queryClient, sessionId, (prev) => ({
      ...without(prev),
      notice: PENDING_SENT_NOTICE,
    }))
    return null
  }
  if (!response.ok) {
    setChat(queryClient, sessionId, (prev) => ({
      ...prev,
      error:
        response.status === 503
          ? UNAVAILABLE_MESSAGE
          : `ADK request failed: HTTP ${response.status}`,
    }))
    return null
  }
  setChat(queryClient, sessionId, without)
  const result = item
    ? {
        text: pendingText(item),
        attachments: pendingAttachments(sessionId, item),
      }
    : { text: '', attachments: [] }
  forgetOwnFiles(sessionId, [id])
  return result
}

async function buildAndSend(
  queryClient: QueryClient,
  sessionId: string,
  text: string,
  files: Array<Attachment>,
): Promise<boolean> {
  // Before any async work, so that components mounting during file reading
  // (e.g. after navigate()) don't see isStreaming:false and trigger other
  // state changes like markSessionOpened.
  beginSend(queryClient, sessionId)

  // Build the message parts: text first (when present), then one inline-data
  // part per attachment.
  const parts: Array<AdkPart> = []
  if (text) parts.push({ text })
  if (files.length > 0) {
    try {
      parts.push(...(await attachmentParts(files)))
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
  }))
}

/** Marks a send in flight until `send` has attached (or failed). */
async function trackSend<T>(sessionId: string, send: () => Promise<T>) {
  pendingSends.add(sessionId)
  try {
    return await send()
  } finally {
    pendingSends.delete(sessionId)
    pendingStops.delete(sessionId)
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
  const lastUser = applyRewinds(state?.historyEvents ?? [])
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
  void trackSend(sessionId, () => sendParts(queryClient, sessionId, parts))
}

/**
 * Replaces a sent message: the session rewinds to before it, and the run
 * starts again from the new text. Its attachments stay as they were (the
 * server copies them from ADK's stored message), and a run in progress is
 * stopped. The messages after it disappear at once, and come back if the
 * edit isn't accepted.
 *
 * Resolves to false when nothing was sent; the caller gives the text back.
 */
export function editAndRewind(
  queryClient: QueryClient,
  sessionId: string,
  eventId: string,
  text: string,
): Promise<boolean> {
  const state = queryClient.getQueryData<ChatSessionState>(
    chatCacheKey(sessionId),
  )
  const edited = applyRewinds(state?.historyEvents ?? []).find(
    (e) => e.id === eventId && e.author === 'user' && e.invocationId,
  )
  if (!edited?.invocationId || !text.trim()) return Promise.resolve(false)
  const invocationId = edited.invocationId
  // What the screen shows of the message: the new text, the same files.
  const shown = [
    { text: text.trim() },
    ...(edited.content?.parts ?? []).filter((p) => p.fileData),
  ]
  beginSend(queryClient, sessionId)
  return trackSend(sessionId, () =>
    sendParts(queryClient, sessionId, [{ text: text.trim() }], {
      eventId,
      invocationId,
      shown,
    }),
  )
}

async function sendParts(
  queryClient: QueryClient,
  sessionId: string,
  parts: Array<AdkPart>,
  edit?: { eventId: string; invocationId: string; shown: Array<AdkPart> },
): Promise<boolean> {
  // The date goes to ADK only (#217); applyEventToState hides it on screen.
  const newMessage = { role: 'user', parts: [...parts, dateNotePart()] }
  // Comes back in the run's `started` frame, so this window can tell its
  // own run from one another window started at the same moment.
  const sendId = crypto.randomUUID()

  // Shown right away; ADK's stored copy replaces it when the run ends.
  const optimistic = pendingQuestion(
    edit ? { role: 'user', parts: edit.shown } : newMessage,
  )
  // What the screen showed before: put back if this send starts nothing.
  let before: ChatSessionState['live'] = null
  setChat(queryClient, sessionId, (prev) => {
    before = prev.live
    const live = { invocationId: null, sendId, events: [optimistic] }
    if (edit) {
      // The messages from the edited one on go; the run being stopped goes
      // with them (its feed events no longer show).
      return rebuildChatState(
        prev,
        withStandIn(prev.historyEvents, edit.invocationId),
        live,
      )
    }
    return { ...applyEventToState(prev, optimistic), live }
  })
  const standIn = edit?.invocationId
  const seq = seqOf(sessionId)

  let response: Response
  try {
    response = await postStart(sessionId, newMessage, {
      sendId,
      ...(edit ? { rewindTo: edit.eventId } : {}),
    })
  } catch (err) {
    // Nothing started: show the error and give the draft back.
    failSend(queryClient, sessionId, sendId, before, err, standIn)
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
      standIn,
    )
    return true
  }

  if (response.status === 409) {
    // Another window's run holds the session; the feed shows it. Hand the
    // user's draft back.
    setChat(queryClient, sessionId, (prev) => {
      const live = prev.live?.sendId === sendId ? before : prev.live
      return {
        ...rebuildChatState(
          prev,
          withoutStandIn(prev.historyEvents, standIn),
          live,
        ),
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
    let message =
      response.status === 503
        ? UNAVAILABLE_MESSAGE
        : `ADK request failed: HTTP ${response.status}`
    if (edit && response.status === 404) message = EDIT_NOT_FOUND_MESSAGE
    if (edit && response.status === 503) {
      const body = (await response.json().catch(() => null)) as {
        detail?: { reason?: string }
      } | null
      if (body?.detail?.reason === 'stop_timeout') {
        message = EDIT_STOP_TIMEOUT_MESSAGE
      }
    }
    failSend(
      queryClient,
      sessionId,
      sendId,
      before,
      new Error(message),
      standIn,
    )
    return false
  }

  const body = (await response
    .json()
    .catch(() => null)) as Partial<StartResponse> | null
  if (body?.queued && body.pendingId) {
    // Another window's run held the session: the message waits for it. Show
    // what the screen showed before this send, plus the queued message.
    setChat(queryClient, sessionId, (prev) => {
      const live = prev.live?.sendId === sendId ? before : prev.live
      return {
        ...rebuildChatState(
          prev,
          withoutStandIn(prev.historyEvents, standIn),
          live,
        ),
        isStreaming: live !== null,
      }
    })
    addOptimisticPending(
      queryClient,
      sessionId,
      seq,
      body.pendingId,
      newMessage.parts,
    )
    return true
  }

  // The run's `started` frame, then its events, come on the feed.
  if (pendingStops.has(sessionId)) void requestCancel(sessionId)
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
  /** An edit's local stand-in marker to take away again. */
  standIn?: string,
) {
  console.error(`Run error for session ${sessionId}:`, err)
  const message = err instanceof Error ? err.message : 'Unknown error'
  setChat(queryClient, sessionId, (prev) => {
    const history = withoutStandIn(prev.historyEvents, standIn)
    if (prev.live?.sendId !== sendId) {
      return history === prev.historyEvents
        ? { ...prev, error: message }
        : { ...rebuildChatState(prev, history, prev.live), error: message }
    }
    return {
      ...rebuildChatState(prev, history, before),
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
    const since = state ? lastStoredId(state.historyEvents) : undefined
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
    case 'pending': {
      let pending: Array<PendingItem>
      try {
        pending = JSON.parse(frame.data) as Array<PendingItem>
      } catch {
        return
      }
      pendingSeq.set(sessionId, seqOf(sessionId) + 1)
      setChat(queryClient, sessionId, (prev) => {
        const kept = new Set(pending.map((p) => p.id))
        forgetOwnFiles(
          sessionId,
          prev.pending.filter((p) => !kept.has(p.id)).map((p) => p.id),
        )
        return { ...prev, pending }
      })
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
      setChat(queryClient, sessionId, (prev) => {
        const own =
          started.sendId !== undefined && prev.live?.sendId === started.sendId
        const live = own
          ? // This window's send: keep its question (it has the previews),
            // unless the run took waiting messages along with it.
            {
              ...prev.live!,
              startedAt: started.startedAt,
              events:
                started.message &&
                shownTexts(started.message) > shownTexts(prev.live!.events[0])
                  ? [pendingQuestion(started.message)]
                  : prev.live!.events,
            }
          : {
              invocationId: null,
              startedAt: started.startedAt,
              events: started.message ? [pendingQuestion(started.message)] : [],
            }
        // An edit's run rewinds the session; ADK's marker comes at its end.
        const history = started.rewindBeforeInvocationId
          ? withStandIn(prev.historyEvents, started.rewindBeforeInvocationId)
          : prev.historyEvents
        return {
          ...rebuildChatState(prev, history, live),
          isStreaming: true,
          interrupted: false,
        }
      })
      return
    }
    case 'end': {
      setChat(queryClient, sessionId, (prev) => {
        const next = rebuildChatState(prev, prev.historyEvents, null)
        return {
          ...next,
          // The stored history can't tell a redeploy or the time limit from
          // the user's stop (ADK stores the same abort marker for both); the
          // end's outcome can, while this window watches.
          interrupted: next.interrupted || frame.data === 'interrupted',
          // This window may already be sending the next message.
          isStreaming: pendingSends.has(sessionId),
        }
      })
      // Refresh session list so lastEventTime (written by agent callback) is picked up immediately.
      queryClient.invalidateQueries({ queryKey: ['sessions'] })
      return
    }
    case 'message': {
      const event = parseEvent(frame.data)
      if (!event) return
      const fresh = conn.fresh
      conn.fresh = false
      setChat(queryClient, sessionId, (prev) => {
        const historyEvents = event.partial
          ? prev.historyEvents
          : withEvent(prev.historyEvents, event)
        // The message was taken in: it no longer waits.
        const taken = event.customMetadata?.[PENDING_IDS_KEY]
        const pending = Array.isArray(taken)
          ? prev.pending.filter((p) => !taken.includes(p.id))
          : prev.pending
        if (Array.isArray(taken))
          forgetOwnFiles(sessionId, taken as Array<string>)
        const live = prev.live
        // A message injected into a run has an invocation id of its own and
        // names the run's.
        const runId = runInvocationId(event)
        const startsRun =
          fresh ||
          !live ||
          live.invocationId !== runId ||
          // The question shown before the run was named.
          live.events.some((e) => !e.invocationId)
        if (startsRun) {
          return {
            ...rebuildChatState({ ...prev, pending }, historyEvents, {
              invocationId: runId ?? '',
              events: [...askedIn(live, historyEvents, runId), event],
            }),
            isStreaming: true,
            interrupted: false,
          }
        }
        const at = event.partial ? -1 : lateIndex(live.events, event)
        if (at >= 0) {
          // The injected message can arrive before the events just before it
          // (the run's frames are written in batches): keep time order.
          const events = [...live.events]
          events.splice(at, 0, event)
          return {
            ...rebuildChatState({ ...prev, pending }, historyEvents, {
              ...live,
              events,
            }),
            isStreaming: true,
          }
        }
        return {
          ...applyEventToState(prev, event),
          historyEvents,
          pending,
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
  runId: string | undefined,
): Array<AdkEvent> {
  const pending =
    live && !live.invocationId ? live.events.filter((e) => !e.invocationId) : []
  if (pending.length) {
    return pending.map((e) => ({ ...e, invocationId: runId ?? '' }))
  }
  return historyEvents.filter(
    (e) => e.invocationId === runId && e.author === 'user',
  )
}

/**
 * Where a complete event that arrived after a later one belongs in the
 * run's events, or -1 when it is the newest (the usual case). It goes before
 * the first complete event with a later timestamp.
 */
function lateIndex(events: Array<AdkEvent>, event: AdkEvent) {
  const t = event.timestamp
  if (t === undefined) return -1
  let last: AdkEvent | undefined
  for (let i = events.length - 1; i >= 0 && !last; i--) {
    const e = events[i] as AdkEvent
    if (!e.partial && e.timestamp !== undefined) last = e
  }
  if (last?.timestamp === undefined || last.timestamp <= t) return -1
  return events.findIndex(
    (e) => !e.partial && e.timestamp !== undefined && e.timestamp > t,
  )
}

/** How many of a message's parts are text the user wrote. */
function shownTexts(message: unknown): number {
  const parts = (message as { parts?: Array<AdkPart> } | undefined)?.parts
  const ownParts =
    parts ?? (message as AdkEvent | undefined)?.content?.parts ?? []
  return ownParts.filter(
    (p) =>
      !!p.text &&
      !p.text.startsWith(DATE_NOTE_PREFIX) &&
      !ARTIFACT_PLACEHOLDER.test(p.text.trim()),
  ).length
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
  // ADK's own marker replaces the stand-in made for the same rewind.
  const rewound = new Set(
    added.map((e) => e.actions?.rewindBeforeInvocationId).filter(Boolean),
  )
  const base = rewound.size
    ? history.filter(
        (e) =>
          !(
            isStandIn(e) &&
            rewound.has(e.actions?.rewindBeforeInvocationId ?? undefined)
          ),
      )
    : history
  const next = [...base, ...added]
  const time = (e: AdkEvent | undefined) => e?.timestamp ?? 0
  const sorted = next.every((e, i) => i === 0 || time(next[i - 1]) <= time(e))
  return sorted ? next : next.sort((a, b) => time(a) - time(b))
}

function withEvent(history: Array<AdkEvent>, event: AdkEvent) {
  return withEvents(history, [event])
}

/** The stop button: asks the server to stop the run. */
export async function stopRun(sessionId: string) {
  if (pendingSends.has(sessionId)) {
    // The run has no lock yet, so a cancel now would find nothing.
    pendingStops.add(sessionId)
    return
  }
  // The feed then shows the stopped message and the run's end. 404: it had
  // already ended.
  await requestCancel(sessionId)
}

function requestCancel(sessionId: string) {
  return fetch(`/api/runs/${encodeURIComponent(sessionId)}/cancel`, {
    method: 'POST',
  })
}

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
      messages: [
        ...prev.messages,
        {
          id: positionalId(prev.messages),
          role: 'user',
          author: event.author || 'user',
          parts: [...userParts],
          timestamp: new Date(),
          eventId: event.id || undefined,
          invocationId: event.invocationId || undefined,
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
