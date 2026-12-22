"""
Retries a Claude request whose streamed tool call came back as invalid JSON.

Thinking, the writer's notes and the tool call's arguments share one
``max_tokens`` budget. A long ``draft_factcheck_response`` after heavy thinking
can use all of it; Claude then stops with ``stop_reason: max_tokens`` and the
argument stream ends after the last argument it finished. ADK's streaming
aggregation does not check the stop reason, so ``json.loads`` fails with
``ValueError: Invalid JSON: Expecting ',' delimiter ...`` and the whole turn
dies without a draft (cofacts/ai S027 round 2, S031 round 4 in the 2026-12
weekly reviews).

It is rare, so the request is simply sent once more. Partial responses of the
failed attempt were already streamed; the retry's final response replaces them.
"""

import json
import logging
from typing import Any, AsyncGenerator

from google.adk.models import Claude
from google.adk.models.llm_response import LlmResponse

logger = logging.getLogger(__name__)

_ATTEMPTS = 2


class ClaudeRetryBadToolJson(Claude):
    """``Claude`` that re-sends a streamed request whose tool arguments are not JSON."""

    async def _generate_content_streaming(
        self, *args: Any, **kwargs: Any
    ) -> AsyncGenerator[LlmResponse, None]:
        for attempt in range(1, _ATTEMPTS + 1):
            try:
                async for response in super()._generate_content_streaming(
                    *args, **kwargs
                ):
                    yield response
                return
            except ValueError as error:
                if (
                    not isinstance(error.__cause__, json.JSONDecodeError)
                    or attempt == _ATTEMPTS
                ):
                    raise
                logger.warning(
                    "Tool call arguments are not valid JSON, retrying: %s", error
                )
