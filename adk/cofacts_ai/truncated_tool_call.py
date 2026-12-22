"""
Keeps an ai_writer turn alive when Claude's output is cut off mid tool call.

Thinking, the notes the writer writes between tool calls and the tool call's
arguments all draw on one ``max_tokens`` budget. A long ``draft_factcheck_response``
(a long ``text``, a few dozen ``references`` lines and ``claim_sources``) after
heavy thinking can use all of it. Claude then stops with ``stop_reason:
max_tokens`` and the ``input_json_delta`` stream ends at the last argument it
had finished writing, e.g. right after the closing quote of ``references``.
That JSON is not complete, so ADK's streaming aggregation
(``AnthropicLlm._generate_content_streaming``) fails with::

    ValueError: Invalid JSON: Expecting ',' delimiter: line 1 column N (char N-1)

``N`` is the length of what arrived, i.e. the error points at the end of the
truncated arguments. Nothing handles the ValueError, so the whole turn dies: the
user sees an error, no draft is saved and the only way forward is to send the
message again (cofacts/ai S027 round 2 and S031 round 4 in the 2026-12 weekly
reviews).

``ClaudeKeepTruncatedCall`` turns that failure into an ordinary, recoverable
tool failure: the truncated call is replayed as a call whose arguments are the
``TRUNCATED_ARGS_KEY`` marker, ``reject_truncated_tool_call`` (a
before_tool_callback) answers it without running the tool, and the writer reads
why and calls again with a shorter payload within the same turn.
"""

import json
import logging
from typing import Any, AsyncGenerator, Optional

from google.adk.models import Claude
from google.adk.models.llm_response import LlmResponse
from google.adk.tools.base_tool import BaseTool
from google.genai import types as genai_types

logger = logging.getLogger(__name__)

# Sole argument of a replayed truncated call. Not a valid parameter of any tool.
TRUNCATED_ARGS_KEY = "__truncated_tool_call__"


def _marked(call: genai_types.FunctionCall) -> genai_types.FunctionCall:
    return genai_types.FunctionCall(
        id=call.id, name=call.name, args={TRUNCATED_ARGS_KEY: True}
    )


class ClaudeKeepTruncatedCall(Claude):
    """``Claude`` that replays a tool call cut off by ``max_tokens``.

    Streaming: the arguments are parsed from the whole stream at the end, so a
    cut-off call fails there and is replaced below. Non-streaming (``/run``):
    ADK hands over whatever ``input`` the API returned, which is a valid but
    incomplete dict, so the call is marked whenever ``stop_reason`` is
    ``max_tokens`` and the last part is a call.

    Only the last tool call of a message is replayed: only the last block can be
    cut off, and a complete call before it is dropped with it. The writer does
    not issue parallel calls with ``draft_factcheck_response``, so it simply
    makes the earlier ones again.
    """

    async def generate_content_async(
        self, llm_request: Any, stream: bool = False
    ) -> AsyncGenerator[LlmResponse, None]:
        async for response in super().generate_content_async(
            llm_request, stream=stream
        ):
            parts = response.content.parts if response.content else None
            if (
                not stream
                and response.finish_reason == genai_types.FinishReason.MAX_TOKENS
                and parts
                and parts[-1].function_call
            ):
                call = parts[-1].function_call
                logger.warning("Tool call %s was cut off by max_tokens", call.name)
                response = response.model_copy(
                    update={
                        "content": genai_types.Content(
                            role="model",
                            parts=[genai_types.Part(function_call=_marked(call))],
                        )
                    }
                )
            yield response

    async def _generate_content_streaming(
        self, *args: Any, **kwargs: Any
    ) -> AsyncGenerator[LlmResponse, None]:
        # The last tool call whose arguments were still streaming. Only the
        # last block of a message can be cut off.
        last_call: Optional[genai_types.FunctionCall] = None
        try:
            async for response in super()._generate_content_streaming(*args, **kwargs):
                parts = response.content.parts if response.content else None
                if response.partial and parts and parts[0].function_call:
                    last_call = parts[0].function_call
                yield response
        except ValueError as error:
            if (
                not isinstance(error.__cause__, json.JSONDecodeError)
                or last_call is None
                or not last_call.name
            ):
                raise
            logger.warning(
                "Tool call %s was cut off, its arguments are not valid JSON: %s",
                last_call.name,
                error,
            )
            yield LlmResponse(
                content=genai_types.Content(
                    role="model",
                    parts=[genai_types.Part(function_call=_marked(last_call))],
                ),
                # The exception carries no stop_reason; running out of output is
                # the observed cause (see the PR description), so report that.
                finish_reason=genai_types.FinishReason.MAX_TOKENS,
                model_version=self.model,
                partial=False,
            )


def reject_truncated_tool_call(
    tool: BaseTool, args: dict, tool_context: Any
) -> Optional[dict]:
    """before_tool_callback: answers a replayed truncated call without running it.

    Returning a dict makes ADK use it as the tool's response and skip the tool,
    so a call the model never finished writing cannot run with missing or
    partial arguments. Must come before any callback that reads ``args``.
    """
    if TRUNCATED_ARGS_KEY not in args:
        return None
    return {
        "error": "OutputTruncated",
        "message": (
            f"[SYSTEM] Your call to '{tool.name}' arrived incomplete, most likely "
            "because the reply reached the output limit; thinking, notes and tool "
            "arguments share one budget. Nothing was submitted or saved. Call "
            f"'{tool.name}' again as the ONLY tool call in your next reply: at "
            "most one short sentence before it, minimal thinking, and the same "
            "content, with `text`, `references` and `claim_sources` kept to what "
            "the text relies on."
        ),
    }
