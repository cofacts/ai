/** The SSE frames a feed sends. Reading SSE (ADK's /run_sse) is src/lib/sse.ts. */
import type { RunEnd, SyncedPayload } from '@/lib/runsApi'

export const encoder = new TextEncoder()
export const HEARTBEAT = ': heartbeat\n\n'
export const startedFrame = (data: string) =>
  `event: started\ndata: ${data}\n\n`
export const pendingFrame = (data: string) =>
  `event: pending\ndata: ${data}\n\n`
export const dataFrame = (data: string) => `data: ${data}\n\n`
export const historyFrame = (data: string) =>
  `event: history\ndata: ${data}\n\n`
export const endFrame = (outcome: RunEnd) => `event: end\ndata: ${outcome}\n\n`
export const syncedFrame = (running: boolean) =>
  `event: synced\ndata: ${JSON.stringify({ running } satisfies SyncedPayload)}\n\n`
