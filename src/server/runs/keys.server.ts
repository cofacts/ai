/** Redis keys, limits and the Lua scripts the runs share. */
import type { createClient } from 'redis'

export type Redis = ReturnType<typeof createClient>

const KEY_PREFIX = 'cofacts-ai'

export const LIMITS = {
  lockTtlMs: 30_000,
  lockRenewMs: 10_000,
  /** While a run is going, its stream outlives a crashed RunBus by this long. */
  streamTtlS: 60,
  /** After a run ends, slow viewers get this long to read its end. */
  streamTtlAfterDoneS: 30,
  streamMaxLen: 20_000,
  cancelTtlS: 600,
  cancelPollMs: 1_000,
  writeBatchMs: 50,
  /** A feed waits this long before a heartbeat (Cloudflare cuts at 125s). */
  feedBlockMs: 20_000,
  /** How long the hub's XREAD waits before taking in newly watched keys. */
  hubBlockMs: 1_000,
  /** A session-state write holds the lock this long at most. */
  stateWriteLockMs: 5_000,
  runTimeoutMs: Number(process.env.RUN_TIMEOUT_SECONDS || 900) * 1000,
  /** After aborting a run, how long to wait for ADK to store its marker. */
  abortMarkerWaitMs: 2_000,
  /**
   * How long a start waits for a run that is being stopped to let go of the
   * session (the marker wait, a cancel poll on another process, and slack),
   * instead of answering 409: the window that stopped it already shows it
   * as stopped and may send again right away.
   */
  stoppingRunWaitMs: 5_000,
}

export type { RunEnd } from '@/lib/runsApi'

export const lockKey = (u: string, s: string) => `${KEY_PREFIX}:run:${u}:${s}`
export const streamKey = (u: string, s: string) =>
  `${KEY_PREFIX}:stream:${u}:${s}`
export const cancelKey = (u: string, s: string) =>
  `${KEY_PREFIX}:cancel:${u}:${s}`

// Renews the lock only while it is still ours; takes it back if it is gone
// (Redis restarted) and nobody else has it.
export const RENEW_LOCK = `
local v = redis.call('GET', KEYS[1])
if v == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
elseif not v then
  redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
  return 2
end
return 0`

// Deletes the lock only while it is still ours.
export const RELEASE_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0`

/** XADD's MAXLEN ~ cap; a function so tests can lower LIMITS.streamMaxLen. */
export function trim() {
  return {
    TRIM: {
      strategy: 'MAXLEN' as const,
      strategyModifier: '~' as const,
      threshold: LIMITS.streamMaxLen,
    },
  }
}
