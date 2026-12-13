"""PendingMessagesPlugin against a real Redis, Runner, DatabaseSessionService (sqlite)."""

import json
import os
import uuid
from types import SimpleNamespace

import pytest
import redis.asyncio as redis
from google.adk.agents import LlmAgent
from google.adk.apps import App
from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_response import LlmResponse
from google.adk.runners import Runner
from google.adk.sessions import DatabaseSessionService
from google.adk.tools.agent_tool import AgentTool
from google.genai import types

from cofacts_ai.agent_names import AI_WRITER_NAME
from cofacts_ai.pending_messages_plugin import (
    PENDING_IDS_KEY,
    RUN_INVOCATION_KEY,
    PendingMessagesPlugin,
    lock_key,
    pending_key,
    stream_key,
)
from cofacts_ai.writer_request import prepare_writer_request

TEST_REDIS_URL = os.environ.get("TEST_REDIS_URL")
pytestmark = pytest.mark.skipif(
    not TEST_REDIS_URL, reason="TEST_REDIS_URL is not set (needs a real Redis)"
)

USER = "u"
INJECTED = "追加訊息：請改查衛福部公告"


def _fc(name: str, id: str) -> LlmResponse:
    return LlmResponse(
        content=types.Content(
            role="model",
            parts=[
                types.Part(function_call=types.FunctionCall(id=id, name=name, args={}))
            ],
        )
    )


def _text(t: str) -> LlmResponse:
    return LlmResponse(content=types.Content(role="model", parts=[types.Part(text=t)]))


class ScriptedModel(BaseLlm):
    model: str = "fake"
    script: list = []
    seen: list = []

    async def generate_content_async(self, llm_request, stream=False):
        self.seen.append(
            [c.model_dump(mode="json", exclude_none=True) for c in llm_request.contents]
        )
        yield self.script[len(self.seen) - 1]


def _item(text: str, id: str | None = None) -> str:
    return json.dumps(
        {"id": id or uuid.uuid4().hex, "parts": [{"text": text}], "createdAt": 1.0}
    )


def _count_text(contents, text):
    return sum(1 for c in contents for p in c.get("parts", []) if p.get("text") == text)


def _shape(contents):
    return [
        (
            c["role"],
            [
                "fc"
                if "function_call" in p
                else "fr"
                if "function_response" in p
                else p.get("text")
                for p in c["parts"]
            ],
        )
        for c in contents
    ]


@pytest.fixture
async def r():
    client = redis.Redis.from_url(str(TEST_REDIS_URL), decode_responses=True)
    yield client
    await client.aclose()


async def _setup(tmp_path, r, *, script, with_agent_tool=False):
    plugin = PendingMessagesPlugin()
    writer_model = ScriptedModel(script=script, seen=[])
    sub_model = ScriptedModel(script=[_text("sub-done")], seen=[])
    sub = LlmAgent(name="sub_agent", model=sub_model, instruction="s", description="s")
    env = SimpleNamespace()

    def tool_a() -> dict:
        """a"""
        return {"ok": "a"}

    def tool_b() -> dict:
        """b"""
        return {"ok": "b"}

    tools = [tool_a, tool_b] + ([AgentTool(agent=sub)] if with_agent_tool else [])
    writer = LlmAgent(
        name=AI_WRITER_NAME,
        model=writer_model,
        instruction="w",
        tools=tools,
        before_model_callback=prepare_writer_request,
    )
    svc = DatabaseSessionService(f"sqlite+aiosqlite:///{tmp_path}/s.db")
    runner = Runner(
        app=App(name="pm", root_agent=writer, plugins=[plugin]), session_service=svc
    )
    session = await svc.create_session(app_name="pm", user_id=USER)
    env.plugin, env.runner, env.svc, env.session = plugin, runner, svc, session
    env.wm, env.sm, env.r = writer_model, sub_model, r
    env.pk = pending_key(USER, session.id)
    env.sk = stream_key(USER, session.id)
    env.lk = lock_key(USER, session.id)
    await r.delete(env.pk, env.sk, env.lk)
    return env


async def _run(env):
    async for _ in env.runner.run_async(
        user_id=USER,
        session_id=env.session.id,
        new_message=types.Content(role="user", parts=[types.Part(text="hi")]),
    ):
        pass


