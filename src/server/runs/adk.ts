/** What RunBus needs from ADK; injected, so tests can fake ADK. */

export interface StoredEvent {
  id?: string
  invocationId?: string
  author?: string
  partial?: boolean | null
  errorCode?: string | null
  timestamp?: number
  content?: { role?: string | null } | null
  /** /run_sse's last frame when the agent raised; not an ADK event. */
  error?: string
}

export interface AdkAccess {
  /** Opens ADK's /run_sse for a new message. */
  runSse: (args: {
    userId: string
    sessionId: string
    newMessage: unknown
    token: string | undefined
    signal: AbortSignal
  }) => Promise<Response>
  /** The session's stored events (null when the session doesn't exist). */
  sessionEvents: (
    userId: string,
    sessionId: string,
  ) => Promise<Array<StoredEvent> | null>
  /** Writes session state (ADK's PATCH). */
  patchState: (
    userId: string,
    sessionId: string,
    stateDelta: Record<string, unknown>,
  ) => Promise<void>
}
