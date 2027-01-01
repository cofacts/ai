"""
歐噴資料庫 (OpenFun, data.openfun.tw) for ai_open_data.

OpenFun puts a few thousand Taiwanese public datasets -- company registrations,
election results, Legislative Yuan records, government procurement, court
judgments, laws, official statistics -- behind REST APIs. ai_open_data queries them
so that their bulky answers stay out of the writer's context.

How to use OpenFun is OpenFun's to say, and it does so in documents written for coding
agents: an introduction (llms.txt) and a guide per dataset. Those agents only need curl,
so ours gets one tool, which requests an address and returns what is there, a part at a
time if it is long. **Nothing the documents say is repeated here, in the tool's
description or in the agent's prompt**, such as a dataset's name, fields, search syntax
or page addresses, or we would break when they change it. Nor do we add search tips of
our own: a rule that is right for one dataset ("quote the search term") returned the
wrong records on another.

Two things are left for code, because a model must not be trusted with them:

- **The token.** The model chooses the address, and what it reads includes messages
  anyone can submit. The token only goes to OpenFun; see ``_may_request``.
- **What was queried.** ``build_open_data_response`` passes each query and its answer
  to the verifier, and keeps only the links that OpenFun's answers bear out.

``OPENFUN_TOKEN`` turns the agent on; see ``open_data_enabled``.
"""

import json
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Optional
from urllib.parse import unquote

import httpx
from google.adk.agents.callback_context import CallbackContext
from google.adk.models.llm_response import LlmResponse
from google.adk.tools.base_tool import BaseTool
from google.genai import types as genai_types

logger = logging.getLogger(__name__)

INTRODUCTION_URL = "https://data.openfun.tw/llms.txt"

# The website, with the documents, the search and most datasets, and the APIs that some
# datasets have of their own.
_WEBSITE_SUFFIX = ".openfun.tw"
_API_HOST_SUFFIXES = (".openfun.app", ".govapi.tw")
_TIMEOUT_SECONDS = 60

# Characters, not tokens. What one call may add to ai_open_data's context; the longest
# guides are about 25K.
_MAX_ANSWER_CHARS = 30_000
# All query records of one ai_open_data call, i.e. what citing it adds to the
# verifier's request.
_MAX_RECORDS_CHARS = 60_000
# A lookup takes about five calls (introduction, search, guide, one or two queries).
_MAX_TOOL_CALLS = 20

_TAIPEI = timezone(timedelta(hours=8))


def open_data_enabled() -> bool:
    """Whether an OpenFun token is configured. Without one ai_open_data is not
    mounted, and the writer and verifier are not told about it."""
    return bool(os.environ.get("OPENFUN_TOKEN", "").strip())


# ── The tool ─────────────────────────────────────────────────────────────────


def _may_request(url: httpx.URL, is_post: bool) -> bool:
    """Whether `url` may get our token. The website also has account and sign-in pages,
    which are not for the model."""
    if url.scheme != "https" or url.port is not None:
        return False
    if url.host.endswith(_API_HOST_SUFFIXES):
        return True
    return (
        url.host.endswith(_WEBSITE_SUFFIX)
        and not is_post
        and not {"auth", "user"} & set(url.path.lower().split("/"))
    )


