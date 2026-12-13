/**
 * The contract between the browser and the BFF's /api/runs/* routes, beyond
 * what ADK's own schema covers. History and run frames carry ADK events
 * (`AdkEvent`, generated from ADK's OpenAPI); everything here is ours.
 *
 * Shared by src/lib/chatCache.ts (reader) and src/server/runs/* (writer), so
 * renaming a field on one side fails tsc on the other.
 */
import type { AdkContent, AdkEvent, AdkPart, AdkRunPayload } from '@/lib/adk'

/** POST /api/runs/:sessionId/start */
export interface StartRequest {
  newMessage: NonNullable<AdkRunPayload['newMessage']>
  /** Picked by the sending window, so it recognises its own `started`. */
  sendId: string
  /**
   * Editing a sent message: the id of the stored user event being edited.
   * The session is rewound to before that event's invocation (ADK's rewind)
   * and the run starts from there. `newMessage` then carries only the new
   * text; the BFF adds the edited event's attachments itself, from ADK's
   * stored copy. A run in progress is stopped first.
   */
  rewindTo?: string
}

/**
 * The `/run_sse` customMetadata key that asks ADK's RewindOnMessagePlugin
 * (adk/cofacts_ai/rewind_plugin.py) to rewind before the run's message is
 * stored. Its value is the invocation id to rewind before.
 */
export const REWIND_METADATA_KEY = 'cofacts_rewind_before_invocation_id'

/**
 * `customMetadata` keys of the event the ADK plugin injects (a message sent
 * while a run went: adk/cofacts_ai/pending_messages_plugin.py). The injected event has
 * an invocation id of its own; this key names the run it was injected into.
 */
export const RUN_INVOCATION_KEY = 'cofacts_run_invocation_id'
/** On an injected event: the ids of the pending items it carries. */
export const PENDING_IDS_KEY = 'cofacts_pending_ids'

/** The id of the run an event belongs to (an injected event joins its run). */
export function runInvocationId(event: AdkEvent): string | undefined {
  const injected = event.customMetadata?.[RUN_INVOCATION_KEY]
  return typeof injected === 'string' && injected
    ? injected
    : event.invocationId
}

/**
 * A message sent while a run went, waiting for the run to take it in
 * (`event: pending` frames carry the whole list). Text parts and `fileData`
 * references to uploaded artifacts (with their `[Uploaded Artifact: ...]`
 * placeholder text); never base64, except in local development where ADK's
 * in-memory artifact service gives no URI the model can read.
 */
export interface PendingItem {
  id: string
  parts: Array<AdkPart>
  /** Epoch seconds. */
  createdAt: number
}

/**
 * A file already saved as an artifact of the session, waiting in the input
 * to be sent as a `fileData` reference (taken back from a queued message in
 * another window, or after a reload). `name` is the artifact's name, with the
 * upload prefix.
 */
export interface UploadedRef {
  kind: 'uploaded'
  name: string
  mimeType: string
  fileUri: string
}

/** What the input holds as an attachment: a new file, or an uploaded one. */
export type Attachment = File | UploadedRef

export const isUploadedRef = (a: Attachment): a is UploadedRef =>
  !(a instanceof File)

/**
 * Answer of POST /api/runs/:sessionId/start (202): the run started, or the
 * message was queued behind the session's run. 409 `{detail: {reason:
 * 'busy'}}` remains only for an edit that lost a race for the session.
 */
export type StartResponse =
  | { queued: false }
  | { queued: true; pendingId: string }

/** `event: started`: a run began; sent before ADK's first frame. */
export interface StartedPayload {
  /** The question as sent, minus attachment bytes (names and types stay). */
  message: AdkContent
  /** When RunBus started the run, in epoch seconds (ADK's timestamp unit). */
  startedAt: number
  sendId?: string
  /**
   * Set when this run rewinds the session first (an edited message). ADK
   * writes its rewind marker inside the run, so /run_sse never sends it;
   * windows add a stand-in marker for this invocation id until the stored
   * one arrives.
   */
  rewindBeforeInvocationId?: string
}

/** `event: synced`: the replay is done; live frames follow. */
export interface SyncedPayload {
  running: boolean
}

/** `event: end` data: how the run finished. */
export type RunEnd = 'completed' | 'cancelled' | 'interrupted'
