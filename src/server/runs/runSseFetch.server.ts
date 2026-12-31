import { Agent, fetch as undiciFetch } from 'undici'

/**
 * fetch for ADK's /run_sse, without fetch's own time limits: by default it drops
 * a response that sends nothing for 300 s, and ADK sends nothing while a
 * sub-agent works. RunBus stops a run after RUN_TIMEOUT_SECONDS.
 *
 * undici's own fetch, not Node's: an Agent only works reliably with the fetch
 * of the same undici version.
 */
const dispatcher = new Agent({ bodyTimeout: 0, headersTimeout: 0 })

export async function runSseFetch(
  url: string,
  init: {
    method: string
    headers: Record<string, string>
    body: string
    signal: AbortSignal
  },
): Promise<Response> {
  const response = await undiciFetch(url, { ...init, dispatcher })
  // The same web Response, typed by undici instead of the DOM library.
  return response as unknown as Response
}
