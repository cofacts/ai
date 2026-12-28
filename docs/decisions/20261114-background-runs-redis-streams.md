---
status: 'accepted'
date: 2026-11-24
decision-makers: Johnson Liang
---

# Keep runs going after the browser leaves, with Redis Streams

## Context and Problem Statement

A turn of the AI assistant (one "run") can take minutes: the writer calls the investigator and
verifier as `AgentTool`s, and a single model call has run for 195s. Users close the tab, the
phone sleeps, the network changes. They should come back to a finished answer, and every window
on the session should show the same run live.

### How a run worked before: one request produces and consumes

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as BFF (TanStack Start route)
    participant A as ADK
    B->>S: POST /api/run-sse {newMessage}
    S->>A: POST /run_sse (proxied, request.signal forwarded)
    loop agent loop
        A-->>S: SSE event (partial text, tool call, ...)
        S-->>B: same event
    end
    Note over B,A: The tab closes → the browser's request ends →<br/>the BFF's /run_sse request ends → ADK cancels the run
```

ADK's `/run_sse` is the producer, and the browser, through the BFF, is its only consumer, in the
same HTTP request. Two facts make that a problem:

- **The agent loop only advances while someone drains `/run_sse`.** It is an async generator:
  the next model call or tool call happens when the consumer reads the next event.
- **When the connection closes, ADK cancels the run.** Since ADK 2.11 `/run_sse` always does
  this, with no option to turn it off (google/adk-python#4029). It then stores an
  `INVOCATION_ABORTED` marker, and the message that was streaming is lost.

So closing the tab ends the run. ADK's resume (`resumeRun(invocationId)`) doesn't help: the
resumed model sees "Invocation was aborted" as tool results and doesn't finish the work. A
second window had no way to see a run going on elsewhere either.

We want the agent loop to keep going after the browser leaves. Something that outlives the
browser's request has to drain `/run_sse`: **the BFF**. Once the BFF drains, the browser needs
another way to see the run, which is what Redis is for below.

## Decision Drivers

- A run must survive its viewer: closing the tab only stops watching.
- Any number of windows, on any device, see the same run live, including one opened mid-run,
  and see a message sent from another window without a reload.
- dev.cofacts.ai and PR previews run on Cloud Run with up to 3 instances, so a viewer's request
  can land on a different process than the run.
- No new infrastructure. Production's GCE docker compose already runs a `redis` container (for
  rumors-line-bot); the staging LINE bot uses a free Redis Cloud instance.
- ADK stays as shipped: no dependence on its internals, so upgrades stay easy.

## Considered Options

- **BFF drains `/run_sse`, Redis Streams carry the run to viewers** (cofacts/ai#213)
- Drain inside the ADK process: our own routes on ADK's FastAPI app run the agent in a
  background task
- Keep the run registry in the ADK process's memory, no Redis
- Keep `/run_sse` per request and use ADK's resume
- For waking idle windows: a separate notification channel (Pub/Sub, Postgres
  `LISTEN/NOTIFY`, Cloudflare Queues), or polling

## Decision Outcome

Chosen: **the BFF drains `/run_sse`, Redis Streams carry the run to viewers.** ADK's server is
unchanged; one ADK plugin keeps the text of a stopped message.

The producer is still ADK's `/run_sse`, but its consumer is now a BFF task that no browser
request owns. That task writes every event to Redis. Browsers are consumers of Redis, not of
ADK. Below, there is one window; more windows are more readers of the same Redis Stream, so
they all show the same thing.

Two kinds of data, two places:

- **ADK's session is the history.** As `/run_sse` runs, ADK appends every complete event (a
  finished message, a tool call, a tool result) to the session before sending it; it never
  stores `partial` events. A page load reads history from ADK, not from Redis.
- **Redis holds only the run in progress**, partial text included, so a window can watch it
  live or join it halfway. It expires shortly after the run ends.

In the BFF this is `RunBus` (`src/server/runs/runBus.server.ts`), one per BFF process. Each process's
`RunBus` drains only the runs it started itself. Processes never talk to each other directly;
they coordinate through Redis (see the keys below): a per-session lock lets only one of them
start a run, a cancel key passes a stop to the `RunBus` that holds the run, and each process
reads the streams of the sessions its viewers have open, so a viewer can be served by any
instance.

Inside one process, `RunBus` owns the other pieces (each in its own module under
`src/server/runs/`):

```
RunBus (one per process)
├─ start / drain / cancel: runs this process started (writes Redis)
├─ StreamHub (one per process; created and owned by RunBus)
│    one XREAD BLOCK over every watched stream key; hands new entries to subscribers
└─ openEvents() (once per open window)
     ├─ creates a Feed: this window's view of "which run it's on, which events it has sent"
     └─ subscribes to StreamHub for this session's key; each entry goes to Feed.take()
