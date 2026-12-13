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
  /** An edit stops the session's run first; how long to wait for it to let go. */
  rewindStopWaitMs: 10_000,
}

export type { RunEnd } from '@/lib/runsApi'

export const lockKey = (u: string, s: string) => `${KEY_PREFIX}:run:${u}:${s}`
export const streamKey = (u: string, s: string) =>
  `${KEY_PREFIX}:stream:${u}:${s}`
export const pendingKey = (u: string, s: string) =>
  `${KEY_PREFIX}:pending:${u}:${s}`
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

/** How long a session's pending list lives; renewed on every push. */
export const PENDING_TTL_S = 24 * 60 * 60

// Every mutation of the pending list writes a `pending` snapshot entry (the
// whole list) to the stream in the same script, so the stream's latest
// `pending` entry always reflects the list. The snapshot is built by joining
// the items' own JSON, which keeps an empty list `[]`. The ADK plugin
// (adk/cofacts_ai/pending_messages_plugin.py) writes the same entries.
const SNAPSHOT_FN = `
local function snapshot(pending, stream, runId, maxlen, ttl)
  local items = redis.call('LRANGE', pending, 0, -1)
  redis.call('XADD', stream, 'MAXLEN', '~', maxlen, '*', 'runId', runId,
    'type', 'pending', 'partial', '0', 'data', '[' .. table.concat(items, ',') .. ']')
  local t = redis.call('TTL', stream)
  if t < tonumber(ttl) then redis.call('EXPIRE', stream, ttl) end
end`

/**
 * Queues a message behind the run holding the lock; 0 when no run holds it.
 * KEYS: lock, pending, stream. ARGV: item JSON, pending ttl s, maxlen,
 * stream ttl s.
 */
export const ENQUEUE_PENDING = `${SNAPSHOT_FN}
local v = redis.call('GET', KEYS[1])
if not v then return 0 end
local ok, lock = pcall(cjson.decode, v)
if not ok or type(lock) ~= 'table' or not lock.runId then return 0 end
redis.call('RPUSH', KEYS[2], ARGV[1])
redis.call('EXPIRE', KEYS[2], ARGV[2])
snapshot(KEYS[2], KEYS[3], lock.runId, ARGV[3], ARGV[4])
return 1`

/**
 * Removes the item with the id; 0 when it isn't there (already taken).
 * KEYS: lock, pending, stream. ARGV: id, maxlen, stream ttl s.
 */
export const WITHDRAW_PENDING = `${SNAPSHOT_FN}
local items = redis.call('LRANGE', KEYS[2], 0, -1)
for _, raw in ipairs(items) do
  local ok, item = pcall(cjson.decode, raw)
  if ok and type(item) == 'table' and item.id == ARGV[1] then
    redis.call('LREM', KEYS[2], 1, raw)
    local runId = ''
    local v = redis.call('GET', KEYS[1])
    if v then
      local lok, lock = pcall(cjson.decode, v)
      if lok and type(lock) == 'table' and lock.runId then runId = lock.runId end
    end
    snapshot(KEYS[2], KEYS[3], runId, ARGV[2], ARGV[3])
    return 1
  end
end
return 0`

/**
 * Takes every item (a new run takes them along; an edit throws them away).
 * Nothing is written when the list is empty. KEYS: pending, stream. ARGV:
 * runId for the snapshot, maxlen, stream ttl s.
 */
export const TAKE_PENDING = `${SNAPSHOT_FN}
local items = redis.call('LRANGE', KEYS[1], 0, -1)
if #items == 0 then return items end
redis.call('DEL', KEYS[1])
snapshot(KEYS[1], KEYS[2], ARGV[1], ARGV[2], ARGV[3])
return items`

/**
 * A run's end: if messages wait, takes them and hands the lock to the run
 * that continues with them (the lock never exists unheld in between), else
 * releases the lock. Returns nil when the lock is no longer ours.
 * KEYS: lock, pending, stream. ARGV: our lock value, the continuation's lock
 * value, lock ttl ms, continuation runId, maxlen, stream ttl s.
 */
export const FINISH_RUN = `${SNAPSHOT_FN}
local v = redis.call('GET', KEYS[1])
if v and v ~= ARGV[1] then return false end
local items = redis.call('LRANGE', KEYS[2], 0, -1)
if #items == 0 then
  if v then redis.call('DEL', KEYS[1]) end
  return items
end
redis.call('DEL', KEYS[2])
snapshot(KEYS[2], KEYS[3], ARGV[4], ARGV[5], ARGV[6])
redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
return items`

/**
 * Puts taken items back at the head of the list (a run that could not start).
 * KEYS: pending, stream. ARGV: pending ttl s, maxlen, stream ttl s, items...
 */
export const RESTORE_PENDING = `${SNAPSHOT_FN}
for i = #ARGV, 4, -1 do redis.call('LPUSH', KEYS[1], ARGV[i]) end
redis.call('EXPIRE', KEYS[1], ARGV[1])
snapshot(KEYS[1], KEYS[2], '', ARGV[2], ARGV[3])
return 1`
