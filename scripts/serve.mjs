// Starts the built server (`NITRO_PRESET=node-cluster pnpm build`) in the frontend image.
//
// NITRO_CLUSTER_WORKERS=n runs n processes that share the port, so SSR can use more than one CPU
// core. Unset or 1: one process and no primary.
//
// This replaces the `.output/server/index.mjs` that Nitro's node-cluster preset writes, which:
// - starts one worker per CPU when NITRO_CLUSTER_WORKERS is unset,
// - doesn't replace a worker that dies (e.g. killed for memory),
// - ignores SIGTERM as a container's PID 1, so `docker stop` kills the workers after 10 seconds and
//   RunBus.shutdown() (src/server/runs/runBus.server.ts) never runs.
import cluster from 'node:cluster'
import { fileURLToPath, pathToFileURL } from 'node:url'

const RESTART_DELAY_MS = 1_000

const workerEntry =
  process.argv[2] ??
  fileURLToPath(new URL('../.output/server/worker.mjs', import.meta.url))
const workerCount =
  Number.parseInt(process.env.NITRO_CLUSTER_WORKERS ?? '') || 1

if (workerCount <= 1) {
  await import(pathToFileURL(workerEntry).href)
} else {
  let stopping = false
  const listening = new Set()

  cluster.setupPrimary({ exec: workerEntry })
  cluster.on('listening', (worker) => listening.add(worker.id))
  cluster.on('exit', (worker, code, signal) => {
    if (stopping) return
    // The server can't start: exit too, so that the container restarts or its deploy fails.
    if (!listening.delete(worker.id) && listening.size === 0) process.exit(1)
    console.error(
      `[serve] worker ${worker.process.pid} exited (${signal ?? code}), starting another`,
    )
    setTimeout(() => {
      if (!stopping) cluster.fork()
    }, RESTART_DELAY_MS)
  })
  for (let i = 0; i < workerCount; i++) cluster.fork()

  // The primary exits by itself once every worker has.
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => {
      stopping = true
      for (const worker of Object.values(cluster.workers ?? {})) {
        worker?.process.kill('SIGTERM')
      }
    })
  }
}
