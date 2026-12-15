"""RewindOnMessagePlugin against a real ADK Runner.

The session service is ``DatabaseSessionService`` on sqlite, not the in-memory
one, because the rewind marker is appended from inside a run: only a database
service raises ``StaleSessionError`` when the Runner's session object and the
stored one drift apart. A test on ``InMemorySessionService`` would miss that.
"""

from types import SimpleNamespace

import pytest
from google.adk.agents import LlmAgent
from google.adk.agents.run_config import RunConfig
from google.adk.apps import App
from google.adk.artifacts import InMemoryArtifactService
from google.adk.errors._invocation_not_found_error import InvocationNotFoundError
from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_response import LlmResponse
from google.adk.plugins.save_files_as_artifacts_plugin import (
    SaveFilesAsArtifactsPlugin,
)
from google.adk.runners import Runner
from google.adk.sessions import DatabaseSessionService
from google.adk.tools.tool_context import ToolContext
from google.genai import types

from cofacts_ai.rewind_plugin import REWIND_METADATA_KEY, RewindOnMessagePlugin

APP = "cofacts_ai"
USER = "u"


class ScriptedModel(BaseLlm):
    """Answers ``reply:<user text>``; calls ``remember`` first when the user
    text contains "remember". Keeps every request it received."""

    model: str = "fake-scripted"
    requests: list = []

    async def generate_content_async(self, llm_request, stream=False):
        self.requests.append(llm_request.contents)
        last = llm_request.contents[-1]
        if any(p.function_response for p in last.parts or []):
            yield _model_text("noted")
            return
        text = "".join(p.text or "" for p in last.parts or [])
        if "remember" in text:
            yield LlmResponse(
                content=types.Content(
                    role="model",
                    parts=[
                        types.Part(
                            function_call=types.FunctionCall(
                                id="c1", name="remember", args={}
                            )
                        )
                    ],
                )
            )
        else:
            yield _model_text(f"reply:{text}")


def _model_text(text: str) -> LlmResponse:
    return LlmResponse(
        content=types.Content(role="model", parts=[types.Part(text=text)])
    )


def remember(tool_context: ToolContext) -> dict:
    """Writes a session state key."""
    tool_context.state["note"] = "from turn 2"
    return {"ok": True}


def _user(*parts: types.Part) -> types.Content:
    return types.Content(role="user", parts=list(parts))


def _flatten(contents) -> str:
    return "\n".join(p.text for c in contents for p in c.parts or [] if p.text)


@pytest.fixture
async def env(tmp_path):
    model = ScriptedModel(requests=[])
    sessions = DatabaseSessionService(db_url=f"sqlite+aiosqlite:///{tmp_path}/s.db")
    artifacts = InMemoryArtifactService()
    runner = Runner(
        app=App(
            name=APP,
            root_agent=LlmAgent(
                name="writer", model=model, instruction="x", tools=[remember]
            ),
            plugins=[RewindOnMessagePlugin(), SaveFilesAsArtifactsPlugin()],
        ),
        session_service=sessions,
        artifact_service=artifacts,
    )
    session = await sessions.create_session(app_name=APP, user_id=USER)

    e = SimpleNamespace(
        model=model,
        sessions=sessions,
        artifacts=artifacts,
        runner=runner,
        session_id=session.id,
    )

    async def run(message: types.Content, rewind_before: str | None = None):
        config = RunConfig(
            custom_metadata={REWIND_METADATA_KEY: rewind_before}
            if rewind_before
            else None
        )
        return [
            ev
            async for ev in runner.run_async(
                user_id=USER,
                session_id=session.id,
                new_message=message,
                run_config=config,
            )
        ]

    async def stored():
        s = await sessions.get_session(
            app_name=APP, user_id=USER, session_id=session.id
        )
        assert s is not None
        return s

    e.run, e.stored = run, stored
    return e


def _invocation_of(session, text: str) -> str:
    for ev in session.events:
        if ev.author == "user" and ev.content and _flatten([ev.content]) == text:
            return ev.invocation_id
    raise AssertionError(text)


