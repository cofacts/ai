/**
 * What RunBus needs from ADK; injected, so tests can fake ADK. Events use
 * the types generated from ADK's OpenAPI schema (src/lib/adk-types.d.ts).
 */
import type { AdkEvent } from '@/lib/adk'

export type { AdkEvent }

/**
 * /run_sse's last frame when the agent raised: ADK's api_server sends it
 * instead of an event, then ends the stream normally. Not in ADK's OpenAPI
 * schema, so it is typed here.
 */
export interface RunSseError {
  error: string
}

/** One `data:` payload of /run_sse. */
export type RunSseFrame = AdkEvent | RunSseError

export interface AdkAccess {
  /** Opens ADK's /run_sse for a new message. */
  runSse: (args: {
    userId: string
    sessionId: string
    newMessage: unknown
    /** ADK's `customMetadata` of the run request (the rewind key). */
    customMetadata?: Record<string, unknown>
    token: string | undefined
    signal: AbortSignal
  }) => Promise<Response>
  /** The session's stored events (null when the session doesn't exist). */
  sessionEvents: (
    userId: string,
    sessionId: string,
  ) => Promise<Array<AdkEvent> | null>
  /** Writes session state (ADK's PATCH). */
  patchState: (
    userId: string,
    sessionId: string,
    stateDelta: Record<string, unknown>,
  ) => Promise<void>
}
