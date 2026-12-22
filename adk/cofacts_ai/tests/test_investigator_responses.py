"""What the writer reads back from an `ai_investigator` call.

Runs the investigator's production `after_model_callback` and the writer's
production `after_tool_callback` through a real AgentTool, with a scripted model
on both sides. The investigator's replies start as the Gemini API's own response
type and go through ADK's conversion, because that conversion decides where a
block shows up: `error_code` when the answer has no parts, `finish_reason` alone
when it was cut off midway.
"""

from typing import AsyncGenerator
from unittest.mock import AsyncMock, patch

from google.adk.agents import LlmAgent
from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.adk.runners import InMemoryRunner
from google.adk.tools.agent_tool import AgentTool
from google.genai import types as genai_types

from cofacts_ai.agent import (
    _GROUNDING_RETRY_TEXT,
    _RECITATION_RETRY_TEXT,
    ai_investigator,
    ai_writer,
)

PAGE_URL = "https://news.example.com/a"
GROUNDING = genai_types.GroundingMetadata(
    grounding_chunks=[
        genai_types.GroundingChunk(
            web=genai_types.GroundingChunkWeb(
                uri="https://vertex.example.com/redirect", title="example.com"
            )
        )
    ]
)


class ScriptedLlm(BaseLlm):
    """Replies from a script, one response per model call."""

    script: list[LlmResponse]
    seen: list[LlmRequest] = []

    async def generate_content_async(
        self, llm_request: LlmRequest, stream: bool = False
    ) -> AsyncGenerator[LlmResponse, None]:
        self.seen.append(llm_request)
        yield self.script.pop(0)


async def investigate(candidate: genai_types.Candidate) -> dict:
    """The tool result the writer's model is sent when the investigator's model
    answers with `candidate`."""
    investigator = LlmAgent(
        name=ai_investigator.name,
        model=ScriptedLlm(
            model="fake",
            script=[
                LlmResponse.create(
                    genai_types.GenerateContentResponse(candidates=[candidate])
                )
            ],
        ),
        after_model_callback=ai_investigator.after_model_callback,
    )
    writer_llm = ScriptedLlm(
        model="fake",
        seen=[],
        script=[
            LlmResponse(
                content=genai_types.ModelContent(
                    parts=[
                        genai_types.Part.from_function_call(
                            name=investigator.name, args={"request": "Look into it"}
                        )
                    ]
                )
            ),
            LlmResponse(content=genai_types.ModelContent(parts="ok")),
        ],
    )
    writer = LlmAgent(
        name="writer",
        model=writer_llm,
        tools=[AgentTool(investigator)],
        after_tool_callback=ai_writer.after_tool_callback,
    )
    with patch(
        "cofacts_ai.agent.resolve_vertex_redirect", AsyncMock(return_value=PAGE_URL)
    ):
        await InMemoryRunner(agent=writer).run_debug("Go on", quiet=True)

    parts = writer_llm.seen[1].contents[-1].parts
    assert parts and parts[0].function_response
    response = parts[0].function_response.response
    assert response is not None
    return response


def text_content(text: str) -> genai_types.Content:
    return genai_types.ModelContent(parts=[genai_types.Part(text=text)])


async def test_grounded_report_reaches_the_writer_with_its_sources():
    result = await investigate(
        genai_types.Candidate(
            content=text_content("The page says X."),
            finish_reason=genai_types.FinishReason.STOP,
            grounding_metadata=GROUNDING,
        )
    )
    assert result["content"] == "The page says X."
    assert result["sources"] == [{"title": "example.com", "url": PAGE_URL}]


async def test_fully_blocked_answer_asks_for_a_reworded_retry():
    """The shape Gemini 4 Hydrogen returned for the request in cofacts/ai#257:
    a content object with no parts, and no grounding metadata."""
    result = await investigate(
        genai_types.Candidate(
            content=genai_types.Content(role="model"),
            finish_reason=genai_types.FinishReason.RECITATION,
        )
    )
    assert result["result"] == _RECITATION_RETRY_TEXT


async def test_answer_blocked_midway_is_not_passed_on_as_a_report():
    result = await investigate(
        genai_types.Candidate(
            content=text_content("The page says X, and also"),
            finish_reason=genai_types.FinishReason.RECITATION,
            grounding_metadata=GROUNDING,
        )
    )
    assert result["result"] == _RECITATION_RETRY_TEXT


async def test_blank_answer_with_sources_is_reported_as_empty():
    result = await investigate(
        genai_types.Candidate(
            content=text_content("\n"),
            finish_reason=genai_types.FinishReason.STOP,
            grounding_metadata=GROUNDING,
        )
    )
    assert result["error"] == "timeout"
    assert "returned empty" in result["message"]


async def test_ungrounded_answer_asks_for_the_same_call_again():
    result = await investigate(
        genai_types.Candidate(
            content=text_content("The page says X."),
            finish_reason=genai_types.FinishReason.STOP,
        )
    )
    assert result["result"] == _GROUNDING_RETRY_TEXT
