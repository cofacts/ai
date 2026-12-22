"""A tool call cut off by max_tokens must not kill the writer's turn.

Claude streams a tool call's arguments as JSON and, on ``max_tokens``, stops
after the last argument it finished. ADK then fails to parse them. The stream
below reproduces that, with the shape Claude actually sent (probed against the
API with a small ``max_tokens``: the arguments end right after a closing quote).
"""

import asyncio
import json
from types import SimpleNamespace
from typing import Any, Optional, cast

import pytest
from anthropic import types as anthropic_types
from google.adk.models import Claude
from google.adk.models.llm_request import LlmRequest
from google.genai import types as genai_types
from pydantic import TypeAdapter

from cofacts_ai.truncated_tool_call import (
    TRUNCATED_ARGS_KEY,
    ClaudeKeepTruncatedCall,
    reject_truncated_tool_call,
)


def stream_events(partial_json: list[str], stop_reason: str) -> list[Any]:
    deltas = [
        {
            "type": "content_block_delta",
            "index": 0,
            "delta": {"type": "input_json_delta", "partial_json": chunk},
        }
        for chunk in partial_json
    ]
    return [
        TypeAdapter(anthropic_types.RawMessageStreamEvent).validate_python(e)
        for e in [
            {
                "type": "message_start",
                "message": {
                    "id": "msg_1",
                    "type": "message",
                    "role": "assistant",
                    "model": "claude-haiku-5-5",
                    "content": [],
                    "stop_reason": None,
                    "stop_sequence": None,
                    "usage": {"input_tokens": 10, "output_tokens": 1},
                },
            },
            {
                "type": "content_block_start",
                "index": 0,
                "content_block": {
                    "type": "tool_use",
                    "id": "toolu_1",
                    "name": "draft_factcheck_response",
                    "input": {},
                },
            },
            *deltas,
            {"type": "content_block_stop", "index": 0},
            {
                "type": "message_delta",
                "delta": {"stop_reason": stop_reason, "stop_sequence": None},
                "usage": {"output_tokens": 16000},
            },
            {"type": "message_stop"},
        ]
    ]


def responses(llm_cls: type[Claude], events: list[Any]):
    async def stream():
        for event in events:
            yield event

    async def create(**_):
        return stream()

    async def collect():
        llm = llm_cls(model="claude-haiku-5-5")
        llm.__dict__["_anthropic_client"] = SimpleNamespace(
            messages=SimpleNamespace(create=create)
        )
        request = LlmRequest(
            contents=[
                genai_types.Content(role="user", parts=[genai_types.Part(text="hi")])
            ]
        )
        return [r async for r in llm.generate_content_async(request, stream=True)]

    return asyncio.run(collect())


# Ends right after the closing quote of `references`, as in production.
TRUNCATED = ['{"text": "草稿。", ', '"references": "https://a.example 說明議。"']
COMPLETE = [*TRUNCATED, ', "claim_sources": [], "classification": "RUMOR"}']


def test_adk_alone_raises_on_cut_off_arguments():
    """Pins the production failure; if ADK ever handles it, this test says so."""
    with pytest.raises(ValueError, match=r"Invalid JSON: Expecting ',' delimiter"):
        responses(Claude, stream_events(TRUNCATED, "max_tokens"))


def test_cut_off_call_is_replayed_as_a_marked_call():
    final = responses(ClaudeKeepTruncatedCall, stream_events(TRUNCATED, "max_tokens"))[
        -1
    ]
    assert final.partial is False
    assert final.finish_reason == genai_types.FinishReason.MAX_TOKENS
    assert final.content is not None and final.content.parts is not None
    [part] = final.content.parts
    assert part.function_call is not None
    assert part.function_call.id == "toolu_1"
    assert part.function_call.name == "draft_factcheck_response"
    assert part.function_call.args == {TRUNCATED_ARGS_KEY: True}


def test_complete_call_is_untouched():
    final = responses(ClaudeKeepTruncatedCall, stream_events(COMPLETE, "tool_use"))[-1]
    assert final.content is not None and final.content.parts is not None
    [part] = final.content.parts
    assert part.function_call is not None
    assert part.function_call.args == json.loads("".join(COMPLETE))


def callback(args: dict, name: str = "draft_factcheck_response") -> Optional[dict]:
    tool = cast(Any, SimpleNamespace(name=name))
    return reject_truncated_tool_call(tool, args, None)


def test_marked_call_is_answered_without_running_the_tool():
    result = callback({TRUNCATED_ARGS_KEY: True})
    assert result is not None
    assert result["error"] == "OutputTruncated"
    assert "draft_factcheck_response" in result["message"]
    assert "Nothing was submitted" in result["message"]
    assert "ONLY tool call" in result["message"]


def test_ordinary_calls_pass_through():
    assert callback({"text": "x", "references": "y"}) is None
    assert callback({}) is None


def test_non_streaming_cut_off_call_is_marked():
    """/run is non-streaming: the API returns a valid but incomplete `input`."""
    message = anthropic_types.Message.model_validate(
        {
            "id": "msg_1",
            "type": "message",
            "role": "assistant",
            "model": "claude-haiku-5-5",
            "content": [
                {
                    "type": "tool_use",
                    "id": "toolu_1",
                    "name": "draft_factcheck_response",
                    "input": {"text": "草稿。"},
                }
            ],
            "stop_reason": "max_tokens",
            "stop_sequence": None,
            "usage": {"input_tokens": 10, "output_tokens": 16000},
        }
    )

    async def create(**_):
        return message

    async def collect():
        llm = ClaudeKeepTruncatedCall(model="claude-haiku-5-5")
        llm.__dict__["_anthropic_client"] = SimpleNamespace(
            messages=SimpleNamespace(create=create)
        )
        request = LlmRequest(
            contents=[
                genai_types.Content(role="user", parts=[genai_types.Part(text="hi")])
            ]
        )
        return [r async for r in llm.generate_content_async(request, stream=False)]

    [final] = asyncio.run(collect())
    assert final.content is not None and final.content.parts is not None
    [part] = final.content.parts
    assert part.function_call is not None
    assert part.function_call.args == {TRUNCATED_ARGS_KEY: True}