```

- `StreamHub` exists so Redis connections grow with processes, not open windows: without it,
  each window would hold its own blocking `XREAD`. It sends one `XREAD BLOCK` per round over
  all the keys its windows watch, on a connection of its own, and hands each entry to the
  windows on that key:

  ![StreamHub: one connection per process reads every watched stream](20261114-background-runs-streamhub.svg)

- `Feed` turns stream entries into SSE frames and, when a run ends, reads ADK's stored events
  once to send what the stream missed (such as the abort marker). It needs only ADK, not the
  bus.
- Writing and reading are independent: whichever process holds a run writes its stream, and
  every process with a window on that session reads it through its own `StreamHub`.

### Sending a message

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as BFF (RunBus)
    participant R as Redis
    participant A as ADK
    B->>S: POST /api/runs/:sid/start {newMessage, sendId}
    S->>R: SET run lock NX (30s, renewed every 10s)
    S->>R: DEL stream (the previous run's leftovers)
    S->>A: POST /run_sse {newMessage}
    A->>A: store the user message in the session
    S-->>B: 202 started
    Note over S: drain task (owned by no request)
    S->>R: XADD stream {type: started, newMessage, startedAt, sendId}
    loop until /run_sse ends
        A->>A: store the event in the session<br/>(complete events only, not partials)
        A-->>S: SSE event
        S->>R: XADD stream {runId, event, partial} (50ms batches)
    end
    S->>R: XADD stream {type: done, completed | cancelled | interrupted}
    S->>R: release lock
    Note over B: Closing the tab here changes nothing:<br/>the BFF, not the browser, holds /run_sse
```

The browser doesn't read the run from this POST: it already has the session's feed open (next
section), which picks the run up from Redis. If another window's run holds the lock, `start`
answers 409 and the window just watches that run.

Details:

- **The drain task** is an async function that `RunBus.start()` calls without awaiting:
  `run.done = this.drain(run, response.body)`. `start()` returns once ADK has accepted the
  request, the route answers 202, and the promise keeps reading `/run_sse` in Node's event loop
  until the run ends. The `RunBus` keeps the run (its `AbortController` and that promise) in a
  map, so only the process that started a run can abort it. On Cloud Run this is why CPU
  throttling is off: the code keeps working after the response has been sent.
- **The user's message, and the run's start.** The `/run_sse` request carries the new message,
  and ADK stores it in the session, but the SSE response never sends it back, and its first
  frame waits for the model (seconds, with thinking and sub-agents). So the drain task's first
  write is a `started` entry: the message as the browser sent it (attachment bytes left out;
  other windows show those as named files), the run's start time, and the sender's `sendId`.
  Every window then sees the question and the stop button at once, not when the agent first
  answers, and another window can no longer send into a 409 it couldn't see coming.
  - The sending window already shows its question (with previews); it recognizes its own run by
    the `sendId` it put in the request and keeps its copy.
  - The question is shown as a placeholder until the run ends. ADK's stored copy (with its event
    id) reaches the windows in the catch-up at the run's end and replaces it. A window that
    joins after ADK stored the question but before the first frame gets that copy in its
    history; it is hidden by the run's start time until the first frame names the run.
  - If two windows send at once, the loser's question is replaced by the winner's `started` as
    soon as it arrives, and its 409 then hands its draft back.
- **Stop** is `POST .../cancel`. The `RunBus` holding the run aborts its `/run_sse` request;
  ADK cancels the run and stores an `INVOCATION_ABORTED` marker. A cancel that reaches another
  BFF process sets the cancel key, which the holding `RunBus` checks every second. ADK stores
  none of the partial events of the message being typed, so `KeepPartialOnAbortPlugin`
  remembers their text and puts it on the abort marker (`on_event_callback` sees every event
  before ADK stores it). The drain task waits up to 2s for that marker before writing `done`, so
  a window catching up at the end gets the kept text.
- **A stop during setup gives the question back.** ADK stores the question while it sets the
  run up, before `/run_sse`'s first frame. Closing `/run_sse` then cancels that setup outright
  (`producer_task.cancel()`), so the question is never stored and no abort marker comes. The stop
  still cuts `/run_sse` at once; the cancel endpoint then reads the session once and answers
  `{ questionStored }`: whether a user event from after the run's start (kept in the lock, so a
  process that doesn't hold the run can tell too) is stored. When it isn't, the window that
  pressed stop takes the question off the screen and puts its text (not its attachments) back in
  the input box, to edit and send again. The read can come a moment before ADK finishes a write
  already under way; the user then sees the question twice, which we accept over losing it. A
  failed read likewise counts as not stored. Only user events with content count: ADK's state
  PATCH also stores a user-authored event. ADK is unchanged.
