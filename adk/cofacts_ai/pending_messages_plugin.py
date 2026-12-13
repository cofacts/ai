"""Deliver messages the user sent while a run was going, into that run.

While a run holds a session, the web app (BFF) queues new user messages in a
Redis list instead of rejecting them. When the run ends, the BFF starts a
continuation run with them. This plugin is the faster path: before the writer's
next model call, it takes the queued messages and puts them into the prompt, so
the writer reads them at its next step instead of after it has finished.

Why a plugin's ``before_model_callback``, and not session state or a custom
flow: the BFF cannot write session state while a run is going (the run's
session object would raise ``StaleSessionError`` on its next append, and an
in-memory session would never see it), and the Redis list is the one place
both processes can reach. ``before_model_callback`` is the point where the
prompt is still open for change, without depending on ``LlmAgent``'s private
flow. Plugin callbacks run before the agent's own ``before_model_callback``
(``prepare_writer_request``), which then sees the injected message.

Only the writer is served. ``AgentTool`` sub-runners inherit plugins, and a
sub-agent that took the messages would hide them from the writer; sub-agents
also run on an ``InMemorySessionService``, where the event would be lost, so
that is refused too.

The injected message is a stored ``user`` event, so every later call of the run
rebuilds it into the same place in the prompt (the writer's prompt cache and
thinking blocks stay valid). Two details make that true:

- ``timestamp``: the model response event of the call that is about to be made
  was created, and stamped, before this callback. ``DatabaseSessionService``
  reads events back ordered by timestamp, so an unadjusted injected event
  would sort after that response on reload and the next turn's prompt would
  differ from the in-run prompt. It is stamped just after the last stored
  event instead, by ``INJECT_TIMESTAMP_STEP_S``: the database keeps
  microseconds, and at today's epoch a float ``+ 1e-6`` can be under a
  microsecond, round onto the previous event's value and lose the tie (ties
  break on the random event id).
- ``invocation_id``: a NEW id, not the run's. Rewind works per invocation, so
  editing the injected message rewinds to just before it and keeps the tool
  results that came earlier in the run. The run it belongs to is in
  ``custom_metadata[cofacts_run_invocation_id]`` for code that groups by run.
  ``branch`` is left unset.

The event never passes through ``/run_sse`` (it is created here, not yielded
by the agent), so this plugin writes it to the session's Redis stream itself,
for the BFF's feeds to relay. The BFF batches its own writes by 50 ms, so this
entry can land in the stream BEFORE the function response that precedes it;
consumers order complete events by ``timestamp``.

Every change to the pending list writes a ``pending`` snapshot entry to the
stream in the same Lua script, so the latest snapshot always matches the list.
Taking the list is two scripts, because the session append sits between them:
the first takes the items (no snapshot), the second writes the ``event`` entry
and a snapshot of whatever the list holds by then (the user may have queued
more meanwhile).

Failures never lose messages. If anything before the event is stored fails,
the items are put back at the head of the list (the BFF then delivers them at
run end). Once the event is stored, the items are no longer pending; a failed
stream write is only retried once, and the BFF's feed backfills events it did
not see when the run ends.

With ``REDIS_URL`` unset the plugin does nothing, and queued messages are
delivered only when the run ends.
"""

from __future__ import annotations

import json
import logging
import os
import uuid
from typing import Any, Optional

import redis.asyncio as redis
from google.adk.agents.callback_context import CallbackContext
from google.adk.events.event import Event
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.adk.plugins.base_plugin import BasePlugin
from google.adk.sessions import InMemorySessionService
from google.genai import types

from .agent_names import AI_WRITER_NAME

logger = logging.getLogger(__name__)

# The other side of these lives in src/server/runs/keys.server.ts (keys and
# limits) and src/lib/runsApi.ts (metadata names). Keep them in step.
KEY_PREFIX = "cofacts-ai"
RUN_INVOCATION_KEY = "cofacts_run_invocation_id"
PENDING_IDS_KEY = "cofacts_pending_ids"
# LIMITS.streamMaxLen / LIMITS.streamTtlS in keys.server.ts.
# 2 µs, not 1: see the module docstring. Still far below the gap to the model
# response that follows (that gap includes a database write).
INJECT_TIMESTAMP_STEP_S = 2e-6

STREAM_MAX_LEN = 20_000
STREAM_MIN_TTL_S = 60
# Same as the BFF's TTL for the pending list, renewed on every write.
PENDING_TTL_S = 86_400


def lock_key(user_id: str, session_id: str) -> str:
    return f"{KEY_PREFIX}:run:{user_id}:{session_id}"


def stream_key(user_id: str, session_id: str) -> str:
    return f"{KEY_PREFIX}:stream:{user_id}:{session_id}"


def pending_key(user_id: str, session_id: str) -> str:
    return f"{KEY_PREFIX}:pending:{user_id}:{session_id}"


# KEYS: lock, pending. Takes every item and returns them with the lock's JSON
# (false when nobody holds the lock). Empty list: returns false, touches nothing.
TAKE_PENDING_LUA = """
local items = redis.call('LRANGE', KEYS[2], 0, -1)
if #items == 0 then
  return false
end
redis.call('DEL', KEYS[2])
return {items, redis.call('GET', KEYS[1])}
"""

