"""A streamed tool call cut off by max_tokens is retried, not fatal."""

import asyncio
import json
from types import SimpleNamespace
from typing import Any

import pytest
from anthropic import types as anthropic_types
from google.adk.models import Claude
from google.adk.models.llm_request import LlmRequest
from google.genai import types as genai_types
from pydantic import TypeAdapter

from cofacts_ai.claude_retry import ClaudeRetryBadToolJson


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


def run(llm_cls: type[Claude], attempts: list[list[Any]]):
    """Runs one request; each API call gets the next stream in `attempts`."""
    calls = iter(attempts)

    async def create(**_):
        events = next(calls)

        async def stream():
            for event in events:
                yield event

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


# Ends right after the closing quote of `references`, as Claude's stream does.
TRUNCATED = stream_events(
    ['{"text": "草稿。", ', '"references": "https://a.example 說明議。"'], "max_tokens"
)
COMPLETE_ARGS = {"text": "草稿。", "references": "u 說明。", "classification": "RUMOR"}
COMPLETE = stream_events([json.dumps(COMPLETE_ARGS, ensure_ascii=False)], "tool_use")


def test_adk_alone_raises_on_cut_off_arguments():
    """Pins the production failure; if ADK ever handles it, this says so."""
    with pytest.raises(ValueError, match=r"Invalid JSON: Expecting ',' delimiter"):
        run(Claude, [TRUNCATED])


def test_cut_off_call_is_retried():
    final = run(ClaudeRetryBadToolJson, [TRUNCATED, COMPLETE])[-1]
    assert final.partial is False
    assert final.content is not None and final.content.parts is not None
    call = final.content.parts[0].function_call
    assert call is not None and call.args == COMPLETE_ARGS


def test_second_failure_is_raised():
    with pytest.raises(ValueError, match="Invalid JSON"):
        run(ClaudeRetryBadToolJson, [TRUNCATED, TRUNCATED])
