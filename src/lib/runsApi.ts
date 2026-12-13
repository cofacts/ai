/**
 * The contract between the browser and the BFF's /api/runs/* routes, beyond
 * what ADK's own schema covers. History and run frames carry ADK events
 * (`AdkEvent`, generated from ADK's OpenAPI); everything here is ours.
 *
 * Shared by src/lib/chatCache.ts (reader) and src/server/runs/* (writer), so
 * renaming a field on one side fails tsc on the other.
 */
import type { AdkContent, AdkRunPayload } from '@/lib/adk'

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
