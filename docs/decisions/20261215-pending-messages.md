---
status: 'proposed'
date: 2026-12-15
decision-makers: MrOrz
consulted:
informed:
---

# Queue messages sent during a run in Redis, and let an ADK plugin inject them into the run

## Context and Problem Statement

While the writer works (often minutes: sub-agents, searches), the user thinks of something to add
or correct. Until now the chat refused: the input was disabled while a run streamed, and a second
`/start` got a 409. The user had to stop the run (losing its work) or wait. We want to send a
message while the run goes, have it read by the writer at its next step (within the turn), and
still show it as a normal user message afterwards.

Scope: BFF and browser (`src/`: `src/server/runs/`, `src/lib/chatCache.ts`, the chat components)
and ADK (a plugin, `adk/cofacts_ai/pending_messages_plugin.py`). Builds on
[background runs](20261114-background-runs-redis-streams.md) and the edit-by-rewind change
(`rewind_plugin.py`).

## Decision Drivers

- A run in progress cannot have its session written from outside: any write makes the run's next
  append fail with `StaleSessionError` (that is why session-state writes already wait for the lock).
- The injected message must be a stored event, so every later model call and every later turn
  rebuilds the same prompt (prompt cache and thinking blocks stay valid), and so it can be edited
  with the existing rewind.
- A message must never be lost or sent twice, whichever of "the run ends" and "the user sends"
  happens first.
- ADK 2.12 has no steering feature, and we avoid depending on private ADK properties.

## Considered Options

- A pending queue in Redis, injected by an ADK plugin in `before_model_callback`; the BFF starts a
  continuation run if messages are left at the end of a run
- Put the messages in ADK session state
- A request processor inserted before `contents`, by overriding `LlmAgent._llm_flow`
- Only queue until the run ends, then start a new run (no ADK change)
- ADK steering features

## Decision Outcome

Chosen option: "a pending queue in Redis, injected by an ADK plugin in `before_model_callback`,
with a BFF continuation run", because it is the only option that delivers the message within the
turn without writing the session from outside, and it degrades to the simple option when the
plugin has nothing to inject into.

How it works:

- **The queue** is a Redis list `cofacts-ai:pending:{user}:{sid}` (items `{id, parts, createdAt}`,
  text parts and `fileData` references, never base64; 24 h TTL). `POST /api/runs/:sid/start` while a run holds the lock does not 409
  any more: one Lua script checks the lock and pushes (`{queued: true, pendingId}`). Edits still
  stop the run, and drop the queue. `DELETE /api/runs/:sid/pending/:pendingId` takes a message
  back (404 when the run has taken it in already).
- **Every mutation writes a snapshot** of the whole list to the session's stream as a `pending`
  entry, in the same Lua script. Feeds send `event: pending` on open (read from the list) and for
  each new entry, so every window shows the same queue; snapshots replace, they never patch.
- **Injection**: before the writer's model call, the plugin takes all items (Lua), stores a user
  event, and writes it to the stream (plus a new snapshot). The event has a new invocation id and a
  timestamp just after the last stored event; `custom_metadata` names the run it joined
  (`cofacts_run_invocation_id`) and the items it carries (`cofacts_pending_ids`). Code that groups
  events by run uses `customMetadata.cofacts_run_invocation_id ?? invocationId` (the feed's
  catch-up, the browser's live run and `rebuildChatState`).
- **Continuation**: when a run completes or is stopped, the BFF runs one Lua script that either takes the
  remaining items and hands the lock over to the next run (SET to a new `runId`; the lock is never
  free in between, so a send cannot slip past), or releases the lock. The old run's `done` entry is
  written before the new run's `started`. Stopping with messages queued reads as "stop that,
  answer these instead", so a stop continues too. After an interruption (a redeploy, the time limit,
  an ADK error) nothing continues; the messages stay queued and go along with the user's next
  message (`start()` takes them first, as one user message).
- **Attachments** wait in the queue as references. When `/start` would queue a message with
  `inlineData` parts, the BFF first saves each file as an artifact of the session through ADK's
  `POST /apps/{app}/users/{user}/sessions/{sid}/artifacts` (named by the part's `displayName`, with
  the `user-upload-` prefix). That route writes the artifact service only, never the session, so
  it can't make the running invocation stale. Each inline part is replaced by what
  `SaveFilesAsArtifactsPlugin` would have made: the `[Uploaded Artifact: "<name>"]` text, then a
  `fileData {fileUri: canonicalUri, mimeType, displayName}`. Only then does the enqueue Lua script
  run; if the run ended meanwhile (it returns 0) a run starts with the same already-uploaded parts
  (the plugin passes `fileData` through, so nothing is uploaded twice). The injected event copies
  parts verbatim, which is why the queue must never hold base64.
  _Local development_: ADK's in-memory artifact service gives a `memory://` URI the model can't
  read; the plugin skips `fileData` for those too. Such a file stays `inlineData` in the queue item
  (bytes in Redis and in the stored event); it is for dev only and not an issue on GCS.
