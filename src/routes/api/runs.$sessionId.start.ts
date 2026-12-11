import { createFileRoute } from '@tanstack/react-router'
import { getCookie } from '@tanstack/react-start/server'
import { AdkRunError, RunBusUnavailable } from '@/server/runs/runBus.server'
import { json, runsMiddleware } from '@/server/runs/index.server'
import { SESSION_COOKIE_NAME } from '@/server/sessionCookie'

// POST /api/runs/:sessionId/start  {newMessage}
//
// 202 once ADK has accepted the run, 409 while the session already has one.
// The run's events, starting with the stored message, come on the events
// feed; the invocation id isn't known until then.
export const Route = createFileRoute('/api/runs/$sessionId/start')({
  server: {
    middleware: [runsMiddleware],
    handlers: {
      POST: async ({ request, params, context }) => {
        const { newMessage, sendId } = (await request.json()) as {
          newMessage: unknown
          sendId?: unknown
        }
        try {
          const { started } = await context.bus.start({
            userId: context.userId,
            sessionId: params.sessionId,
            newMessage,
            sendId:
              typeof sendId === 'string' ? sendId.slice(0, 64) : undefined,
            token: getCookie(SESSION_COOKIE_NAME),
          })
          return json({ invocationId: null }, started ? 202 : 409)
        } catch (err) {
          if (err instanceof RunBusUnavailable) {
            return json({ detail: { reason: 'shutting_down' } }, 503)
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
