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
}

/** `event: started`: a run began; sent before ADK's first frame. */
export interface StartedPayload {
  /** The question as sent, minus attachment bytes (names and types stay). */
  message: AdkContent
  /** When RunBus started the run, in epoch seconds (ADK's timestamp unit). */
  startedAt: number
  sendId?: string
}

/** `event: synced`: the replay is done; live frames follow. */
export interface SyncedPayload {
  running: boolean
}

/** `event: end` data: how the run finished. */
export type RunEnd = 'completed' | 'cancelled' | 'interrupted'

/**
 * POST /api/runs/:sid/cancel's 202 body. `questionStored: false`: ADK had
 * not stored the run's question when the stop came (the stop cancelled its
 * setup), so the window gives the text back to the user to send again.
 */
export interface CancelResult {
  questionStored: boolean
}