# KEYS: stream, pending. ARGV: runId, event JSON, maxlen, min ttl.
# Writes the injected event, then a snapshot of the current list. The TTL is
# only raised, never shortened (EXPIRE GT needs Redis 7); a key without a TTL
# (just created, TTL -1) gets one too.
WRITE_STREAM_LUA = """
redis.call('XADD', KEYS[1], 'MAXLEN', '~', ARGV[3], '*',
  'runId', ARGV[1], 'type', 'event', 'partial', '0', 'data', ARGV[2])
local snapshot = '[' .. table.concat(redis.call('LRANGE', KEYS[2], 0, -1), ',') .. ']'
redis.call('XADD', KEYS[1], 'MAXLEN', '~', ARGV[3], '*',
  'runId', ARGV[1], 'type', 'pending', 'partial', '0', 'data', snapshot)
local ttl = redis.call('TTL', KEYS[1])
if ttl < tonumber(ARGV[4]) then
  redis.call('EXPIRE', KEYS[1], ARGV[4])
end
return 1
"""

# KEYS: pending. ARGV: ttl, items (given tail first, so the first ends up at
# the head). Puts items back in front of anything queued since they were taken.
RESTORE_PENDING_LUA = """
redis.call('LPUSH', KEYS[1], unpack(ARGV, 2))
redis.call('EXPIRE', KEYS[1], ARGV[1])
return 1
"""


class PendingMessagesPlugin(BasePlugin):
    def __init__(self) -> None:
        super().__init__(name="pending_messages")
        self._client: Optional[redis.Redis] = None
        self._scripts: dict[str, Any] = {}
        self._warned_inert = False

    def _redis(self) -> Optional[redis.Redis]:
        if self._client is not None:
            return self._client
        url = os.environ.get("REDIS_URL")
        if not url:
            if not self._warned_inert:
                self._warned_inert = True
                logger.info(
                    "REDIS_URL is not set: messages sent during a run are delivered "
                    "when the run ends, not injected into it."
                )
            return None
        self._client = redis.Redis.from_url(url, decode_responses=True)
        self._scripts = {
            "take": self._client.register_script(TAKE_PENDING_LUA),
            "write": self._client.register_script(WRITE_STREAM_LUA),
            "restore": self._client.register_script(RESTORE_PENDING_LUA),
        }
        return self._client

    async def before_model_callback(
        self, *, callback_context: CallbackContext, llm_request: LlmRequest
    ) -> Optional[LlmResponse]:
        if callback_context.agent_name != AI_WRITER_NAME:
            return None
        ic = callback_context.get_invocation_context()
        if isinstance(ic.session_service, InMemorySessionService):
            return None
        if self._redis() is None:
            return None
        try:
            await self._inject(ic, llm_request)
        except Exception:
            logger.exception("Injecting pending messages failed; skipping")
        return None

    async def _inject(self, ic, llm_request: LlmRequest) -> None:
        session = ic.session
        taken = await self._scripts["take"](
            keys=[
                lock_key(session.user_id, session.id),
                pending_key(session.user_id, session.id),
            ]
        )
        if not taken:
            return
        raw_items, raw_lock = taken
        try:
            items = [json.loads(raw) for raw in raw_items]
            parts = [
                types.Part.model_validate(part)
                for item in items
                for part in item["parts"]
            ]
            event = Event(
                author="user",
                content=types.Content(role="user", parts=parts),
                invocation_id="e-" + uuid.uuid4().hex,
                custom_metadata={
                    RUN_INVOCATION_KEY: ic.invocation_id,
                    PENDING_IDS_KEY: [item["id"] for item in items],
                },
            )
            if session.events:
                event.timestamp = session.events[-1].timestamp + INJECT_TIMESTAMP_STEP_S
            await ic.session_service.append_event(session, event)
        except Exception:
            await self._restore(session, raw_items)
            raise

        # The event is stored: the items are delivered. Only the prompt and
        # the stream remain, and neither may undo that.
        assert event.content is not None
        llm_request.contents.append(event.content)
        run_id = ""
        if raw_lock:
            try:
                run_id = json.loads(raw_lock).get("runId") or ""
            except (ValueError, AttributeError):
                pass
        for attempt in (1, 2):
            try:
                await self._scripts["write"](
                    keys=[
                        stream_key(session.user_id, session.id),
                        pending_key(session.user_id, session.id),
                    ],
                    args=[
                        run_id,
                        event.model_dump_json(by_alias=True, exclude_none=True),
                        STREAM_MAX_LEN,
                        STREAM_MIN_TTL_S,
                    ],
                )
                break
            except Exception:
                logger.exception(
                    "Writing injected event to the stream failed (attempt %d)", attempt
                )

    async def _restore(self, session, raw_items: list[str]) -> None:
        try:
            await self._scripts["restore"](
                keys=[pending_key(session.user_id, session.id)],
                args=[PENDING_TTL_S, *reversed(raw_items)],
            )
        except Exception:
            logger.exception(
                "Putting pending messages back failed; %d lost: %r",
                len(raw_items),
                raw_items,
            )
