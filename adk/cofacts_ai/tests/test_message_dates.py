"""Tests for `inject_message_dates` (issue #217: the AI did not know today's date).

The date used to be baked into the writer's instruction at import time, so a
long-running process kept reporting the day it started. These tests move the
clock after the agent module is imported and check that every agent -- the
writer and its AgentTool sub-agents -- is told the date of the moment, while
the system instruction and earlier messages stay byte-for-byte the same so the
cached prompt prefix survives the day change.
"""

import re
from datetime import datetime
from types import SimpleNamespace
from typing import AsyncGenerator, Callable, cast

import pytest
from google.adk.agents import LlmAgent
from google.adk.agents.callback_context import CallbackContext
from google.adk.events.event import Event
from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.adk.platform import time as platform_time
from google.adk.runners import InMemoryRunner
from google.adk.tools.agent_tool import AgentTool
from google.genai import types as genai_types

from cofacts_ai import agent as agent_module
from cofacts_ai.message_dates import TAIPEI, date_note, inject_message_dates


def ts(day: str, hour: int = 12) -> float:
    """A timestamp at `hour` o'clock Taipei time on `day` (YYYY-MM-DD)."""
    return (
        datetime.fromisoformat(f"{day}T{hour:02d}:00:00")
        .replace(tzinfo=TAIPEI)
        .timestamp()
    )


def user_text(text: str) -> genai_types.Content:
    return genai_types.Content(role="user", parts=[genai_types.Part(text=text)])


def function_response() -> genai_types.Content:
    return genai_types.Content(
        role="user",
        parts=[
            genai_types.Part(
                function_response=genai_types.FunctionResponse(
                    name="verifier", response={"content": "ok"}
                )
            )
        ],
    )


def make_context(*events: Event) -> CallbackContext:
    return cast(
        CallbackContext, SimpleNamespace(session=SimpleNamespace(events=list(events)))
    )


def user_event(content: genai_types.Content, timestamp: float) -> Event:
    return Event(
        author="user", invocation_id="inv", content=content, timestamp=timestamp
    )


def texts(content: genai_types.Content) -> list[str]:
    return [p.text for p in content.parts or [] if p.text is not None]


class TestDateNote:
    def test_uses_the_taipei_date_not_utc(self):
        # 01:00 in Taipei on 12-07 is still 12-06 in UTC.
        assert date_note(ts("2026-12-07", hour=1)) == (
            "[SYSTEM] This message was sent on 2026-12-07 (Asia/Taipei)."
        )

    def test_has_no_time_of_day(self):
        assert date_note(ts("2026-12-07", hour=1)) == date_note(
            ts("2026-12-07", hour=23)
        )


class TestInjectMessageDates:
    def test_each_human_message_gets_its_own_send_date(self):
        first, second = user_text("first"), user_text("second")
        request = LlmRequest(contents=[first, function_response(), second])
        context = make_context(
            user_event(user_text("first"), ts("2026-11-15")),
            Event(author="writer", invocation_id="inv", content=function_response()),
            user_event(user_text("second"), ts("2026-11-26")),
        )

        inject_message_dates(context, request)

        assert texts(request.contents[0]) == ["first", date_note(ts("2026-11-15"))]
        assert texts(request.contents[1]) == []  # function responses are not dated
        assert texts(request.contents[2]) == ["second", date_note(ts("2026-11-26"))]

    def test_messages_missing_from_the_request_are_paired_from_the_end(self):
        # The oldest event is not in the request; the newest pairings must hold.
        request = LlmRequest(contents=[user_text("second"), user_text("third")])
        context = make_context(
            user_event(user_text("first"), ts("2026-11-01")),
            user_event(user_text("second"), ts("2026-11-02")),
            user_event(user_text("third"), ts("2026-11-03")),
        )

        inject_message_dates(context, request)

        assert texts(request.contents[0])[-1] == date_note(ts("2026-11-02"))
        assert texts(request.contents[1])[-1] == date_note(ts("2026-11-03"))

    def test_without_session_events_the_latest_message_is_dated_now(self):
        request = LlmRequest(contents=[user_text("old"), user_text("new")])
        platform_time.set_time_provider(lambda: ts("2026-12-06"))
        try:
            inject_message_dates(make_context(), request)
        finally:
            platform_time.reset_time_provider()

        assert texts(request.contents[0]) == ["old"]
        assert texts(request.contents[1]) == ["new", date_note(ts("2026-12-06"))]

    def test_does_not_touch_the_stored_event(self):
        stored = user_text("hello")
        # ADK hands callbacks a copy of each content with its own parts list.
        request = LlmRequest(
            contents=[stored.model_copy(update={"parts": list(stored.parts or [])})]
        )

        inject_message_dates(
            make_context(user_event(stored, ts("2026-12-07"))), request
        )

        assert texts(stored) == ["hello"]