async def test_rewinds_before_the_new_message_and_hides_later_turns(env):
    await env.run(_user(types.Part(text="turn one")))
    await env.run(_user(types.Part(text="turn two, remember this")))
    session = await env.stored()
    assert session.state["note"] == "from turn 2"
    turn2 = _invocation_of(session, "turn two, remember this")

    env.model.requests.clear()
    await env.run(_user(types.Part(text="turn two edited")), rewind_before=turn2)

    # The model sees turn 1 and the edit, nothing of the old turn 2.
    (request,) = env.model.requests
    seen = _flatten(request)
    assert "turn one" in seen and "reply:turn one" in seen
    assert "turn two edited" in seen
    assert "turn two, remember this" not in seen
    assert "noted" not in seen

    session = await env.stored()  # fresh read: nothing stale was stored
    markers = [
        i
        for i, ev in enumerate(session.events)
        if ev.actions.rewind_before_invocation_id
    ]
    assert len(markers) == 1
    marker = session.events[markers[0]]
    assert marker.actions.rewind_before_invocation_id == turn2
    next_user = session.events[markers[0] + 1]
    assert next_user.author == "user"
    assert _flatten([next_user.content]) == "turn two edited"

    # State written in the rewound turn is reverted.
    assert session.state.get("note") is None


async def test_rewound_artifact_is_tombstoned_but_old_version_loads(env):
    await env.run(_user(types.Part(text="turn one")))
    upload = types.Part(
        inline_data=types.Blob(
            data=b"PNGDATA", mime_type="image/png", display_name="user-upload-a.png"
        )
    )
    await env.run(_user(types.Part(text="turn two"), upload))
    session = await env.stored()
    turn2 = next(
        ev.invocation_id
        for ev in session.events
        if ev.author == "user" and ev.content and "turn two" in _flatten([ev.content])
    )

    def load(version=None):
        return env.artifacts.load_artifact(
            app_name=APP,
            user_id=USER,
            session_id=env.session_id,
            filename="user-upload-a.png",
            version=version,
        )

    assert (await load(0)).inline_data.data == b"PNGDATA"

    await env.run(_user(types.Part(text="edited")), rewind_before=turn2)

    session = await env.stored()
    (marker,) = [e for e in session.events if e.actions.rewind_before_invocation_id]
    assert marker.actions.artifact_delta == {"user-upload-a.png": 1}
    assert await load() is None  # latest version is the tombstone
    assert (await load(0)).inline_data.data == b"PNGDATA"  # the URI's version stays


async def test_without_metadata_nothing_is_rewound(env):
    await env.run(_user(types.Part(text="turn one")))
    await env.run(_user(types.Part(text="turn two")))
    session = await env.stored()
    assert not [e for e in session.events if e.actions.rewind_before_invocation_id]
    assert "turn one" in _flatten(env.model.requests[-1])


async def test_unknown_invocation_fails_the_run(env):
    await env.run(_user(types.Part(text="turn one")))
    # ADK's plugin manager re-raises a callback's error as RuntimeError.
    with pytest.raises(RuntimeError) as raised:
        await env.run(_user(types.Part(text="edit")), rewind_before="nope")
    assert isinstance(raised.value.__cause__, InvocationNotFoundError)
    session = await env.stored()
    # Nothing was appended: no marker and no new user message.
    assert not [e for e in session.events if e.actions.rewind_before_invocation_id]
    assert "edit" not in _flatten([e.content for e in session.events if e.content])


async def test_rewind_keeps_the_session_title(env):
    """Editing the first message must not drop the title written after it."""
    from google.adk.events.event import Event
    from google.adk.events.event_actions import EventActions

    from cofacts_ai.session_title import TITLE_STATE_KEY

    await env.run(_user(types.Part(text="turn one")))
    session = await env.stored()
    turn1 = _invocation_of(session, "turn one")
    # What generate_session_title does at the end of the first turn.
    await env.sessions.append_event(
        session,
        Event(
            invocation_id=turn1,
            author="writer",
            actions=EventActions(state_delta={TITLE_STATE_KEY: "A title"}),
        ),
    )

    await env.run(_user(types.Part(text="turn one edited")), rewind_before=turn1)

    session = await env.stored()
    assert session.state[TITLE_STATE_KEY] == "A title"
