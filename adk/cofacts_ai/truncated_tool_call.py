"""
Lets ai_writer re-send a tool call that ``max_tokens`` cut off.

Thinking, notes and tool arguments share one ``max_tokens`` budget. When a long
draft uses it up, Claude stops partway through the call's JSON arguments, ADK
fails to parse them (``ValueError: Invalid JSON``) and the whole turn dies.

A model error callback can only answer with another model response, so
``ask_to_resend_truncated_call`` answers with a call to a tool that does not
exist, and ``answer_truncated_call`` replies to it with what to do next. The
writer reads that reply and calls the real tool again within the same turn.
"""

import json
from typing import Any, Optional

from google.adk.agents.callback_context import CallbackContext
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.adk.tools.base_tool import BaseTool
from google.genai import types as genai_types

TRUNCATED_CALL_NAME = "output_truncated"

# Each re-send can use up the whole output budget again.
MAX_RESENDS_PER_TURN = 2


def ask_to_resend_truncated_call(
    callback_context: CallbackContext, llm_request: LlmRequest, error: Exception
) -> Optional[LlmResponse]:
    """on_model_error_callback: keeps the turn alive after a cut-off tool call.

    Any other error, and a cut-off call past the limit, is raised as usual.
    """
    # How ADK reports tool arguments it cannot parse. The error does not say
    # which tool was being called.
    if not isinstance(error.__cause__, json.JSONDecodeError):
        return None

    resends = sum(
        call.name == TRUNCATED_CALL_NAME
        for event in callback_context.session.events
        if event.invocation_id == callback_context.invocation_id
        for call in event.get_function_calls()
    )
    if resends >= MAX_RESENDS_PER_TURN:
        return None

    call = genai_types.FunctionCall(name=TRUNCATED_CALL_NAME, args={})
    return LlmResponse(
        content=genai_types.Content(
            role="model", parts=[genai_types.Part(function_call=call)]
        )
    )


def answer_truncated_call(
    tool: BaseTool, args: dict, tool_context: Any
) -> Optional[dict]:
    """before_tool_callback: tells the writer to make the cut-off call again."""
    if tool.name != TRUNCATED_CALL_NAME:
        return None
    return {
        "error": "OutputTruncated",
        "message": (
            "[SYSTEM] Your last reply was cut off partway through a tool call, most "
            "likely by the output limit that thinking, notes and tool arguments "
            "share. The system replaced it with this placeholder call, so nothing in "
            "it was submitted or saved. Make the call you were writing again, with "
            "its arguments in full, as the ONLY tool call in your next reply: at most "
            "one short sentence before it, minimal thinking, and only the references "
            "and claim sources the text relies on."
        ),
    }