@pytest.fixture(autouse=True)
def _redis_env(monkeypatch):
    monkeypatch.setenv("REDIS_URL", TEST_REDIS_URL or "")


SCRIPT3 = [_fc("tool_a", "c1"), _fc("tool_b", "c2"), _text("final")]


def _hook_on_tool_a(env, fn):
    """Run fn (async) right before the writer's second model call, via a plugin hook."""
    orig = env.plugin.before_model_callback
    calls = {"n": 0}

    async def wrapped(*, callback_context, llm_request):
        if callback_context.agent_name == AI_WRITER_NAME:
            calls["n"] += 1
            if calls["n"] == 2:
                await fn()
        return await orig(callback_context=callback_context, llm_request=llm_request)

    env.plugin.before_model_callback = wrapped


async def test_injects_once_and_writes_stream(tmp_path, r):
    env = await _setup(tmp_path, r, script=SCRIPT3)
    await r.set(env.lk, json.dumps({"runId": "run-1", "owner": "x"}))
    item_id = "p1"

    async def push():
        await r.rpush(env.pk, _item(INJECTED, item_id))

    _hook_on_tool_a(env, push)
    await _run(env)

    c1, c2, c3 = env.wm.seen
    assert _count_text(c1, INJECTED) == 0
    assert _count_text(c2, INJECTED) == 1
    assert _count_text(c3, INJECTED) == 1

    stored = await env.svc.get_session(
        app_name="pm", user_id=USER, session_id=env.session.id
    )
    kinds = []
    for e in stored.events:
        p = e.content.parts[0]
        kinds.append(
            "FC"
            if p.function_call
            else "FR"
            if p.function_response
            else "INJ"
            if p.text == INJECTED
            else f"{e.author}:{p.text}"
        )
    assert kinds == [
        "user:hi",
        "FC",
        "FR",
        "INJ",
        "FC",
        "FR",
        f"{AI_WRITER_NAME}:final",
    ]
    inj = stored.events[3]
    assert inj.invocation_id.startswith("e-")
    assert inj.invocation_id != stored.events[0].invocation_id
    assert inj.custom_metadata == {
        RUN_INVOCATION_KEY: stored.events[0].invocation_id,
        PENDING_IDS_KEY: [item_id],
    }

    assert await r.llen(env.pk) == 0
    entries = await r.xrange(env.sk)
    assert [f["type"] for _, f in entries] == ["event", "pending"]
    ev, snap = entries[0][1], entries[1][1]
    assert ev["runId"] == snap["runId"] == "run-1"
    assert ev["partial"] == snap["partial"] == "0"
    data = json.loads(ev["data"])
    assert data["author"] == "user"
    assert data["invocationId"] == inj.invocation_id
    assert data["content"]["parts"][0]["text"] == INJECTED
    assert data["customMetadata"][PENDING_IDS_KEY] == [item_id]
    assert data["customMetadata"][RUN_INVOCATION_KEY] == stored.events[0].invocation_id
    assert json.loads(snap["data"]) == []
    assert await r.ttl(env.sk) > 0


async def test_multiple_items_in_order_one_event(tmp_path, r):
    env = await _setup(tmp_path, r, script=SCRIPT3)

    async def push():
        await r.rpush(env.pk, _item("one", "a"), _item("two", "b"))

    _hook_on_tool_a(env, push)
    await _run(env)
    c2 = env.wm.seen[1]
    assert _shape(c2)[-1] == ("user", ["one", "two"])
    entries = await r.xrange(env.sk)
    assert json.loads(entries[0][1]["data"])["customMetadata"][PENDING_IDS_KEY] == [
        "a",
        "b",
    ]
    assert entries[0][1]["runId"] == ""  # no lock held


async def test_reload_prefix_matches_next_turn(tmp_path, r):
    env = await _setup(tmp_path, r, script=SCRIPT3 + [_text("turn2")])

    async def push():
        await r.rpush(env.pk, _item(INJECTED))

    _hook_on_tool_a(env, push)
    await _run(env)
    stored = await env.svc.get_session(
        app_name="pm", user_id=USER, session_id=env.session.id
    )
    ts = [e.timestamp for e in stored.events]
    assert ts == sorted(ts)
    await _run(env)
    in_run = _shape(env.wm.seen[2])
    turn2 = _shape(env.wm.seen[3])[: len(in_run)]
    assert in_run == turn2


