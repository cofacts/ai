import { createFileRoute } from '@tanstack/react-router'
import { HEARTBEAT_INTERVAL_MS, withHeartbeat } from '@/server/runs/heartbeat'
import { SessionNotFound } from '@/server/runs/runBus'
import { json, runsMiddleware } from '@/server/runs'

// GET /api/runs/:sessionId/events?since=<event id>
//
// An SSE that stays open: the stored events after `since`, then every run of
// the session as it happens, started from this window or any other. See
// src/server/runs/sse.ts for the frames.
export const Route = createFileRoute('/api/runs/$sessionId/events')({
  server: {
    middleware: [runsMiddleware],
    handlers: {
      GET: async ({ request, params, context }) => {
        const since = new URL(request.url).searchParams.get('since')
        try {
          const body = await context.bus.openEvents(
            context.userId,
            params.sessionId,
            since,
            request.signal,
          )
          return new Response(withHeartbeat(body, HEARTBEAT_INTERVAL_MS), {
            status: 200,
            headers: {
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
            },
          })
        } catch (err) {
          if (err instanceof SessionNotFound) {
            return json({ message: 'Session not found' }, 404)
          }
          throw err
        }
      },
    },
  },
})
