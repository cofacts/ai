"""One ai_writer -> ai_investigator call, end to end, read from both models' side.

The counterpart of `test_verifier_round_trip.py`: it runs the production
callback chains -- the writer's `before_tool_callback` and
`after_tool_callback`, the investigator's `before_model_callback` and
`after_model_callback` -- through a real AgentTool, with a scripted model on
both sides, and asserts what the investigator's model is sent and what the
writer's model gets back.

The writer's request cites the Cofacts message, which is hoisted to the top of
the request, and names a YouTube video, which becomes a FileData part.

The investigator's model answers with Google Search grounding, in the shape a
real answer had. Google gives each source as a redirect link, so `sources` must
list the page it leads to. Google also returns search-suggestion HTML, which
must be saved as an artifact of the writer's session for the frontend and must
not reach the writer's model.

Answers that are not a usable report (blocked, blank, ungrounded) are covered in
`test_append_grounding_sources.py`.
"""

from textwrap import dedent
from unittest.mock import AsyncMock, patch

from google.adk.agents import LlmAgent
from google.adk.events import Event
from google.adk.models.llm_response import LlmResponse
from google.adk.runners import InMemoryRunner
from google.adk.tools.agent_tool import AgentTool
from google.genai import types as genai_types

from cofacts_ai.agent import ai_investigator, ai_writer
from cofacts_ai.tests.scripted_llm import ScriptedLlm

YOUTUBE_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
REDIRECT_URL = "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc"
PAGE_URL = "https://news.example.com/vaccines"
WIDGET_HTML = "<div>vaccine microchip</div>"
REPORT = "The CDC says there is no chip."
# The fields Gemini 4 Hydrogen filled in on the preview (2026-12-23, #259), with
# values cut down: one text part and no thought part, a bare domain as the title,
# and the queries it ran. ADK turns it into the LlmResponse the callbacks see.
ANSWER = genai_types.GenerateContentResponse(
    model_version="gemini-4-hydrogen",
    candidates=[
        genai_types.Candidate(
            content=genai_types.ModelContent(parts=[genai_types.Part(text=REPORT)]),
            finish_reason=genai_types.FinishReason.STOP,
            grounding_metadata=genai_types.GroundingMetadata(
                grounding_chunks=[
                    genai_types.GroundingChunk(
                        web=genai_types.GroundingChunkWeb(
                            uri=REDIRECT_URL, title="example.com", domain="example.com"
                        )
                    )
                ],
                grounding_supports=[
                    genai_types.GroundingSupport(
                        grounding_chunk_indices=[0],
                        segment=genai_types.Segment(
                            start_index=0, end_index=len(REPORT), text=REPORT
                        ),
                    )
                ],
                search_entry_point=genai_types.SearchEntryPoint(
                    rendered_content=WIDGET_HTML
                ),
                web_search_queries=["vaccine microchip"],
            ),
        )
    ],
    usage_metadata=genai_types.GenerateContentResponseUsageMetadata(
        prompt_token_count=800,
        candidates_token_count=1600,
        thoughts_token_count=1000,
        total_token_count=3400,
    ),
)