- **The window shows a stop as done once the cancel answers.** The run's `end` still waits for
  ADK's abort marker (up to 2s, all of it when the stop cancelled setup and no marker comes), but
  the window that pressed stop doesn't wait for it: on the 202 it shows the run as stopped and
  ignores that run's late frames until its `end`. A send right after that would find the session
  still locked, so every stop sets the cancel key (not only one relayed to another process), and
  a start that finds the lock held by a run with its cancel key set waits for it to let go (up to
  5s) instead of answering 409. The lock is still only released once ADK has settled.
- **A stopped run's thoughts are not kept.** The plugin keeps answer text only. A thought
  summary that was streaming when the run stopped disappears once the run ends. That is
  acceptable: the next message makes the model think again anyway, and a kept thought would have
  no signature, which Claude (the writer) would likely reject when it is sent back on the next
  turn.

### Loading a session

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as BFF (RunBus)
    participant R as Redis
    participant A as ADK
    B->>S: GET /api/runs/:sid/events?since=<last event id>
    S->>A: GET session
    S-->>B: event: history (stored events after since)
    S->>R: XRANGE stream
    S-->>B: replay of the latest run: event: started, then its events<br/>(partials a stored event covers are dropped)
    S->>R: GET run lock (is a run still going?)
    S-->>B: event: synced {running}
    loop while the window is open
        S->>R: XREAD BLOCK (one per BFF process, all watched streams)
        R-->>S: new entries
        S-->>B: event: started / data: event ... / event: end
    end
```

ADK's session has the history: every complete event, including those the run in progress has
produced so far. Redis has the run in progress from its first event, partial text included. Together they bring a window that opens mid-run up to the same screen as
one that watched from the start. The feed never ends by itself: when any window starts the next
run, it writes to the same stream key this feed is already waiting on. That is how a message
sent in one window shows up in the others.

The rest follows from these two flows:

- Each open session page keeps one feed. On a dropped connection (network change, Cloud Run's
  900s request limit) it reconnects with `since`; the client keeps events by ADK event id, so
  repeats are harmless. Heartbeats every 20s keep Cloudflare from cutting a quiet feed.
- At a run's end the feed also sends stored events it didn't stream (a failed batch write,
  entries trimmed by `MAXLEN`, the abort marker), so the window ends with the full record.
- `StreamHub` serves all of a process's feeds with one `XREAD BLOCK` over every watched key,
  so Redis connections grow with BFF processes, not with tabs.
- A feed that sees the lock gone without a `done` entry ends the run as `interrupted` (its
  `RunBus` died). The window offers 重新提問 for `interrupted`, as any window does for a turn
  whose history ends without an answer.
- Writing session state during a run kills the run (`StaleSessionError`). Opening a session
  (`lastOpenedAt`) and renaming take the same lock briefly while they write, skip
  `lastOpenedAt` while a run holds it, and refuse a rename then.
- On SIGTERM the BFF interrupts its runs at once. The BFF and ADK are deployed together, so a
  redeploy interrupts runs either way.
- Redis is required; there is no path without it. Without `REDIS_URL`, or while Redis is
  unreachable, the routes answer 503: a send gives the draft back and the page says the chat
  is unavailable, while the feed keeps retrying. Redis commands don't queue while it is down, so
  nothing hangs on it. The old tab-bound `/api/run-sse` route was removed rather than kept as a
  fallback: two send paths that must behave the same, with only one of them exercised by the
  tests and previews, cost more to maintain than a Redis outage costs the chat.
- If the agent raises, `/run_sse` sends an `error` frame and ends normally; the run ends as
  `interrupted`.

### Why API routes, not server functions

The three endpoints (`start`, `events`, `cancel`) are TanStack Start API routes, not server
functions, because they rely on plain HTTP:

- `events` is a long-lived `text/event-stream` with heartbeats. The client reconnects with
  `?since=` when Cloud Run's request timeout closes it, and the route watches `request.signal`
  to stop watching Redis the moment the window goes away. Server functions stream through their
  own serialization, which hides all of that.
- The client branches on the status: 202 started, 409 another run holds the session (the draft
  goes back to the input), 503 unavailable, 401, 404. A server function turns errors into its
  own thrown shape.
- Closing a feed has to work. TanStack Start's server-function client swallows `AbortError`
  while it reads a stream, so aborting one never unblocks the reader; with `fetch`, the read
  throws at once. (This is also why the original `/api/run-sse` was an API route.)
- They can be read with `curl` or a plain `fetch`, frame by frame, which is how preview
  problems were diagnosed.

The cost is no end-to-end types: the client's `fetch` calls and frame parsing in `chatCache.ts`
are written by hand. Sign-in and the Redis check are a request middleware (`runsMiddleware`) that
each route lists, answering 401 or 503 before the handler runs. Calls that are a
plain request and response, such as writing session state, stay server functions.

### Who may touch a session

The routes don't check whether `sessionId` belongs to the user; each layer is keyed by user
instead, so another user's session can't be reached:

- **The user comes from the server only.** `runsMiddleware` resolves `userId` from the sign-in
  cookie. The browser sends only `sessionId`.
- **ADK keys sessions by user.** `/run_sse` and the session API look the session up by
  `(app, userId, sessionId)`; another user's session isn't found, and ADK answers 404. This
  relies on ADK's `auto_create_session` staying off (the default, and `adk/main.py` doesn't set
  it); with it on, an unknown `sessionId` would create an empty session for the caller instead.
- **Redis keys include the user** (`run:<user>:<session>`, and the stream and cancel keys), and
  so does `RunBus`'s map of the runs it holds.

Per route:

| Route    | Another user's `sessionId`                                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start`  | Takes the lock and clears the stream under the caller's own keys, then ADK answers 404; the lock is released and the route answers 404. Nothing of the other user's is touched. |
| `events` | Reads the session from ADK first; not found, so 404 before Redis is read.                                                                                                       |
| `cancel` | Looks only at the caller's own run map and lock key; no run there, so 404. ADK isn't asked.                                                                                     |

