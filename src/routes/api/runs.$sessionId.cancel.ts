import { createFileRoute } from '@tanstack/react-router'
import { json, runsMiddleware } from '@/server/runs/index.server'

// POST /api/runs/:sessionId/cancel
//
// 202 once the session's run is told to stop (here, or through Redis when
// another process holds it), with a CancelResult; 404 when there is none.
export const Route = createFileRoute('/api/runs/$sessionId/cancel')({
  server: {
    middleware: [runsMiddleware],
    handlers: {
      POST: async ({ params, context }) => {
        const result = await context.bus.cancel(
          context.userId,
          params.sessionId,
        )
        return result
          ? json(result, 202)
          : json({ message: 'No run in progress' }, 404)
      },
    },
  },
})