- **`fileData` from the browser is checked on every `/start`** (not for an edit, whose attachments
  come from ADK's stored copy): a withdrawn message is sent again by its references, and without a
  check a user could name another user's `gs://` object and have the verifier read it with the
  service account. The BFF takes `<filename>/<version>` from the URI's tail (the filename is the
  part's `displayName` when the URI ends with it, else the last path segment, so names with a `/`
  work), asks ADK `GET .../sessions/{sid}/artifacts/{name}/versions/{version}/metadata` for this
  user's session, and accepts only if the returned `canonicalUri` equals the given URI exactly;
  anything else (malformed, not found, other session or user, another bucket) is 400. No bucket
  setting is needed in the BFF, and so no deploy change. (The verifier's own check against the
  session's artifacts stays: this keeps junk out of the queue and the stored event.)
- **Withdrawing does not delete artifacts.** ADK's delete route removes a filename with all its
  versions, and the same `displayName` (say `user-upload-a.png`) can belong to another message of
  the session. The files stay under the session, as every upload does.
- **Browser**: the input holds `File | UploadedRef`. A message sent while a run goes shows as
  「上傳中」 (with local previews) until the server's item arrives. The window that sent a queued
  message keeps its `File`s by pending id, so withdrawing it restores them with previews; another
  window, or a reload, restores `UploadedRef`s from the item's `fileData` parts, which are sent
  again as references without uploading. Attaching, pasting and dropping stay open while a reply
  streams.

### Consequences

- Good, because the writer sees the message at its next model call, not after the whole turn; the
  user can withdraw or edit a message until then.
- Good, because the plugin is optional for correctness: with it absent or failing, the queue is
  still served by the continuation run.
- Bad, because ADK now needs `REDIS_URL` (and Redis reachable from the ADK container), so the plugin
  is a second writer of the stream, and the contract between it and the BFF (keys, Lua semantics,
  entry shapes) lives in two languages.
- Bad (unverified), because the prompt may contain two consecutive user turns (the original
  message, tool turns, then the injected one) that Claude via Vertex might handle differently from
  Gemini; to be checked on a preview deployment.
- Neutral, because the stream's `event` entries are written in 50 ms batches while the plugin
  writes at once, so an injected event can reach the stream before the event just before it.
  Consumers order complete events by `timestamp`; the BFF's catch-up still dedupes by id.

### Confirmation

`src/server/runs/__tests__/runBus.test.ts` (real Redis: queue, withdraw, the end-of-run race in both
orders, continuation (also after a stop), edit drops the queue, cross-process, feed open, an
injected event before its predecessor, attachments: upload then queue with no base64 in Redis, the
dev inline fallback, the run ending during the upload, and the `fileData` check), `src/lib/__tests__/chatCache.pending.test.ts`, the chat
component tests, and `adk/cofacts_ai/tests/test_pending_messages_plugin.py`.

## Pros and Cons of the Options

### Pending queue in Redis + plugin injection (chosen)

- Good, because the BFF and ADK already share Redis, and a list plus Lua gives the atomicity we need.
- Good, because the event is stored in the session, so history, edit and prompt caching just work.
- Bad, because ADK writes to the session (the event) and to the stream: two writers to keep in step.

### ADK session state

- Bad, because the BFF's write makes the run's next append raise `StaleSessionError`, and the
  in-memory session of a running invocation would never see it. Rejected.

### A request processor before `contents`, overriding `LlmAgent._llm_flow`

- Good, because it avoids storing the event separately from the prompt (no double write).
- Bad, because `_llm_flow` is a private property; an ADK upgrade can break it silently. Rejected.

### Only queue until the run ends

- Good, because it is simple and needs no ADK change.
- Bad, because the message is not read "within the turn"; a long turn makes the user wait for
  something they could have said earlier. Kept as the fallback (the continuation run).

### ADK steering features

- Bad, because there are none in ADK 2.12.

## More Information

- Contract shared by the BFF and the plugin: keys and Lua semantics are in
  `src/server/runs/keys.server.ts`; the event shape and metadata keys in `src/lib/runsApi.ts`.
- Revisit when ADK ships a steering feature, and when attachments are queued (PR3).
