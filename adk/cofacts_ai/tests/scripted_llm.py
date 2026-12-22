"""A model with scripted replies, shared by the round-trip tests."""

from typing import AsyncGenerator

from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse


class ScriptedLlm(BaseLlm):
    """Replies from a script, one response per model call, and keeps every
    request it was sent so a test can inspect what the model actually saw.

    A script entry is either the reply's content or, when the reply needs more
    than that (e.g. grounding metadata), the whole LlmResponse."""

    script: list
    seen: list = []

    async def generate_content_async(
        self, llm_request: LlmRequest, stream: bool = False
    ) -> AsyncGenerator[LlmResponse, None]:
        self.seen.append(llm_request)
        reply = self.script.pop(0)
        yield reply if isinstance(reply, LlmResponse) else LlmResponse(content=reply)
