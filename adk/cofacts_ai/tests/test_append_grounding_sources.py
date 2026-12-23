"""Unit tests for `append_grounding_sources`, the after-model callback that
turns ai_investigator's answer into `{content, sources}`.

A normal grounded answer is pinned end to end in
`test_investigator_round_trip.py`. The tests here cover the answers that are not
a usable report: blocked by the copyright filter, blank, or ungrounded.

Responses start as the Gemini API's own type and go through ADK's conversion,
because that is what decides where a block shows up: in `error_code` when the
answer has no parts, in `finish_reason` alone when it was cut off midway.
"""

from types import SimpleNamespace
from typing import cast

from google.adk.agents.callback_context import CallbackContext
from google.adk.models.llm_response import LlmResponse
from google.genai import types as genai_types

from cofacts_ai.agent import (
    _GROUNDING_RETRY_TEXT,
    _RECITATION_RETRY_TEXT,
    append_grounding_sources,
)

CONTEXT = cast(CallbackContext, SimpleNamespace())
# Not a Vertex redirect, so resolving it makes no request.
GROUNDING = genai_types.GroundingMetadata(
    grounding_chunks=[
        genai_types.GroundingChunk(
            web=genai_types.GroundingChunkWeb(
                uri="https://news.example.com/a", title="example.com"
            )
        )
    ]
)


def make_response(
    text: str | None,
    finish_reason: genai_types.FinishReason = genai_types.FinishReason.STOP,
    grounding_metadata: genai_types.GroundingMetadata | None = None,
    citation_metadata: genai_types.CitationMetadata | None = None,
) -> LlmResponse:
    """The answer as ADK hands it to the callback; no `text` means no parts."""
    parts = None if text is None else [genai_types.Part(text=text)]
    return LlmResponse.create(
        genai_types.GenerateContentResponse(
            candidates=[
                genai_types.Candidate(
                    content=genai_types.Content(role="model", parts=parts),
                    finish_reason=finish_reason,
                    grounding_metadata=grounding_metadata,
                    citation_metadata=citation_metadata,
                )
            ]
        )
    )


def text_of(response: LlmResponse | None) -> str | None:
    assert response and response.content and response.content.parts
    return response.content.parts[0].text


class TestAppendGroundingSources:
    async def test_fully_blocked_answer_asks_for_a_reworded_request(self):
        """The shape Gemini 4 Hydrogen returned for the request in
        cofacts/ai#257: no text and no grounding, but the pages it was too close
        to in `citation_metadata`. Those are not sources for the writer."""
        response = make_response(
            None,
            genai_types.FinishReason.RECITATION,
            citation_metadata=genai_types.CitationMetadata(
                citations=[
                    genai_types.Citation(
                        start_index=1308,
                        end_index=1610,
                        uri="https://news.example.com/a",
                    )
                ]
            ),
        )
        result = await append_grounding_sources(CONTEXT, response)
        assert text_of(result) == _RECITATION_RETRY_TEXT

    async def test_answer_blocked_midway_is_not_passed_on_as_a_report(self):
        result = await append_grounding_sources(
            CONTEXT,
            make_response(
                "The page says X, and also",
                genai_types.FinishReason.RECITATION,
                GROUNDING,
            ),
        )
        assert text_of(result) == _RECITATION_RETRY_TEXT

    async def test_blank_answer_stays_blank_with_or_without_sources(self):
        """Left unwrapped, so `after_tool` can tell the answer is empty and
        return its empty-response error (see test_writer_callbacks.py)."""
        for blank in ("", "\n", None):
            for grounding in (GROUNDING, None):
                response = make_response(blank, grounding_metadata=grounding)
                assert await append_grounding_sources(CONTEXT, response) is None

    async def test_ungrounded_answer_asks_for_the_same_call_again(self):
        result = await append_grounding_sources(
            CONTEXT, make_response("The page says X.")
        )
        assert text_of(result) == _GROUNDING_RETRY_TEXT
