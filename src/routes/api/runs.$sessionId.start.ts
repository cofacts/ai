import { createFileRoute } from '@tanstack/react-router'
import { getCookie } from '@tanstack/react-start/server'
import type { StartRequest, StartResponse } from '@/lib/runsApi'
import {
  AdkRunError,
  InvalidAttachment,
  RewindStopTimeout,
  RewindTargetNotFound,
  RunBusUnavailable,
} from '@/server/runs/runBus.server'
import { json, runsMiddleware } from '@/server/runs/index.server'
import { SESSION_COOKIE_NAME } from '@/server/sessionCookie'

// POST /api/runs/:sessionId/start  StartRequest (src/lib/runsApi.ts)
//
// 202 `{queued: false}` once ADK has accepted the run. While the session
// has a run, a text message is queued behind it: 202 `{queued: true,
// pendingId}` (StartResponse in src/lib/runsApi.ts), attachments included
// (uploaded to ADK's artifact store first, so this can take a while). 409
// `{detail: {reason: 'busy'}}` only for what can't wait: an edit that lost a
// race for the session. 400 when a `fileData` part isn't an artifact of this
// user's session.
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
          const result = await context.bus.start({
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
          if ('queued' in result) {
            return json(
              {
                queued: true,
                pendingId: result.pendingId,
              } satisfies StartResponse,
              202,
            )
          }
          return result.started
            ? json({ queued: false } satisfies StartResponse, 202)
            : json({ detail: { reason: 'busy' } }, 409)
        } catch (err) {
          if (err instanceof RunBusUnavailable) {
            return json({ detail: { reason: 'shutting_down' } }, 503)
          }
          if (err instanceof InvalidAttachment) {
            return json({ message: 'Invalid attachment' }, 400)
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
