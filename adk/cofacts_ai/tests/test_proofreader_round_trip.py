"""One ai_writer -> proofreader call, end to end, for each proofreader.

Runs a proofreader's production `before_model_callback` through a real
AgentTool, with a scripted model on both sides, and asserts what the
proofreader's model is sent: the writer's request, then today's date. How the
proofreaders' answers are handled is covered in `test_writer_callbacks.py`.
"""

from datetime import datetime, timezone
from unittest.mock import patch

import pytest
from google.adk.agents import LlmAgent
from google.adk.runners import InMemoryRunner
from google.adk.tools.agent_tool import AgentTool
from google.genai import types as genai_types

from cofacts_ai.agent import ai_writer
from cofacts_ai.agent_names import AI_PROOFREADER_NAMES
from cofacts_ai.tests.scripted_llm import ScriptedLlm

REQUEST = "Review this draft: the law passed on 2026-07-30."


@pytest.mark.parametrize("name", AI_PROOFREADER_NAMES)
async def test_one_proofreader_call(name: str):
    # The proofreader as the writer has it mounted.
    [production] = [
        tool.agent
        for tool in ai_writer.tools
        if isinstance(tool, AgentTool) and tool.name == name
    ]
    assert isinstance(production, LlmAgent)
    proofreader = LlmAgent(
        name=name,
        model=ScriptedLlm(
            model="fake",
            script=[genai_types.ModelContent(parts=[genai_types.Part(text="OK")])],
            seen=[],
        ),
        # Under test.
        before_model_callback=production.before_model_callback,
    )
    writer = LlmAgent(
        name="writer",
        model=ScriptedLlm(
            model="fake",
            script=[
                genai_types.ModelContent(
                    parts=[
                        genai_types.Part.from_function_call(
                            name=name, args={"request": REQUEST}
                        )
                    ]
                ),
                # Ends the writer's turn once the tool returns; its text is
                # never checked.
                genai_types.ModelContent(parts=[genai_types.Part(text="ok")]),
            ],
            seen=[],
        ),
        tools=[AgentTool(proofreader)],
    )
    runner = InMemoryRunner(agent=writer)
    session = await runner.session_service.create_session(
        app_name=runner.app_name, user_id="u"
    )

    # Still the 22nd on a server running in UTC, already the 23rd in Taiwan.
    now = datetime(2026, 12, 22, 18, 14, tzinfo=timezone.utc)
    with patch("cofacts_ai.agent.datetime") as clock:
        clock.now.side_effect = now.astimezone
        async for _ in runner.run_async(
            user_id="u",
            session_id=session.id,
            new_message=genai_types.UserContent(parts=[genai_types.Part(text="Go on")]),
        ):
            pass

    assert isinstance(proofreader.model, ScriptedLlm)
    [request] = proofreader.model.seen
    assert request.contents == [
        genai_types.Content(
            role="user",
            parts=[
                genai_types.Part(text=REQUEST),
                genai_types.Part(text="[SYSTEM] Today is 2026-12-23 in Taiwan."),
            ],
        )
    ]