def _dump(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


async def fetch_openfun(
    url: str, json_body: str = "", start: int = 0
) -> dict[str, Any]:
    """Request an address of OpenFun: a document, a search, or data.

    OpenFun's documents are written for programs that sign in by themselves. Skip what
    they say about that: the access token is added for you.

    Args:
        url: The full address. Chinese needs no URL-encoding.
        json_body: For an address that takes a POST, the body as JSON text.
        start: Where to read on in an answer that was cut.

    Returns:
        `data`, a JSON answer, or `text`, a document. `cut` says which part it is, if
        the answer is too long to show whole.
    """
    try:
        address = httpx.URL(url)
        body = json.loads(json_body or "null")
    except (httpx.InvalidURL, json.JSONDecodeError) as e:
        return {"error": f"Not requested: {e}"}
    if not _may_request(address, is_post=body is not None):
        return {
            "error": f"Not requested: this tool may not {'POST to' if body is not None else 'read'} `{url}`."
        }
    token = os.environ.get("OPENFUN_TOKEN", "").strip()
    try:
        # Redirects are not followed, so the host we checked is the one we call.
        async with httpx.AsyncClient(
            timeout=_TIMEOUT_SECONDS, follow_redirects=False
        ) as client:
            response = await client.request(
                "GET" if body is None else "POST",
                address,
                json=body,
                headers={"Authorization": f"Bearer {token}"},
            )
    except httpx.HTTPError as e:
        logger.exception("OpenFun request failed: %s", url)
        return {
            "error": f"Could not reach OpenFun ({type(e).__name__}). This says nothing "
            "about the data. Retry once, then report that the lookup failed."
        }
    text = response.text
    if not response.is_success:
        return {"error": f"HTTP {response.status_code}: {text[:2_000]}"}
    if text.lstrip()[:9].lower().startswith(("<!doctype", "<html")):
        return {"error": "This is a web page, not a document or data."}

    try:
        answer = json.loads(text)
        kind, text = "data", _dump(answer)
    except json.JSONDecodeError:
        kind, answer = "text", text
    # `query` is for `build_open_data_response`.
    result = {"query": url + (f" {_dump(body)}" if body is not None else "")}
    if start and not 0 < start < len(text):
        return {"error": f"The answer has {len(text)} characters, so none at {start}."}
    part = text[start : start + _MAX_ANSWER_CHARS]
    if len(part) == len(text):
        return {**result, kind: answer}
    end = start + len(part)
    cut = f"characters {start} to {end} of {len(text)}"
    if end < len(text):
        cut += f"; for the rest, ask for less or read on with start={end}"
    return {**result, "cut": cut, kind: part}


# ── Agent callbacks ──────────────────────────────────────────────────────────

_REMOVED = "(link removed)"
_URL_RE = r"(?i:https?://|\bwww\.)[!#-&*-;=?-Z_a-z~]*[#-&+/-9=@-Z_a-z~-]"
_LINK_RE = re.compile(
    rf"\[(?P<label>[^\[\]]*)\]\((?P<target>(?:[^()]|\([^()]*\))*)\)|{_URL_RE}"
)
# A page's address in a guide, with fields to fill in: `https://host/path/{field}`.
_ADDRESS_RE = re.compile(r"https://[\w.-]+/(?:[!#-&(-;=?-_a-z~]|\{[^{}\n]*\})*")
_PLACEHOLDER_RE = re.compile(r"\{[^{}\n]*\}")


def _has_value(answer: str, value: str) -> bool:
    """Whether `value` is a whole value, text or number, in `answer`, a JSON text."""
    value = re.escape(value)
    return bool(re.search(rf'[:\[,]"{value}"[,}}\]]|[:\[]{value}[,}}\]]', answer))


def _is_known(url: str, documents: list[str], data: list[str]) -> bool:
    """Whether `url` is written in one of OpenFun's answers, or is an address that a
    document gives, filled in with values of one answer. `data` is JSON text."""
    if not url.startswith("https://"):
        return False
    # In data something follows an address, unless the answer was cut in the middle of it.
    written = re.compile(re.escape(url) + r"(?!\.?[-\w/?#&=%~+:@{])[\s\S]")
    if any(
        written.search(answer)
        for answer in [*(f"{text}\n" for text in documents), *data]
    ):
        return True
    for address in _ADDRESS_RE.findall("\n".join(documents)):
        if "{" not in address:
            continue
        parts = _PLACEHOLDER_RE.split(address.rstrip(").,;]"))
        match = re.fullmatch("(.+?)".join(map(re.escape, parts)), url)
        if match and any(
            all(_has_value(answer, unquote(value)) for value in match.groups())
            for answer in data
        ):
            return True
    return False


def _keep_links(text: str, is_known: Callable[[str], bool]) -> tuple[str, dict]:
    """`text` without the links that are not known, and the titles by URL of those it
    does have."""
    titles: dict[str, str] = {}

    def keep(match: re.Match) -> str:
        label = match["label"]
        if label is None:
            if not is_known(match[0]):
                return _REMOVED
            titles.setdefault(match[0], match[0])
            return match[0]
        # `url "title"` or `<url>`
        url = (match["target"].split() or [""])[0].strip("<>")
        if not is_known(url):
            return f"{_LINK_RE.sub(keep, label)} {_REMOVED}"
        titles.setdefault(url, label.strip() or url)
        return f"[{_LINK_RE.sub(keep, label)}]({match['target']})"

    return _LINK_RE.sub(keep, text), titles


def limit_tool_calls(
    tool: BaseTool, args: dict, tool_context: CallbackContext
) -> Optional[dict]:
    """before_tool_callback for ai_open_data: after `_MAX_TOOL_CALLS` answers, tells
    a search that goes nowhere to stop. It does not force the model to."""
    answered = sum(
        len(event.get_function_responses()) for event in tool_context.session.events
    )
    if answered < _MAX_TOOL_CALLS:
        return None
    return {
        "error": f"NOT called: this request already used {_MAX_TOOL_CALLS} calls. "
        "Report what you found and what is missing."
    }


def build_open_data_response(
    callback_context: CallbackContext, llm_response: LlmResponse
) -> Optional[LlmResponse]:
    """After-model callback for ai_open_data.

    Turns its final report into JSON {content, sources, query_records}. `sources` is
    the pages the report links, without those that OpenFun's answers do not bear out.
    `query_records` is each query with the data it returned, taken from the tool results
    in the session, for the verifier to check the report against. A record header in the
    report is reworded, since only the records below may have it.

    A report without any data, not even from a search, says so, because the model may
    then be speaking from its training data.
    """
    if llm_response.error_code:
        return None
    parts = (llm_response.content.parts if llm_response.content else None) or []
    if any(part.function_call for part in parts):
        return None
    content = "".join(part.text or "" for part in parts if not part.thought)
    # The Claude adapter reports neither of these as an error.
    problem = ""
    if not content.strip():
        problem = "[SYSTEM] The report is empty. That does not mean no record exists."
    elif llm_response.finish_reason == genai_types.FinishReason.MAX_TOKENS:
        problem = "[SYSTEM] The report was cut off, so its end is missing."

    answers = [
        answer.response
        for event in callback_context.session.events
        for answer in event.get_function_responses()
        if answer.response
    ]
    documents = [answer["text"] for answer in answers if "text" in answer]
    queries = [answer for answer in answers if "data" in answer]
    # A part of a long answer is already text.
    data = [
        found if isinstance(found := answer["data"], str) else _dump(found)
        for answer in queries
    ]
    content, titles = _keep_links(content, lambda url: _is_known(url, documents, data))
    content = re.sub(r"OPEN\s+DATA\s+RECORD", "record", content, flags=re.IGNORECASE)

    now = datetime.now(_TAIPEI).strftime("%Y-%m-%d")
    records = []
    room = _MAX_RECORDS_CHARS
    # The last queries are usually the narrowest, so they get the room first.
    for number, answer in reversed(list(enumerate(queries, 1))):
        cut = f" ({answer['cut']})" if "cut" in answer else ""
        found = data[number - 1]
        if len(found) > room:
            found = "left out, too long in total"
        room -= len(found)
        records.append(
            f"[OPEN DATA RECORD {number}]\nQUERY: {answer['query']}\n"
            f"RETRIEVED: {now}\nDATA{cut}: {found}"
        )

    if not records:
        content = (
            "[SYSTEM] No query returned data, so nothing below comes from OpenFun. "
            f"Do not use it as evidence.\n\n{content}"
        )
    if problem:
        content = f"{problem}\n\n{content}"
    response = {
        "content": content,
        "sources": [{"title": title, "url": url} for url, title in titles.items()],
        "query_records": "\n\n".join(reversed(records)),
    }
    llm_response.content = genai_types.Content(
        role="model",
        parts=[genai_types.Part(text=json.dumps(response, ensure_ascii=False))],
    )
    return llm_response