def all_agents() -> list[LlmAgent]:
    """The writer and every sub-agent it calls as an AgentTool."""
    agents = [agent_module.ai_writer]
    for tool in agent_module.ai_writer.tools:
        if isinstance(tool, AgentTool):
            assert isinstance(tool.agent, LlmAgent)
            agents.append(tool.agent)
    return agents


def test_every_agent_runs_the_callback():
    agents = all_agents()
    assert {a.name for a in agents} == {
        "writer",
        "investigator",
        "verifier",
        "proofreader_kmt",
        "proofreader_dpp",
        "proofreader_tpp",
        "proofreader_minor_parties",
    }
    for agent in agents:
        callbacks = agent.before_model_callback
        if not isinstance(callbacks, list):
            callbacks = [callbacks]
        assert inject_message_dates in callbacks, agent.name


def test_no_instruction_carries_a_date():
    agents = all_agents()
    for agent in agents:
        instruction = agent.instruction
        assert isinstance(instruction, str), agent.name
        # Fixed text only: a date here would be frozen at import time and
        # would change the cached prefix whenever the process restarts.
        assert not re.search(r"\b20\d\d-\d\d-\d\d\b", instruction), agent.name


class ScriptedModel(BaseLlm):
    """Records each request and answers with the next scripted response."""

    model: str = "scripted"
    requests: list[LlmRequest] = []
    script: Callable[[LlmRequest], LlmResponse]

    async def generate_content_async(
        self, llm_request: LlmRequest, stream: bool = False
    ) -> AsyncGenerator[LlmResponse, None]:
        self.requests.append(llm_request.model_copy(deep=True))
        yield self.script(llm_request)


def text_response(text: str) -> LlmResponse:
    return LlmResponse(
        content=genai_types.Content(role="model", parts=[genai_types.Part(text=text)])
    )


def writer_script(llm_request: LlmRequest) -> LlmResponse:
    # Call the verifier once per turn, then answer.
    last = llm_request.contents[-1]
    if any(p.function_response for p in last.parts or []):
        return text_response("done")
    return LlmResponse(
        content=genai_types.Content(
            role="model",
            parts=[
                genai_types.Part(
                    function_call=genai_types.FunctionCall(
                        name="verifier", args={"request": "check this"}
                    )
                )
            ],
        )
    )


@pytest.fixture
def clock():
    now = {"t": ts("2026-11-15")}
    platform_time.set_time_provider(lambda: now["t"])
    yield now
    platform_time.reset_time_provider()


async def test_dates_follow_the_clock_and_keep_the_prefix_stable(clock):
    """A process "started" on 11/15 and still running on 11/26.

    Uses the writer's and verifier's real instructions and the writer's real
    before-model callbacks, with scripted models in place of Claude and Gemini.
    """
    writer_model = ScriptedModel(script=writer_script)
    verifier_model = ScriptedModel(script=lambda _: text_response('{"content": "ok"}'))
    verifier = LlmAgent(
        name="verifier",
        model=verifier_model,
        instruction=agent_module.ai_verifier.instruction,
        before_model_callback=[inject_message_dates],
    )
    writer = LlmAgent(
        name="writer",
        model=writer_model,
        instruction=agent_module.ai_writer.instruction,
        before_model_callback=agent_module.ai_writer.before_model_callback,
        tools=[AgentTool(agent=verifier)],
    )
    runner = InMemoryRunner(agent=writer, app_name="test")
    session = await runner.session_service.create_session(app_name="test", user_id="u")

    async def turn(text: str) -> None:
        async for _ in runner.run_async(
            user_id="u", session_id=session.id, new_message=user_text(text)
        ):
            pass

    await turn("first message")
    clock["t"] = ts("2026-11-26")
    await turn("second message")

    note_15, note_26 = date_note(ts("2026-11-15")), date_note(ts("2026-11-26"))

    # Writer: two model calls per turn.
    first_day, second_day = writer_model.requests[0], writer_model.requests[-1]
    assert len(writer_model.requests) == 4
    assert texts(first_day.contents[0]) == ["first message", note_15]
    assert texts(second_day.contents[-3]) == ["second message", note_26]

    # The cached prefix: same system instruction bytes on both days, and the
    # first turn's messages unchanged on the second day.
    assert first_day.config.system_instruction == second_day.config.system_instruction
    n = len(writer_model.requests[1].contents)
    assert [c.model_dump() for c in second_day.contents[:n]] == [
        c.model_dump() for c in writer_model.requests[1].contents
    ]

    # Sub-agent: each AgentTool call is a new session, dated at call time.
    assert len(verifier_model.requests) == 2
    assert texts(verifier_model.requests[0].contents[-1])[-1] == note_15
    assert texts(verifier_model.requests[1].contents[-1])[-1] == note_26
    assert (
        verifier_model.requests[0].config.system_instruction
        == verifier_model.requests[1].config.system_instruction
    )