Session-state writes (renames, "opened" times) go through ADK's session API with the caller's
`userId` too. The tests fake ADK, so they don't cover ADK's 404; checking ownership in the BFF
as well would cost one more ADK request per send, and isn't needed while the above holds.

### What Redis stores, and why each key is needed

All keys are per session, prefixed `cofacts-ai:` and expiring, because the production Redis is
shared with rumors-line-bot and has no `maxmemory`. Redis holds only runs in progress; ADK's
database stays the record.

| Key                           | Holds                                                                                          | Written when                                                                                                    | Expires                                      | Why it's needed                                                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cofacts-ai:run:{u}:{sid}`    | the lock: `{runId, owner}` (`owner` is the holding `RunBus`), or `{stateWrite}` during a write | `start`; renewed by the holding `RunBus` every 10s; deleted at the run's end                                    | 30s unless renewed                           | One run per session across processes (a second `start` gets 409). Tells a feed whether a run is still going, so a run whose `RunBus` died is ended as `interrupted`. Keeps state writes from killing a run. |
| `cofacts-ai:stream:{u}:{sid}` | entries `{runId, type: started \| event \| done, partial, data}`                               | one `started` when ADK accepts the run, every `/run_sse` event (50ms batches), then one `done` with the outcome | 60s after the last renewal; 30s after `done` | The only place partial text exists before ADK stores the message: a window opening mid-run replays it from here. Every feed waits on this key, which is how all windows see the same run and the next one.  |
| `cofacts-ai:cancel:{u}:{sid}` | the `runId` to stop                                                                            | `POST .../cancel` on a process that doesn't own the run                                                         | 10 min; deleted at the run's end             | Only the `RunBus` holding the run can abort its `/run_sse` request; this is how a stop reaches it from another process.                                                                                     |

The stream is capped with `XADD MAXLEN ~ 20000`; what that trims is still sent at the run's end
from ADK's stored events.

### Consequences

- Good, because closing the tab, a phone going to sleep or a network change no longer loses
  the turn, and every window shows the same live output, including messages sent elsewhere.
- Good, because ADK is used through its public HTTP API and a documented plugin hook only.
- Good, because Cloud Run doesn't need to be limited to one instance.
- Bad, because a run left unwatched runs to the end and costs model calls; a 15-minute limit
  bounds it. There is no per-user concurrency limit.
- Bad, because a redeploy interrupts the turns in progress; users are asked to ask again.
- Bad, because Cloud Run needs CPU throttling off (instance-based billing), since the drain
  task works after its HTTP response has ended.
- Bad, because the chat now depends on Redis: while it is down, nobody can chat. Every
  environment, local development included, needs one.
