// Runs scripts/serve.mjs with a stand-in for the built server, as the frontend image does.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ChildProcess } from 'node:child_process'
import type { AddressInfo } from 'node:net'

const SERVE = fileURLToPath(new URL('../serve.mjs', import.meta.url))

// Answers with its pid. Listens like Nitro's worker.mjs (`exclusive: false`).
const WORKER = `
import http from 'node:http'
process.once('SIGTERM', () => {
  console.log('SIGTERM ' + process.pid)
  process.exit(0)
})
http
  .createServer((_req, res) => {
    res.setHeader('Connection', 'close')
    res.end(String(process.pid))
  })
  .listen({ port: Number(process.env.PORT), exclusive: false })
`

let dir: string
let port: number
let server: ChildProcess
let output: string

async function freePort() {
  const probe = createServer().listen(0)
  await once(probe, 'listening')
  const { port: free } = probe.address() as AddressInfo
  probe.close()
  await once(probe, 'close')
  return free
}

function start(workers?: string) {
  const { NITRO_CLUSTER_WORKERS: _, ...env } = process.env
  server = spawn(process.execPath, [SERVE, join(dir, 'worker.mjs')], {
    env: {
      ...env,
      PORT: String(port),
      ...(workers ? { NITRO_CLUSTER_WORKERS: workers } : {}),
    },
  })
  output = ''
  server.stdout?.on('data', (chunk) => (output += chunk))
  server.stderr?.on('data', (chunk) => (output += chunk))
}

/** Asks until `count` different processes have answered; returns their pids. */
async function answeringPids(count: number, except: Array<number> = []) {
  const pids = new Set<number>()
  const deadline = Date.now() + 10_000
  while (pids.size < count) {
    if (Date.now() > deadline) {
      throw new Error(`Only ${pids.size} of ${count} answered.\n${output}`)
    }
    try {
      // A connection handed to a worker just as it dies is never answered.
      const res = await fetch(`http://127.0.0.1:${port}/`, {
        signal: AbortSignal.timeout(1_000),
      })
      const pid = Number(await res.text())
      if (!except.includes(pid)) pids.add(pid)
    } catch {
      await new Promise((r) => setTimeout(r, 50))
    }
  }
  return [...pids]
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'serve-test-'))
  await writeFile(join(dir, 'worker.mjs'), WORKER)
  port = await freePort()
})

afterEach(async () => {
  if (server.exitCode === null && server.signalCode === null) {
    server.kill('SIGKILL')
    await once(server, 'exit')
  }
  await rm(dir, { recursive: true, force: true })
})

describe('scripts/serve.mjs', () => {
  it('runs the server in its own process by default', async () => {
    start()
    expect(await answeringPids(1)).toEqual([server.pid])
  })

  it('replaces a worker that dies', async () => {
    start('2')
    const before = await answeringPids(2)
    expect(before).not.toContain(server.pid)

    process.kill(before[0]!, 'SIGKILL')
    await answeringPids(1, before)
    expect(output).toContain(`worker ${before[0]} exited (SIGKILL)`)
  }, 20_000)

  it('exits when the server cannot start', async () => {
    await writeFile(join(dir, 'worker.mjs'), `throw new Error('bad build')`)
    start('2')
    const [code] = await once(server, 'exit')
    expect(code).toBe(1)
  }, 20_000)

  it.each(['SIGTERM', 'SIGINT'] as const)(
    'stops every worker on %s, then exits',
    async (signal) => {
      start('2')
      const pids = await answeringPids(2)

      server.kill(signal)
      // Not 'exit', which can come before the last output has been read.
      const [code] = await once(server, 'close')
      expect(code).toBe(0)
      for (const pid of pids) expect(output).toContain(`SIGTERM ${pid}`)
      expect(output).not.toContain('starting another')
    },
    20_000,
  )
})
