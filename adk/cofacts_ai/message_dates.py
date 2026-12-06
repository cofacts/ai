"""
Before-model callback that tells every agent what day it is (issue #217).

The date used to sit in ai_writer's instruction as an f-string, which Python
evaluated once at import time: a process started on 11/15 kept saying "today is
11/15" for weeks, and the sub-agents had no date at all, so the verifier treated
real recent sources as "dated in the future".

Where the date goes is decided by prompt caching. Claude caches the writer's
tools and system instruction, then the conversation up to its last block, and
Gemini's implicit cache matches on the request prefix the same way. A date in
the system instruction would change the cached prefix every day; a date only on
the newest message would move to the next message on the following turn,
changing an earlier message and with it everything cached after it.

So each human message gets a note with the date *it was sent*, taken from the
timestamp of the session event that stored it. A message's note never changes
once written, the newest message's note is today's date, and the note sits
after every cached block of earlier turns. Sub-agents run as AgentTools, so each
call is a fresh session whose only human message is the writer's request, sent
just now.

Only the date is given, never the time, so that requests within a day stay
identical, and the date is Taiwan's, where Cofacts' users and messages are.
"""

import logging
from datetime import datetime
from zoneinfo import ZoneInfo

from google.adk.agents.callback_context import CallbackContext
from google.adk.models.llm_request import LlmRequest
from google.adk.platform import time as platform_time
from google.genai import types as genai_types

logger = logging.getLogger(__name__)

TAIPEI = ZoneInfo("Asia/Taipei")


def date_note(timestamp: float) -> str:
    """The text appended to a human message sent at ``timestamp``."""
    day = datetime.fromtimestamp(timestamp, TAIPEI).strftime("%Y-%m-%d")
    return f"[SYSTEM] This message was sent on {day} (Asia/Taipei)."


def _is_human_message(content: genai_types.Content) -> bool:
    # Function responses also go to the model as role "user"; they are not
    # something a person sent.
    return (
        content.role == "user"
        and bool(content.parts)
        and not any(part.function_response for part in content.parts or [])
    )


def _human_message_timestamps(callback_context: CallbackContext) -> list[float]:
    """Timestamps of the session's human messages, oldest first."""
    try:
        events = callback_context.session.events
    except Exception:
        return []
    return [
        event.timestamp
        for event in events
        if event.author == "user"
        and event.content is not None
        and _is_human_message(event.content)
    ]


def inject_message_dates(
    callback_context: CallbackContext, llm_request: LlmRequest
) -> None:
    """Before-model callback: appends its send date to every human message.

    The request's human messages are paired with the session's human-message
    events from the end, because the newest ones are always in the request
    while the oldest could have been left out of it. Should the newest message
    have no event to pair with, it is dated now rather than left without a date.

    The request's contents are copies, so appending a part here does not change
    the stored session (inject_youtube_filedata relies on the same thing).
    """
    try:
        messages = [c for c in llm_request.contents if _is_human_message(c)]
        if not messages:
            return None
        timestamps = _human_message_timestamps(callback_context)
        paired = list(zip(reversed(messages), reversed(timestamps)))
        if not paired:
            paired = [(messages[-1], platform_time.get_time())]
        for content, timestamp in paired:
            content.parts = [
                *(content.parts or []),
                genai_types.Part(text=date_note(timestamp)),
            ]
    except Exception:
        logger.exception("inject_message_dates failed; request sent without dates")
    return None