- Bad, because on Cloud Run (dev.cofacts.ai and PR previews, not production) a run can be cut
  short once every window is closed: with no open request, Cloud Run may scale the instance in
  ([instance autoscaling](https://cloud.google.com/run/docs/about-instance-autoscaling)).
  Scale-in sends SIGTERM, so the run ends as `interrupted`. We accept this rather than set
  `minScale: 1`; production on GCE doesn't scale in.
- Bad, because stored history can't tell a user's stop from an interruption (ADK stores the
  same marker), so only a window that watched the end knows which it was.

## Confirmation

- `src/server/runs/__tests__/runBus.test.ts` (a real Redis via `TEST_REDIS_URL`, which CI provides,
  and a fake ADK): viewers from the start and mid-run, disconnects, 409, cancel on and off the
  holding `RunBus`, a dead `RunBus`, state writes, shutdown, the abort-marker wait; one feed across runs from
  different processes, `since`, catch-up at a run's end, feeds sharing the hub.
- `src/lib/__tests__/chatCache.runs.test.ts`: the client's merge, dedupe and reconnect rules.
- `adk/cofacts_ai/tests/test_keep_partial_plugin.py`: the plugin against a real ADK `Runner`
  and its abort path.

## Pros and Cons of the Options

### BFF drains `/run_sse`, Redis Streams carry the run (chosen)

- Good, because ADK is unchanged: no routes of ours on ADK's app, nothing reaching into
  `get_fast_api_app()`.
- Good, because everything about Redis lives in one language, next to the client it serves.
- Neutral, because a BFF restart now interrupts runs too; the BFF and ADK are always deployed
  together, so a redeploy already did.
- Bad, because of the workarounds for what ADK's HTTP API doesn't give: fetching the user
  message, and waiting for the abort marker before ending a stopped run.

### Drain inside the ADK process

Instead of the BFF holding `/run_sse`, add our own routes (start, events, cancel) to the
FastAPI app that ADK's `get_fast_api_app()` builds. A start route runs the agent through ADK's
`Runner` in an `asyncio` task that no request owns, writes each event to Redis the same way, and
the feed is served from there too. A prototype of this was built and compared with the chosen
design.

- Good, because the run and the session service live in one process, so ADK can store how the
  run ended (a stop or an interruption) together with the text typed so far, without a plugin
  or the wait for the abort marker.
- Good, because it needs no BFF code to drain or to fetch the user message.
- Bad, because ADK's app has no supported way to add routes that share its `Runner`; the
  prototype reached it through `get_fast_api_app()`'s internals, which an ADK upgrade could
  break.
- Bad, because the run logic (about 1,000 lines of Python) would sit inside ADK's server,
  coupled to how it is put together, rather than in our own server code.

### Run registry in the ADK process's memory

- Good, because there is nothing new to deploy.
- Bad, because viewers must reach the owning process: Cloud Run would have to run a single
  instance.
- Bad, because we would write our own fan-out, and viewers learn nothing when that process dies.

### Keep `/run_sse` per request and resume

- Good, because it's ADK's own mechanism.
- Bad, because, tried in practice, the resumed model sees "Invocation was aborted" and doesn't
  finish the work; and a second window still can't watch.

### A separate notification channel or polling, to wake idle windows

- Bad, because none of them replays what a window missed: the partial text of a run in
  progress, which only Redis holds, still needs Redis. The stream key a feed already waits on
  wakes it for the next run with nothing new to run.
- Bad, because `LISTEN` moves per-listener connections to Cloud SQL and caps payloads at 8KB;
  Pub/Sub is built for a subscription per service, not per tab; Cloudflare Queues deliver each
  message to one consumer; polling adds latency or load.

## More Information

- Design write-up (Chinese, with the same diagrams):
  <https://claude.ai/code/artifact/476433b8-0352-4ab0-9148-796630816d41>
- Not yet measured: the event loop, SQLAlchemy's pool and Vertex quotas under many simultaneous
  runs; Redis Cloud free-plan memory (30 MB, shared with the staging LINE bot) under load. If
  the free plan is too small, a `redis:alpine` sidecar with `maxScale 1` works with no code
  change.
- Production (GCE) needs `REDIS_URL=redis://redis:6379` in the frontend (`cofacts-ai`)
  service's env (cofacts/rumors-deploy#47), deployed before or with this change: without it
  the chat answers 503. The Cloud Run deploy fails when the `REDIS_URL` secret is empty.
- The BFF uses `redis` (node-redis), the client Redis recommends for new projects; ioredis is
  in best-effort maintenance.
