/**
 * The process's RunBus, wired to ADK over HTTP. ADK is used unchanged:
 * /run_sse to run, the session API to read and write the session.
 */
import { createMiddleware } from '@tanstack/react-start'
import { AdkRunError, RunBusUnavailable, getRunBus } from './runBus.server'
import type { AdkAccess } from './adk.server'
import type { RunBus } from './runBus.server'
import type { AdkPart } from '@/lib/adk'
import { ADK_APP_NAME, adkClient } from '@/lib/adkClient'
import { AUTH_EXPIRED_MESSAGE } from '@/lib/authExpired'
import { resolveAdkUserIdOrThrow } from '@/server/adkUser'

const ADK_BASE_URL = process.env.ADK_URL || 'http://localhost:8000'

const adkAccess = (): AdkAccess => ({
  runSse: ({ userId, sessionId, newMessage, customMetadata, token, signal }) =>
    fetch(`${ADK_BASE_URL}/run_sse`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        appName: ADK_APP_NAME,
        userId,
        sessionId,
        newMessage,
        ...(customMetadata ? { customMetadata } : {}),
        streaming: true,
      }),
      signal,
    }),

  sessionEvents: async (userId, sessionId) => {
    const { data, response } = await adkClient.GET(
      '/apps/{app_name}/users/{user_id}/sessions/{session_id}',
      {
        params: {
          path: {
            app_name: ADK_APP_NAME,
            user_id: userId,
            session_id: sessionId,
          },
        },
      },
    )
    if (response.status === 404) return null
    if (!data) throw new Error(`ADK session read failed: ${response.status}`)
    return data.events ?? []
  },

  saveArtifact: async ({ userId, sessionId, filename, part }) => {
    const { data, response } = await adkClient.POST(
      '/apps/{app_name}/users/{user_id}/sessions/{session_id}/artifacts',
      {
        params: {
          path: {
            app_name: ADK_APP_NAME,
            user_id: userId,
            session_id: sessionId,
          },
        },
        body: { filename, artifact: part as AdkPart },
      },
    )
    if (!data) throw new AdkRunError(response.status)
    return { version: data.version, canonicalUri: data.canonicalUri }
  },

  artifactVersion: async ({ userId, sessionId, filename, version }) => {
    const { data, response } = await adkClient.GET(
      '/apps/{app_name}/users/{user_id}/sessions/{session_id}/artifacts/{artifact_name}/versions/{version_id}/metadata',
      {
        params: {
          path: {
            app_name: ADK_APP_NAME,
            user_id: userId,
            session_id: sessionId,
            artifact_name: filename,
            version_id: version,
          },
        },
      },
    )
    if (response.status === 404) return null
    if (!data) throw new Error(`ADK artifact read failed: ${response.status}`)
    return { version: data.version, canonicalUri: data.canonicalUri }
  },

  patchState: async (userId, sessionId, stateDelta) => {
    const { response } = await adkClient.PATCH(
      '/apps/{app_name}/users/{user_id}/sessions/{session_id}',
      {
        params: {
          path: {
            app_name: ADK_APP_NAME,
            user_id: userId,
            session_id: sessionId,
          },
        },
        body: { stateDelta: stateDelta as Record<string, {}> },
      },
    )
    if (!response.ok)
      throw new Error(`ADK state write failed: ${response.status}`)
  },
})

/**
 * The process's RunBus, ready to use. Throws RunBusUnavailable when Redis is
 * unset or unreachable right now, so a request fails at once instead of
 * hanging on it.
 */
export async function runBus(): Promise<RunBus> {
  const bus = getRunBus(adkAccess)
  if (!(await bus.available())) {
    console.error('[runBus] Redis is unreachable')
    throw new RunBusUnavailable('Redis is unreachable')
  }
  return bus
}

/**
 * Request middleware for the /api/runs/* routes: answers 401 when the user
 * isn't signed in and 503 when the run bus is unavailable (no Redis);
 * otherwise hands the route `context.userId` and `context.bus`.
 */
export const runsMiddleware = createMiddleware({ type: 'request' }).server(
  async ({ next }) => {
    let userId: string
    try {
      userId = await resolveAdkUserIdOrThrow()
    } catch (err) {
      if (err instanceof Error && err.message === AUTH_EXPIRED_MESSAGE) {
        return json({ message: 'Authentication required' }, 401)
      }
      throw err
    }
    let bus: RunBus
    try {
      bus = await runBus()
    } catch (err) {
      if (err instanceof RunBusUnavailable) {
        return json({ message: err.message }, 503)
      }
      throw err
    }
    return next({ context: { userId, bus } })
  },
)

export function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}
