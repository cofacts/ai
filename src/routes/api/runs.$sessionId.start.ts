import { createFileRoute } from '@tanstack/react-router'
import { getCookie } from '@tanstack/react-start/server'
import type { StartRequest } from '@/lib/runsApi'
import {
  AdkRunError,
  RewindStopTimeout,
  RewindTargetNotFound,
  RunBusUnavailable,
} from '@/server/runs/runBus.server'
import { json, runsMiddleware } from '@/server/runs/index.server'
import { SESSION_COOKIE_NAME } from '@/server/sessionCookie'

// POST /api/runs/:sessionId/start  StartRequest (src/lib/runsApi.ts)
//
// 202 once ADK has accepted the run, 409 while the session already has one.
// With `rewindTo` (an edit) a run in progress is stopped first instead; then
// 404 when that event isn't a live user message of the session, and 503
// `{detail: {reason: 'stop_timeout'}}` when the run didn't let go in time
// (the session is still busy, and retrying later is right).
// The run's events, starting with a `started` frame, come on the events feed.
export const Route = createFileRoute('/api/runs/$sessionId/start')({
  server: {
    middleware: [runsMiddleware],
    handlers: {
      POST: async ({ request, params, context }) => {
        // Parsed from the network: sendId is checked, newMessage goes to ADK
        // (which validates it).
        const { newMessage, sendId, rewindTo } =
          (await request.json()) as Partial<Record<keyof StartRequest, unknown>>
        try {
          const { started } = await context.bus.start({
            userId: context.userId,
            sessionId: params.sessionId,
            newMessage: newMessage as StartRequest['newMessage'],
            sendId:
              typeof sendId === 'string' ? sendId.slice(0, 64) : undefined,
            rewindTo:
              typeof rewindTo === 'string' && rewindTo
                ? rewindTo.slice(0, 128)
                : undefined,
            token: getCookie(SESSION_COOKIE_NAME),
          })
          return json({ invocationId: null }, started ? 202 : 409)
        } catch (err) {
          if (err instanceof RunBusUnavailable) {
            return json({ detail: { reason: 'shutting_down' } }, 503)
          }
          if (err instanceof RewindTargetNotFound) {
            return json({ message: 'Message to edit not found' }, 404)
          }
          if (err instanceof RewindStopTimeout) {
            return json({ detail: { reason: 'stop_timeout' } }, 503)
          }
          if (err instanceof AdkRunError) {
            return json({ message: err.message }, err.status)
          }
          throw err
        }
      },
    },
  },
})
