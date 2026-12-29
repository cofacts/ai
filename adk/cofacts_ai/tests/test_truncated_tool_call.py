"""A tool call cut off by max_tokens must not kill the writer's turn.

Claude streams a tool call's arguments as JSON and, on ``max_tokens``, stops
after the last argument it finished. ADK then fails to parse them. The streams
below reproduce that, with the shape Claude actually sent (probed against the
API with a small ``max_tokens``: the arguments end right after a closing quote),
and run it through ADK's real runner with the writer's own callbacks.
"""

import asyncio
import json
from types import SimpleNamespace
from typing import Any

import pytest
from anthropic import types as anthropic_types
from google.adk.agents import LlmAgent
from google.adk.agents.run_config import RunConfig, StreamingMode
from google.adk.models import Claude
from google.adk.runners import InMemoryRunner
from google.genai import types as genai_types
from pydantic import TypeAdapter

from cofacts_ai.agent import ai_writer
from cofacts_ai.truncated_tool_call import MAX_RESENDS_PER_TURN, TRUNCATED_CALL_NAME

# Ends right after the closing quote of `references`, as in production.
TRUNCATED = '{"text": "草稿。", "references": "https://a.example 說明。"'
COMPLETE = TRUNCATED + "}"


def reply(tool_args: str | None, stop_reason: str) -> list[Any]:
    """One streamed Claude reply: a tool call, or plain text without one."""
    if tool_args is None:
        block = {"type": "text", "text": ""}
        delta = {"type": "text_delta", "text": "完成。"}
    else:
        block = {
            "type": "tool_use",
            "id": "toolu_1",
            "name": "draft",
            "input": {},
        }
        delta = {"type": "input_json_delta", "partial_json": tool_args}
    message = {
        "id": "msg_1",
        "type": "message",
        "role": "assistant",
        "model": "claude-haiku-5-5",
        "content": [],
        "stop_reason": None,
        "stop_sequence": None,
        "usage": {"input_tokens": 10, "output_tokens": 1},
    }
    events = [
        {"type": "message_start", "message": message},
        {"type": "content_block_start", "index": 0, "content_block": block},
        {"type": "content_block_delta", "index": 0, "delta": delta},
        {"type": "content_block_stop", "index": 0},
        {
            "type": "message_delta",
            "delta": {"stop_reason": stop_reason, "stop_sequence": None},
            "usage": {"output_tokens": 16000},
        },
        {"type": "message_stop"},
    ]
    adapter = TypeAdapter(anthropic_types.RawMessageStreamEvent)
    return [adapter.validate_python(event) for event in events]


CUT_OFF = reply(TRUNCATED, "max_tokens")
CALLS_TOOL = reply(COMPLETE, "tool_use")
DONE = reply(None, "end_turn")


class Turn:
    """Runs one user message against scripted Claude replies."""

    def __init__(self, *replies: Any):
        self.requests: list[dict] = []
        self.drafts: list[str] = []
        self.events: list[Any] = []
        script = list(replies)

        async def create(**kwargs):
            self.requests.append(kwargs)
            scripted = script.pop(0)
            if isinstance(scripted, Exception):
                raise scripted

            async def stream():
                for event in scripted:
                    yield event

            return stream()

        def draft(text: str, references: str) -> dict:
            self.drafts.append(text)
            return {"ok": True}

        llm = Claude(model="claude-haiku-5-5")
        llm.__dict__["_anthropic_client"] = SimpleNamespace(
            messages=SimpleNamespace(create=create)
        )
        self.agent = LlmAgent(
            name="writer",
            model=llm,
            tools=[draft],
            before_model_callback=ai_writer.before_model_callback,
            on_model_error_callback=ai_writer.on_model_error_callback,
            before_tool_callback=ai_writer.before_tool_callback,
            after_tool_callback=ai_writer.after_tool_callback,
            on_tool_error_callback=ai_writer.on_tool_error_callback,
        )

    def run(self) -> "Turn":
        async def run():
            runner = InMemoryRunner(agent=self.agent, app_name="test")
            session = await runner.session_service.create_session(
                app_name="test", user_id="u"
            )
            async for event in runner.run_async(
                user_id="u",
                session_id=session.id,
                new_message=genai_types.Content(
                    role="user", parts=[genai_types.Part(text="hi")]
                ),
                run_config=RunConfig(streaming_mode=StreamingMode.SSE),
            ):
                if not event.partial:
                    self.events.append(event)

        asyncio.run(run())
        return self


def test_adk_alone_raises_on_cut_off_arguments():
    """Pins the production failure; if ADK ever handles it, this test says so."""
    turn = Turn(CUT_OFF)
    turn.agent.on_model_error_callback = None
    with pytest.raises(ValueError, match=r"Invalid JSON: Expecting ',' delimiter"):
        turn.run()


def test_writer_re_sends_a_cut_off_call_in_the_same_turn():
    turn = Turn(CUT_OFF, CALLS_TOOL, DONE).run()

    # The cut-off call never ran; the one sent again did.
    assert turn.drafts == ["草稿。"]
    assert turn.events[-1].content.parts[0].text == "完成。"

    # What the model read before sending it again.
    call, answer = turn.requests[1]["messages"][-2:]
    assert call["content"][0]["name"] == TRUNCATED_CALL_NAME
    result = json.loads(answer["content"][0]["content"])
    assert result["error"] == "OutputTruncated"
    assert "not in this conversation" in result["message"]


def test_gives_up_after_the_limit():
    turn = Turn(*[CUT_OFF] * (MAX_RESENDS_PER_TURN + 1))
    with pytest.raises(ValueError, match="Invalid JSON"):
        turn.run()
    assert len(turn.requests) == MAX_RESENDS_PER_TURN + 1


def test_other_model_errors_are_still_raised():
    turn = Turn(ValueError("quota"))
    with pytest.raises(ValueError, match="quota"):
        turn.run()
    assert len(turn.requests) == 1
