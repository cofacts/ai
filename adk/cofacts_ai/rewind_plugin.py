"""Rewind the session before re-running an edited user message.

ADK 2.x can rewind a session (``Runner.rewind_async``: a marker event that
hides every invocation from a given one onward, plus state and artifact deltas
that undo what those invocations changed), but ``get_fast_api_app`` exposes no
HTTP route for it, and a plugin cannot reach the Runner.

So the rewind rides on the run itself. To edit a message, the web app calls
``/run_sse`` with the edited text as ``newMessage`` and the id of the edited
message's invocation in ``customMetadata``. ``on_user_message_callback`` runs
before ADK appends the new user message, so this plugin rewinds there and the
run then continues on the rewound history. Doing both in one request means
there is never a session that was rewound but not re-run (a failed edit would
otherwise leave the old answer already hidden), and the rewind marker is
stored right before the new user message.

The rewind uses ADK's default state and artifact deltas, the same as
``Runner.rewind_async``. ``sessions._rewind_utils`` is private, so
``tests/test_rewind_plugin.py`` runs the whole path through a real Runner and
fails if an ADK upgrade moves it.

An invocation id that is not in the session (``InvocationNotFoundError``) is
not caught: the run fails (ADK's plugin manager re-raises it as a
RuntimeError whose cause is the ``InvocationNotFoundError``). Running anyway would answer the edited
message on top of the history it was meant to replace, which the user would
read as a successful edit. A failed run is visible and can be retried.
"""

from __future__ import annotations

import logging
from typing import Optional

from google.adk.agents.invocation_context import InvocationContext
from google.adk.plugins.base_plugin import BasePlugin
from google.adk.sessions import _rewind_utils
from google.genai import types

logger = logging.getLogger(__name__)

# Key in the run's ``customMetadata``: the invocation id of the user message
# being edited. Everything from that invocation on is rewound.
REWIND_METADATA_KEY = "cofacts_rewind_before_invocation_id"


class RewindOnMessagePlugin(BasePlugin):
    def __init__(self) -> None:
        super().__init__(name="rewind_on_message")

    async def on_user_message_callback(
        self,
        *,
        invocation_context: InvocationContext,
        user_message: types.Content,
    ) -> Optional[types.Content]:
        run_config = invocation_context.run_config
        metadata = (run_config.custom_metadata if run_config else None) or {}
        invocation_id = metadata.get(REWIND_METADATA_KEY)
        if not invocation_id:
            return None
        logger.info(
            "Rewinding session %s before invocation %s",
            invocation_context.session.id,
            invocation_id,
        )
        await _rewind_utils.rewind_session(
            session_service=invocation_context.session_service,
            session=invocation_context.session,
            rewind_before_invocation_id=invocation_id,
            artifact_service=invocation_context.artifact_service,
            app_name=invocation_context.app_name,
        )
        return None
