import { createServer } from 'node:http'
import { afterEach, expect, test, vi } from 'vitest'
import { runSseFetch } from '../runSseFetch.server'
import type { AddressInfo } from 'node:net'
import type * as Undici from 'undici'

const agentOptions = vi.hoisted(() => [] as Array<unknown>)
vi.mock('undici', async (importOriginal) => {
  const undici = await importOriginal<typeof Undici>()
  return {
    ...undici,
    Agent: class extends undici.Agent {
      constructor(options?: Undici.Agent.Options) {
        super(options)
        agentOptions.push(options)
      }
    },
  }
})

const closers: Array<() => void> = []
afterEach(() => closers.splice(0).forEach((close) => close()))

test('has no time limit of its own: ADK is silent while a sub-agent works', () => {
  // The default limit is 300 s, too long to wait for here.
  expect(agentOptions).toEqual([{ bodyTimeout: 0, headersTimeout: 0 }])
})

test('streams the response, and aborting closes the connection', async () => {
  const closed = vi.fn()
  const received: Array<unknown> = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      received.push(req.method, req.headers.authorization, body)
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.write('data: 1\n\n')
    })
    res.on('close', closed)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  closers.push(() => server.close())
  const { port } = server.address() as AddressInfo
  const controller = new AbortController()

  const response = await runSseFetch(`http://127.0.0.1:${port}/run_sse`, {
    method: 'POST',
    headers: { Authorization: 'Bearer t' },
    body: '{}',
    signal: controller.signal,
  })
  const reader = response.body!.getReader()
  const { value } = await reader.read()
  expect(new TextDecoder().decode(value)).toBe('data: 1\n\n')
  expect(received).toEqual(['POST', 'Bearer t', '{}'])

  controller.abort()
  await expect(reader.read()).rejects.toThrow()
  await vi.waitFor(() => expect(closed).toHaveBeenCalled())
})
