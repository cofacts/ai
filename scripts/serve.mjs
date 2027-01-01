// The frontend image's entry point. It takes the place of `.output/server/index.mjs`, the cluster
// primary that Nitro's node-cluster preset generates: it starts the built server (`worker.mjs`) in
// NITRO_CLUSTER_WORKERS processes that share the port, so SSR can use more than one CPU core.
// Unset or 1: one process and no primary.
//
// Why not Nitro's index.mjs? In the version we use (3.0.1-alpha.2) it only forks the workers:
// - It ignores SIGTERM as a container's PID 1, so `docker stop` kills the workers after 10 seconds
//   and RunBus.shutdown() (src/server/runs/runBus.server.ts) never runs.
// - It doesn't replace a worker that dies (e.g. killed for memory). Node leaves that to the
//   application: https://nodejs.org/api/cluster.html#event-exit
// - It starts one worker per CPU when NITRO_CLUSTER_WORKERS is unset.
//
// Newer Nitro forwards the signals (https://github.com/nitrojs/nitro/pull/4724) but still doesn't
// replace dead workers. After upgrading Nitro, check whether this file is still needed.
//
// Why not one process per container? That is the usual advice where an orchestrator balances the
// load between containers. Our production is Docker Compose on one host, which has no load balancer.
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
