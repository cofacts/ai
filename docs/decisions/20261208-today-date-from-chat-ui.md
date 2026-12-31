---
status: 'proposed'
date: 2026-12-08
decision-makers: MrOrz
---

# The chat UI tells the writer today's date in each message it sends

## Context and Problem Statement

The writer's instruction said `Today is {datetime.now().strftime("%Y-%m-%d")}` in an f-string.
Python evaluated it once, when `adk/cofacts_ai/agent.py` was imported, so the date stayed at the
day the process started: production said "today is 11/15" on 11/26
([#217](https://github.com/cofacts/ai/issues/217); also raised in the kb meeting notes of
2026-11-10, 2026-11-17 and 2026-12-01). The sub-agents had no date at all.

Wherever the date goes, it must not change what Claude has already cached for the writer: the
system instruction, the tools, and earlier turns (see
[writer on Claude Haiku](20261021-writer-on-claude-haiku.md)). Earlier turns must also stay
byte-identical because the writer replays Claude's signed thinking blocks.

Scope: the frontend (`src/lib/chatCache.ts`) and the writer's instruction. The sub-agents are
unchanged.

### Langfuse evidence

- [cofacts.ai session `eb88534b-f39a-4a53-bc53-e87a2f2d355d`](https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/eb88534b-f39a-4a53-bc53-e87a2f2d355d)
  (2026-12-06) — the verifier, which had no date, called real recent sources "dated in the future"
  and lost a round over it.

## Decision Drivers

- Nothing in the system instruction or in earlier turns may change from one request or day to the
  next.
- The writer must get the date of the moment, not of process start.
- Keep the change small. The stale date in the instruction was the real problem.

## Considered Options

1. Keep the date in the writer's instruction, computed per request.
2. A before-model callback that appends today's date to the newest user message only.
3. A before-model callback on every agent that appends to each user message the date it was sent,
   taken from its session event's timestamp. (The first version of
   [#226](https://github.com/cofacts/ai/pull/226).)
4. An ADK plugin (`on_user_message_callback`) that writes the date into the user message before it
   is stored, so it is part of session history.
5. The chat UI adds a date part to each message it sends, and hides that part when it shows
   history.

## Decision Outcome

Chosen option: 5, because it is the smallest change that gives the writer the date of the
moment without touching anything Claude has cached. The date is stored with the message, so an
earlier turn never changes. The ADK side keeps no date logic at all (since 2026-12-23 it does for the
proofreaders, see More Information).

`sendChatMessage` appends `[SYSTEM] This message was sent at <Date.prototype.toString()>.` to the
parts it sends, e.g. `… sent at Tue Dec 08 2026 01:52:52 GMT+0800 (台北標準時間).` The clock and
time zone are the user's own: the user is the one sitting at the computer, and "today" in the chat
means their today. The format is left to the browser: the note is written once and stored with its
message, so neither the time of day nor the wording can disturb the cache, and the UI recognises
the part by its fixed prefix alone.
The message shown in the chat has no such part, and `applyEventToState` strips it when history is
loaded, next to the `SaveFilesAsArtifactsPlugin` placeholder it already strips. The writer's
instruction just loses its date; it does not explain the note, which the model reads on its own.

### Consequences

- Good, because the system instruction no longer contains a date, so it is the same bytes on every
  day and after every restart.
- Good, because the note is part of the stored message: every later request carries the same
  bytes for that turn, so the prompt cache and the replayed thinking blocks stay valid.
- Neutral, because sub-agents get no date of their own. Each AgentTool call is a fresh session
  that sees only the writer's request; when a date matters to a sub-agent, the writer is expected
  to put it in the request. Since 2026-12-23 the proofreaders do get one, see More Information.
- Neutral, because the date comes from the user's clock, so a wrong computer clock gives a wrong
  date.
- Bad, because a client that is not the chat UI (an experiment script, an eval) sends no date
  unless it adds the same part itself. Experiments rarely depend on today's date.
- Bad, because sessions from before this change have no notes on their earlier messages. Only the
  messages they send from now on carry a date.

## Confirmation

`src/lib/__tests__/chatCache.test.ts` checks the part's text and that it is removed from a user
message loaded from history, while user text that only mentions it is kept.

## Pros and Cons of the Options

### 1. Date in the instruction, computed per request

- Good, because it is a one-line fix (an `InstructionProvider` instead of an f-string).
- Bad, because the system instruction changes at midnight, and Claude's cache of the system
  instruction, the tools and the whole conversation is lost for every session.

### 2. Callback that dates the newest user message only

- Good, because the system instruction and tools stay cached.
- Bad, because on the next turn the previous message loses its date. That changes an earlier turn,
  so everything cached after it must be written again, and Claude rejects the replayed thinking
  blocks. In the Exp4c experiment (writer on Haiku 5.5 through the Anthropic API directly), 2 of 72
  multi-turn sessions failed with a 400 "invalid thinking-block signature / prefix mismatch" for
  exactly this reason. Whether Vertex AI enforces the same check was not tested.

### 3. Callback that dates every user message from its event's timestamp

- Good, because a message's date only depends on stored history, so earlier turns never change.
- Good, because the sub-agents get the date too.
- Bad, because the request's contents carry no link to the events they came from: the callback has
  to pair the request's user messages with the session's user events by position, counting from
  the newest. That holds only as long as ADK includes every user event in the request; compaction
  or a rewind would shift the dates.
- Bad, because it adds a callback to all seven agents for a fact only the writer needs.

### 4. Plugin that writes the date into the stored message

- Good, because the date is stored once and needs no pairing, and AgentTool passes the app's
  plugins on to sub-agents, so they get it too.
- Bad, because both the ADK and the UI change: the UI must hide the stored note anyway.
- Bad, because ADK stops a plugin hook at the first plugin that returns a value, and
  `SaveFilesAsArtifactsPlugin` always returns one. The date plugin has to come first and change the
  message in place, an ordering rule that is easy to break.
- Bad, because the date is the server's, not the user's.

### 5. The chat UI adds the date (chosen)

See Decision Outcome.

## More Information

- Issue: [#217](https://github.com/cofacts/ai/issues/217). PR:
  [#226](https://github.com/cofacts/ai/pull/226).
- Revisit if sub-agents keep misjudging dates because the writer does not pass the date on, or if
  something other than the chat UI becomes a main client of the writer.
- 2026-12-23: the proofreaders did keep misjudging dates
  ([#255](https://github.com/cofacts/ai/issues/255)), so they now get today's date in Taiwan from a
  before-model callback (`append_today` in `adk/cofacts_ai/agent.py`). Each proofreader call is a
  new one-message session on Gemini, so this changes no cached turn.