async def test_one_investigator_call():
    # --- Setup ---

    # The production callback chains, on agents with scripted models. The
    # instruction and google_search are left out: neither is what the callbacks
    # add, and the search runs inside Gemini.
    investigator = LlmAgent(
        name=ai_investigator.name,
        model=ScriptedLlm(
            model="fake",
            script=[LlmResponse.create(ANSWER)],
        ),
        # Under test: the investigator's production callbacks.
        before_model_callback=ai_investigator.before_model_callback,
        after_model_callback=ai_investigator.after_model_callback,
    )
    # Calls the investigator once.
    writer = LlmAgent(
        name="writer",
        model=ScriptedLlm(
            model="fake",
            script=[
                genai_types.ModelContent(
                    parts=[
                        genai_types.Part(
                            function_call=genai_types.FunctionCall(
                                # Fixed so `cite_as` below is a literal.
                                id="adk-search01",
                                name=investigator.name,
                                args={
                                    "request": "Research the claim in "
                                    "[^get_single_cofacts_article-art1]. "
                                    f"It shares {YOUTUBE_URL}"
                                },
                            )
                        )
                    ]
                ),
                # Ends the writer's turn once the tool returns; its text is
                # never checked.
                genai_types.ModelContent(parts=[genai_types.Part(text="ok")]),
            ],
        ),
        tools=[AgentTool(investigator)],
        # Under test: the writer's production callbacks around a tool call.
        before_tool_callback=ai_writer.before_tool_callback,
        after_tool_callback=ai_writer.after_tool_callback,
    )
    runner = InMemoryRunner(agent=writer)
    session = await runner.session_service.create_session(
        app_name=runner.app_name, user_id="u", session_id="chat"
    )
    # An earlier Cofacts lookup in the writer's history: the message it cites.
    await runner.session_service.append_event(
        session,
        Event(
            author="writer",
            content=genai_types.Content(
                role="user",
                parts=[
                    genai_types.Part(
                        function_response=genai_types.FunctionResponse(
                            id="art1",
                            name="get_single_cofacts_article",
                            response={
                                "cite_as": "[^get_single_cofacts_article-art1]",
                                "article": {"text": "Vaccines contain microchips!"},
                            },
                        )
                    )
                ],
            ),
        ),
    )
    resolver = AsyncMock(return_value=PAGE_URL)

    # --- Run ---

    with patch("cofacts_ai.agent.resolve_vertex_redirect", resolver):
        async for _ in runner.run_async(
            user_id="u",
            session_id=session.id,
            new_message=genai_types.UserContent(parts=[genai_types.Part(text="Go on")]),
        ):
            pass

    # --- Assert ---

    # The one request the investigator's model was sent.
    assert isinstance(investigator.model, ScriptedLlm)
    [request] = investigator.model.seen
    assert request.contents == [
        genai_types.Content(
            role="user",
            parts=[
                # The writer's request with the cited message hoisted above it.
                genai_types.Part(
                    text=dedent(f"""\
                        <get_single_cofacts_article-art1>
                        Vaccines contain microchips!
                        </get_single_cofacts_article-art1>

                        ---

                        Research the claim in [^get_single_cofacts_article-art1]. It shares {YOUTUBE_URL}""")
                ),
                # Vertex AI rejects a FileData without a mime type.
                genai_types.Part(
                    file_data=genai_types.FileData(
                        file_uri=YOUTUBE_URL, mime_type="video/webm"
                    )
                ),
            ],
        )
    ]

    # What the writer's model gets back: the last turn of its second request.
    resolver.assert_awaited_once_with(REDIRECT_URL)
    assert isinstance(writer.model, ScriptedLlm)
    assert writer.model.seen[1].contents[-1] == genai_types.Content(
        role="user",
        parts=[
            genai_types.Part(
                function_response=genai_types.FunctionResponse(
                    name=investigator.name,
                    response={
                        "content": REPORT,
                        "sources": [{"title": "example.com", "url": PAGE_URL}],
                        "cite_as": "[^investigator-search01]",
                        "cite_hint": "To let a sub-agent read this result in "
                        "full, write [^investigator-search01] in its `request`.",
                        # No search-suggestion HTML: it is saved for the
                        # frontend, below.
                    },
                )
            )
        ],
    )
    # The search suggestions, in the chat's own session under the tool-call id
    # the frontend looks them up by.
    assert runner.artifact_service is not None
    widget = await runner.artifact_service.load_artifact(
        app_name=runner.app_name,
        user_id="u",
        session_id=session.id,
        filename="search-widget-adk-search01.html",
    )
    assert widget is not None and widget.inline_data is not None
    assert widget.inline_data.data == WIDGET_HTML.encode()
    assert widget.inline_data.mime_type == "text/html"
