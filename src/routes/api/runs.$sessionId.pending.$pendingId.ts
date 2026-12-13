import { createFileRoute } from '@tanstack/react-router'
import { json, runsMiddleware } from '@/server/runs/index.server'

// DELETE /api/runs/:sessionId/pending/:pendingId
//
// 200 `{}` when the queued message was taken back; 404 when it is no longer
// queued (the run took it in, or it never existed).
export const Route = createFileRoute('/api/runs/$sessionId/pending/$pendingId')(
  {
    server: {
      middleware: [runsMiddleware],
      handlers: {
        DELETE: async ({ params, context }) => {
          const removed = await context.bus.withdraw(
            context.userId,
            params.sessionId,
            params.pendingId,
          )
          return removed
            ? json({}, 200)
            : json({ message: 'Already sent' }, 404)
        },
      },
    },
  },
)