async def test_sub_agent_does_not_consume(tmp_path, r):
    env = await _setup(
        tmp_path,
        r,
        script=[_fc("sub_agent", "c1"), _text("final")],
        with_agent_tool=True,
    )
    orig_calls = []

    # Queue the item right when the sub-agent is about to call its model.
    plugin = env.plugin
    orig = plugin.before_model_callback

    async def wrapped(*, callback_context, llm_request):
        if callback_context.agent_name == "sub_agent":
            orig_calls.append(await r.llen(env.pk))
            await r.rpush(env.pk, _item(INJECTED))
        return await orig(callback_context=callback_context, llm_request=llm_request)

    plugin.before_model_callback = wrapped
    await _run(env)
    assert INJECTED not in json.dumps(env.sm.seen, ensure_ascii=False)
    assert _count_text(env.wm.seen[1], INJECTED) == 1
    assert await r.llen(env.pk) == 0


async def test_empty_list_no_event_no_stream(tmp_path, r):
    env = await _setup(tmp_path, r, script=SCRIPT3)
    await _run(env)
    stored = await env.svc.get_session(
        app_name="pm", user_id=USER, session_id=env.session.id
    )
    assert all(
        not (e.custom_metadata or {}).get(PENDING_IDS_KEY) for e in stored.events
    )
    assert await r.exists(env.sk) == 0


async def test_inert_without_redis_url(tmp_path, r, monkeypatch):
    env = await _setup(tmp_path, r, script=SCRIPT3)
    await r.rpush(env.pk, _item(INJECTED))
    monkeypatch.delenv("REDIS_URL")
    await _run(env)
    assert INJECTED not in json.dumps(env.wm.seen, ensure_ascii=False)
    assert await r.llen(env.pk) == 1
    assert await r.exists(env.sk) == 0


async def test_item_pushed_between_scripts_is_in_snapshot(tmp_path, r):
    env = await _setup(tmp_path, r, script=SCRIPT3)
    await r.rpush(env.pk, _item(INJECTED, "first"))
    late = _item("late", "late")
    orig_append = env.svc.append_event

    async def append_then_push(session, event):
        out = await orig_append(session, event)
        if (event.custom_metadata or {}).get(PENDING_IDS_KEY):
            await r.rpush(env.pk, late)
        return out

    env.svc.append_event = append_then_push
    await _run(env)
    # taken before call 1 (injected there), "late" arrives after it is taken
    entries = await r.xrange(env.sk)
    snaps = [json.loads(f["data"]) for _, f in entries if f["type"] == "pending"]
    assert snaps[0] == [json.loads(late)]


async def test_append_failure_restores_items_at_head(tmp_path, r):
    env = await _setup(tmp_path, r, script=SCRIPT3)
    a, b, c = _item("a", "a"), _item("b", "b"), _item("c", "c")
    await r.rpush(env.pk, a, b)
    orig_append = env.svc.append_event

    pushed = []

    async def failing_append(session, event):
        if (event.custom_metadata or {}).get(PENDING_IDS_KEY):
            if not pushed:
                pushed.append(1)
                await r.rpush(env.pk, c)  # queued while we were working
            raise RuntimeError("db down")
        return await orig_append(session, event)

    env.svc.append_event = failing_append
    await _run(env)  # the run itself carries on
    assert await r.lrange(env.pk, 0, -1) == [a, b, c]
    assert await r.ttl(env.pk) > 0
    assert await r.exists(env.sk) == 0


def test_inject_timestamp_step_survives_microsecond_storage():
    """Regression: +1e-6 can round onto the previous event's stored microsecond.

    1780000000.0737195 is a value where it does; the event then ties with the
    function response before it and sorts by random id (flaky CI ordering).
    """
    from google.adk.sessions.schemas.shared import timestamp_to_utc_datetime

    from cofacts_ai.pending_messages_plugin import INJECT_TIMESTAMP_STEP_S

    t = 1780000000.0737195
    assert timestamp_to_utc_datetime(t) == timestamp_to_utc_datetime(t + 1e-6)
    assert timestamp_to_utc_datetime(t) < timestamp_to_utc_datetime(
        t + INJECT_TIMESTAMP_STEP_S
    )
