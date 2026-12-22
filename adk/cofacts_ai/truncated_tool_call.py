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


class ClaudeKeepTruncatedCall(Claude):
    """``Claude`` that replays a tool call cut off by ``max_tokens``.

    Only the streaming path is wrapped, since that is where the arguments are
    parsed from a partial stream; ADK's non-streaming path takes the arguments
    from the SDK's already-parsed message.
    """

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
                    parts=[
                        genai_types.Part(
                            function_call=genai_types.FunctionCall(
                                id=last_call.id,
                                name=last_call.name,
                                args={TRUNCATED_ARGS_KEY: True},
                            )
                        )
                    ],
                ),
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
            f"[SYSTEM] Your call to '{tool.name}' was cut off because the reply "
            "reached the output limit; thinking, notes and tool arguments share "
            "one budget. Nothing was submitted or saved. Call "
            f"'{tool.name}' again as the ONLY thing in your next reply: no notes "
            "before it, minimal thinking, and the same content, with `text`, "
            "`references` and `claim_sources` kept to what the text relies on."
        ),
    }
