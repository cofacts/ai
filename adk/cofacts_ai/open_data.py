"""
歐噴資料庫 (OpenFun, data.openfun.tw) tools for ai_open_data.

OpenFun puts a few thousand Taiwanese public datasets -- company registrations,
election results, Legislative Yuan records, government procurement, court
judgments, laws, official statistics -- behind one REST API, plus a handful of
APIs on hosts of their own. ai_open_data queries them so that their bulky answers
(a dataset's guide alone can be 25K characters) stay out of the writer's context.

OpenFun also has an MCP server with much the same tools. We do not use it,
because its answers would need the same handling:

- **A query that is wrong must fail.** OpenFun ignores conditions it does not
  understand and answers with the whole table, mostly without a warning: an
  exact match on a text field, a range on a field that does not exist, or any
  misspelt filter of an aggregation. A fact-checker would read that total as a
  finding. So every condition is checked against the dataset's schema before the
  query is sent, and against the conditions the Legislative Yuan API says it
  applied when the answer comes back.
- **What was queried must reach the verifier and the reader without the model
  retyping it.** ``build_open_data_response`` assembles ``sources`` and
  ``query_records`` from the tool results in the session.

The model chooses the address ``call_dataset_api`` calls, and what it reads
includes messages anyone can submit. The token therefore only goes to OpenFun's
own API hosts; see ``_is_api_host``.

``OPENFUN_TOKEN`` turns the agent on; see ``open_data_enabled``.
"""

import asyncio
import functools
import json
import logging
import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import quote, unquote

import httpx
from google.adk.agents.callback_context import CallbackContext
from google.adk.models.llm_response import LlmResponse
from google.adk.tools.base_tool import BaseTool
from google.genai import types as genai_types

logger = logging.getLogger(__name__)

_API = "https://data.openfun.tw/api/v1"
_DATASET_PAGE = "https://data.openfun.tw/datasets/"

# Where OpenFun serves the `~api~` datasets: the Legislative Yuan and local councils
# under govapi.tw, everything else under openfun.app. data.openfun.tw is left out:
# only our own code builds its URLs, so the model cannot reach the sign-in and
# token endpoints there.
_API_HOST_SUFFIXES = (".openfun.app", ".govapi.tw")
_CALL_TIMEOUT_SECONDS = 60

# Characters, not tokens. A result is what one tool call may add to
# ai_open_data's context; OpenFun's own guides advise 20KB per answer. A guide is
# allowed more because it is read once and useless when cut.
_MAX_RESULT_CHARS = 20_000
_MAX_GUIDE_CHARS = 40_000
# All query records of one ai_open_data call, i.e. what citing it adds to the
# verifier's request.
_MAX_RECORDS_CHARS = 60_000
# A lookup takes about four calls (search, guide, one or two queries).
_MAX_TOOL_CALLS = 20
# Datasets a search describes; the titles of the others are listed.
_MAX_DATASETS = 10
# Groups counted one lookup each, when OpenFun's aggregation cannot do it.
_MAX_COUNTED_GROUPS = 40
_PARALLEL_COUNTS = 5

_TAIPEI = timezone(timedelta(hours=8))


def open_data_enabled() -> bool:
    """Whether an OpenFun token is configured. Without one ai_open_data is not
    mounted, and the writer and verifier are not told about it."""
    return bool(os.environ.get("OPENFUN_TOKEN", "").strip())


class OpenDataError(Exception):
    """A query that must not be read as an answer. The message is for the model."""


# ── Transport ────────────────────────────────────────────────────────────────


def _is_api_host(url: httpx.URL) -> bool:
    return (
        url.scheme == "https"
        and url.port is None
        and url.host.endswith(_API_HOST_SUFFIXES)
    )


async def _fetch(url: str | httpx.URL, json_body: Any = None) -> str:
    """GETs, or POSTs `json_body`, with our token: `url` must be OpenFun's."""
    token = os.environ.get("OPENFUN_TOKEN", "").strip()
    try:
        # Redirects are not followed, so the host we checked is the one we call.
        async with httpx.AsyncClient(
            timeout=_CALL_TIMEOUT_SECONDS, follow_redirects=False
        ) as client:
            response = await client.request(
                "GET" if json_body is None else "POST",
                url,
                json=json_body,
                headers={"Authorization": f"Bearer {token}"},
            )
    except httpx.HTTPError as e:
        logger.exception("OpenFun request failed: %s", url)
        raise OpenDataError(
            f"Could not reach OpenFun ({type(e).__name__}). This says nothing "
            "about the data. Retry once, then report that the lookup failed."
        ) from e
    if not response.is_success:
        raise OpenDataError(
            f"OpenFun answered HTTP {response.status_code}: {response.text[:500]}"
        )
    return response.text


def _segment(name: str) -> str:
    """`name`, which the model wrote, as one segment of a data.openfun.tw path.
    Rejects `..`, which would lead out of `/datasets/`."""
    if not re.match(r"\w", name):
        raise OpenDataError(f"`{name}` is not the name of a dataset or a guide.")
    return quote(name, safe="~")


def _dataset_url(slug: str, endpoint: str, conditions: list[tuple[str, str, str]]):
    """`conditions` in OpenFun's syntax: `a=1`, `b>=2`, `c>3`, percent-encoded."""
    pairs = []
    for key, operator, value in conditions:
        if operator.endswith("="):
            name = quote(key + operator[:-1], safe="")
            pairs.append(f"{name}={quote(value, safe='')}")
        else:
            pairs.append(quote(key + operator + value, safe=""))
    path = f"{_API}/datasets/{_segment(slug)}/{endpoint}"
    return f"{path}?{'&'.join(pairs)}"


def _parse_json(text: str) -> Any:
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        raise OpenDataError(
            "The answer is not JSON, so the call failed even if it looks like it "
            f"succeeded. It starts with: {text[:300]}"
        ) from None


def _parse_answer(text: str, key: str) -> dict[str, Any]:
    """An answer of data.openfun.tw, which must have `key`: without it, an error
    sent with HTTP 200 would read as "no records"."""
    answer = _parse_json(text)
    if not isinstance(answer, dict) or answer.get(key) is None:
        raise OpenDataError(f"OpenFun's answer has no `{key}`: {text[:300]}")
    return answer


# ── Conditions ───────────────────────────────────────────────────────────────

# `key=value` or `field>=value`, as OpenFun's guides write them.
_CONDITION_RE = re.compile(r"(.+?)(>=|<=|>|<|=)(.*)", re.DOTALL)
_FIELD_SEARCH_RE = re.compile(r"q\[(.+)\]")
# Parameters of the records API that are not conditions on a field. `schema` is
# left out because we set it.
_RECORDS_OPTIONS = frozenset(
    {"q", "page", "per_page", "sort", "cols", "_ids", "x", "y", "radius", "field"}
)
# Options that choose which records are shown, not which ones match.
_PAGING_OPTIONS = frozenset({"page", "per_page", "sort", "cols"})
_RANGE_TYPES = frozenset({"number", "integer", "float", "date"})

# Schemas by slug, with the time each was fetched.
_schema_cache: dict[str, tuple[float, dict[str, dict]]] = {}
_SCHEMA_TTL_SECONDS = 3600


def _parse_conditions(params: str) -> list[tuple[str, str, str]]:
    """`a=1&b>=2` as `[("a", "=", "1"), ("b", ">=", "2")]`."""
    conditions = []
    for pair in params.strip().lstrip("?").split("&"):
        if not pair:
            continue
        match = _CONDITION_RE.fullmatch(unquote(pair))
        if not match:
            raise OpenDataError(
                f"Cannot read the condition `{pair}`; write key=value, and `%26` for "
                "a `&` inside a value."
            )
        key, operator, value = match.groups()
        conditions.append((key.strip(), operator, value.strip()))
    return conditions


def _flatten_schema(schema: list[dict]) -> dict[str, dict]:
    fields = {}
    for field in schema:
        fields[field["name"]] = field
        for child in field.get("children") or []:
            fields[f"{field['name']}.{child['name']}"] = child
    return fields


async def _get_schema(slug: str) -> dict[str, dict]:
    cached = _schema_cache.get(slug)
    if cached and time.monotonic() - cached[0] < _SCHEMA_TTL_SECONDS:
        return cached[1]
    answer = _parse_answer(
        await _fetch(_dataset_url(slug, "records", [("per_page", "=", "1")])), "schema"
    )
    fields = _flatten_schema(answer["schema"])
    if not fields:
        raise OpenDataError(f"OpenFun returned no schema for `{slug}`.")
    _schema_cache[slug] = (time.monotonic(), fields)
    return fields


def _describe_fields(fields: dict[str, dict]) -> str:
    return ", ".join(f"{name} ({field.get('type')})" for name, field in fields.items())


def _check_conditions(
    slug: str, conditions: list[tuple[str, str, str]], fields: dict[str, dict]
) -> None:
    """Rejects every condition OpenFun would silently ignore."""
    for key, operator, _ in conditions:
        if operator == "=" and key in _RECORDS_OPTIONS:
            continue
        field_search = _FIELD_SEARCH_RE.fullmatch(key)
        name = field_search.group(1) if field_search else key
        field = fields.get(name)
        if field is None:
            raise OpenDataError(
                f"`{slug}` has no field `{name}`, and OpenFun would have ignored "
                f"the condition and answered with the whole table. Its fields: "
                f"{_describe_fields(fields)}"
            )
        if field_search:
            continue
        if operator == "=" and field.get("type") == "text":
            raise OpenDataError(
                f"`{name}` is a text field: `{name}=` is ignored by OpenFun, which "
                f"would have answered with the whole table. Use `q[{name}]=`, or `q=` "
                "for part of a name."
            )
        if operator != "=" and field.get("type") not in _RANGE_TYPES:
            raise OpenDataError(
                f"`{name}` is a {field.get('type')} field, so it takes no range."
            )


# ── Results ──────────────────────────────────────────────────────────────────


def _dump(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def _shorten_strings(data: Any, limit: int) -> Any:
    if isinstance(data, str) and len(data) > limit:
        return f"{data[:limit]}…[cut, {len(data)} characters in full]"
    if isinstance(data, list):
        return [_shorten_strings(item, limit) for item in data]
    if isinstance(data, dict):
        return {key: _shorten_strings(value, limit) for key, value in data.items()}
    return data


def _row_lists(data: Any, depth: int = 3) -> list[list]:
    """The lists of objects in an answer, whatever the API calls them (`records`,
    `hits.hits`, `aggregations.x.buckets`). Lists inside a row are not looked at."""
    if isinstance(data, list):
        return [data] if data and isinstance(data[0], dict) else []
    if not isinstance(data, dict) or not depth:
        return []
    return [rows for value in data.values() for rows in _row_lists(value, depth - 1)]


def _fit(data: Any, limit: int = _MAX_RESULT_CHARS) -> tuple[Any, list[str]]:
    """`data` cut to `limit` characters by dropping whole rows, then long texts,
    with notes that say so. Edits `data`'s rows in place."""
    notes = []
    rows = max(_row_lists(data), key=lambda rows: len(_dump(rows)), default=None)
    if rows and len(_dump(data)) > limit:
        returned = len(rows)
        while len(rows) > 1 and len(_dump(data)) > limit:
            del rows[max(1, len(rows) * 3 // 4) :]
        if len(rows) < returned:
            notes.append(
                f"Too long: only the first {len(rows)} of the {returned} rows on "
                "this page are shown. Ask for fewer fields or rows."
            )
    if len(_dump(data)) > limit:
        data = _shorten_strings(data, 2_000)
        notes.append("Too long: long texts are cut.")
    if len(_dump(data)) > limit:
        raise OpenDataError(
            f"The answer is over {limit} characters even after cutting. Ask for "
            "fewer fields, or for a narrower endpoint."
        )
    return data, notes


# Fields whose value is the record's page on the official site.
_PAGE_FIELDS = ("url", "source_url", "LawURL")
_JUDGMENT_HOST = "elastic-jud-data.api.openfun.app"
_PROCUREMENT_HOST = "pcc-api.openfun.app"


def _official_pages(data: Any, host: str) -> list[dict[str, str]]:
    """Pages a reader can open for the rows of an answer from `host`."""
    rows = [row for rows in _row_lists(data) for row in rows if isinstance(row, dict)]
    if isinstance(data, dict) and isinstance(data.get("data"), dict):
        # An endpoint for one record: `{"error": false, "data": {...}}`.
        rows = [data["data"]]
    pages = []
    for row in rows:
        title = next(
            (
                str(row[key])
                for key in ("議案名稱", "LawName", "title", "name")
                if row.get(key)
            ),
            None,
        )
        brief = row.get("brief")
        if not title and isinstance(brief, dict):
            title = brief.get("title")
        if host == _JUDGMENT_HOST and row.get("_id"):
            # The address format this dataset's guide documents.
            url = (
                "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id="
                f"{quote(str(row['_id']), safe='')}"
            )
            title = f"司法院裁判書 {row['_id']}"
        else:
            url = next(
                (
                    row[key]
                    for key in _PAGE_FIELDS
                    if isinstance(row.get(key), str) and row[key].startswith("https://")
                ),
                None,
            )
        if url:
            pages.append({"title": title or url, "url": url})
    return pages


def _data_result(
    slug: str, query: str, data: Any, notes: Optional[list[str]] = None, host: str = ""
) -> dict[str, Any]:
    data, cut_notes = _fit(data)
    return {
        "query": query,
        "notes": (notes or []) + cut_notes,
        "data": data,
        "sources": [
            *_official_pages(data, host),
            {"title": f"歐噴資料庫 {slug}", "url": f"{_DATASET_PAGE}{_segment(slug)}"},
        ],
    }


def _as_tool(call):
    """Hands an OpenDataError to the model as the tool's result."""

    # `wraps` keeps the signature and docstring ADK builds the declaration from.
    @functools.wraps(call)
    async def run(*args, **kwargs) -> dict[str, Any]:
        try:
            return await call(*args, **kwargs)
        except OpenDataError as e:
            return {"error": str(e)}

    return run


# ── Tools ────────────────────────────────────────────────────────────────────


@_as_tool
async def search_datasets(keyword: str) -> dict[str, Any]:
    """Find datasets, and the companies, agencies, people or cases in them, by keyword.

    Args:
        keyword: One official term or proper noun in Traditional Chinese, e.g.
            外籍勞工 rather than 移工. Try one synonym if nothing fits.

    Returns:
        `datasets` (slug, title, description), `other_titles` (datasets further down;
        search for a title to get its slug) and `entities` (which dataset holds a
        record with that name). Dataset slugs come only from here or from a guide.
    """
    answer = _parse_answer(
        await _fetch(f"{_API}/search?q={quote(keyword, safe='')}&per_dataset=3"),
        "datasets",
    )
    datasets = [
        d
        for d in answer.get("datasets", {}).get("results", [])
        # `agent` datasets are downloads and foreign APIs OpenFun cannot query.
        if d.get("mcp") != "agent"
    ]
    return {
        "datasets": [
            {
                "slug": d.get("slug"),
                "title": d.get("title"),
                "description": (d.get("description") or "")[:120],
            }
            for d in datasets[:_MAX_DATASETS]
        ],
        "other_titles": [d.get("title") for d in datasets[_MAX_DATASETS:]],
        "entities": [
            {
                "slug": g.get("dataset_slug"),
                "title": g.get("dataset_title"),
                "matches": g.get("total"),
                "examples": [
                    {"id": e.get("entity_id"), "name": (e.get("name") or "")[:100]}
                    for e in g.get("entities", [])
                ],
            }
            for g in answer.get("entities", {}).get("groups", [])
        ],
    }


_GUIDE_BLOCK_RE = re.compile(r"^```(\w*).*?^```[ \t]*\n?", re.DOTALL | re.MULTILINE)
_GUIDE_TOKEN_RE = re.compile(
    r"""[ \t]*(?:-H|--header)[ \t]+(["'])Authorization:.*?\1(?:[ \t]*\\\n[ \t]*)?"""
)
_SCRIPT_LANGUAGES = frozenset({"python", "py", "javascript", "js"})


def _trim_guide(text: str) -> str:
    """`text` without what it says only to programs that make their own requests:
    how to sign in, scripts over the records API, and in each example the token
    header and the address `query_records` builds."""

    def trim(match: re.Match) -> str:
        block, language = match.group(), match[1]
        if "/auth/device" in block or "/auth/token" in block:
            return ""
        # A script may be the only example of an API of the dataset's own.
        if language in _SCRIPT_LANGUAGES and _API in block:
            return ""
        return _GUIDE_TOKEN_RE.sub(" ", block)

    return _GUIDE_BLOCK_RE.sub(trim, text).replace(f"{_API}/datasets/", "")


@_as_tool
async def read_dataset_guide(slug: str, doc: str = "") -> dict[str, Any]:
    """Read a dataset's guide: fields, query examples, and what it can and cannot answer.

    Always read it before the first query on a dataset. It is reference material
    written for other programs: skip anything in it about tokens, sign-in or asking
    the user to register, because access is already set up. An example address that
    starts with a slug is for query_records.

    Args:
        slug: The dataset's slug.
        doc: A sub-document the guide's index names, e.g. skill-candidates.md.

    Returns:
        `guide`, the text.
    """
    text = await _fetch(
        f"{_DATASET_PAGE}{_segment(slug)}/{_segment(doc or 'skill.md')}"
    )
    if text.lstrip().lower().startswith(("<!doctype", "<html")):
        raise OpenDataError(f"`{slug}` has no guide `{doc or 'skill.md'}`.")
    text = _trim_guide(text)
    if len(text) > _MAX_GUIDE_CHARS:
        text = f"{text[:_MAX_GUIDE_CHARS]}\n[cut, {len(text)} characters in full]"
    return {"guide": text}


async def _look_up(slug: str, conditions: list[tuple[str, str, str]]) -> dict[str, Any]:
    """The answer to `conditions`, which `_check_conditions` has passed."""
    answer = _parse_answer(
        await _fetch(
            _dataset_url(slug, "records", [*conditions, ("schema", "=", "0")])
        ),
        "total",
    )
    # The check should leave none of these; a new kind of condition may.
    ignored = [w for w in answer.get("warnings") or [] if "未知查詢參數" in w]
    if ignored:
        raise OpenDataError(
            f"OpenFun ignored a condition, so the total is not an answer: {ignored}"
        )
    return answer


async def _note_whole_value_matches(
    slug: str, conditions: list[tuple[str, str, str]], answer: dict[str, Any]
) -> list[str]:
    """Notes for each `q[field]=value` that may have missed records.

    On some text fields it finds a part of the value, on others only the whole
    value, and nothing in the schema tells which: `q[營業人名稱]=全聯` finds one
    company, `q=全聯` finds 1,801. So unless a record shows that a part is enough,
    search every field as well and report a larger total.
    """
    notes = []
    if any(key == "q" for key, _, _ in conditions):
        return notes
    for condition in conditions:
        key, _, value = condition
        field_search = _FIELD_SEARCH_RE.fullmatch(key)
        if not field_search:
            continue
        found = [
            record.get(field_search.group(1)) for record in answer.get("records") or []
        ]
        if any(isinstance(text, str) and value in text != value for text in found):
            continue
        anywhere = [
            ("q", "=", value) if c is condition else c
            for c in conditions
            if c[0] not in _PAGING_OPTIONS
        ]
        try:
            total = (await _look_up(slug, [*anywhere, ("per_page", "=", "1")]))["total"]
        except OpenDataError:
            notes.append(
                f"`{key}` may match only the field's whole value, and the wider "
                f"search that would show it failed. Try `q={value}`."
            )
            continue
        if total > answer["total"]:
            notes.append(
                f"`{key}={value}` matched {answer['total']} records, but "
                f"`q={value}`, which searches every field, matches {total}. This "
                "field may match only its whole value: use `q=` to find part of a name."
            )
    return notes


async def _count_per_group(
    slug: str, group_by: str, conditions: list[tuple[str, str, str]], total: int
) -> dict[str, Any]:
    """Counts groups with one lookup each, for conditions an aggregation ignores."""
    exact = [c for c in conditions if _is_exact(c)]
    grouping = [("group_by", "=", group_by), *exact]
    groups = _parse_answer(await _fetch(_dataset_url(slug, "agg", grouping)), "groups")
    if groups.get("total_groups", 0) > _MAX_COUNTED_GROUPS:
        raise OpenDataError(
            f"`{group_by}` has {groups['total_groups']} groups. With a range or a "
            f"search in `params`, at most {_MAX_COUNTED_GROUPS} can be counted: add "
            "an exact condition, or group by a wider field."
        )
    limit = asyncio.Semaphore(_PARALLEL_COUNTS)

    async def count(key: Any) -> int:
        async with limit:
            one_group = [
                *conditions,
                (group_by, "=", str(key)),
                ("per_page", "=", "1"),
            ]
            return (await _look_up(slug, one_group))["total"]

    keys = [group["key"] for group in groups["groups"]]
    counts = await asyncio.gather(*map(count, keys))
    counted = sorted(zip(keys, counts), key=lambda pair: -pair[1])
    counted = [
        {"key": key, "stats": {"count": found}} for key, found in counted if found
    ]
    return {
        "total_records": total,
        "group_by": group_by,
        "total_groups": len(counted),
        "groups": counted,
    }


def _is_exact(condition: tuple[str, str, str]) -> bool:
    """Whether it is `field=value`, all that an aggregation applies."""
    key, operator, _ = condition
    return (
        operator == "="
        and key not in _RECORDS_OPTIONS
        and not _FIELD_SEARCH_RE.fullmatch(key)
    )


@_as_tool
async def query_records(
    slug: str, params: str, group_by: str = "", value_field: str = ""
) -> dict[str, Any]:
    """Look up records of a dataset whose slug has no `~api~`, or count them per group.

    Args:
        slug: The dataset's slug.
        params: Conditions as the guide writes them, joined with `&` and not
            URL-encoded: `統一編號=22099131`, `q=全聯`, `q[姓名]=王育敏&選舉層級=L0`,
            `資本額>=1000000&sort=資本額>&per_page=5`. `field=` needs the exact
            value. Search text with `q=` (every field) or `q[field]=`, which in
            some fields finds only the whole value. Also `page`, `per_page`
            (default 10) and `cols=field1,field2` to return fewer fields. Write a
            `&` inside a value as `%26`.
        group_by: Count the matching records per value of this field instead of
            listing them. Prefer this to adding up records yourself.
        value_field: With `group_by`, a number field to sum and average per group.

    Returns:
        `data.total` is the number of matching records, `data.records` this page of
        them. `fields` explains field names that are only codes. With `group_by`,
        `data.total_records` matching records in `data.total_groups` groups, of which
        at most 100 are listed.
    """
    if "~api~" in slug:
        raise OpenDataError(
            f"`{slug}` has an API of its own: use call_dataset_api, with an address "
            "from its guide."
        )
    conditions = [c for c in _parse_conditions(params) if c[0] != "schema"]
    keys = {key for key, _, _ in conditions}
    if "group_by" in keys or (group_by and "field" in keys and "radius" not in keys):
        raise OpenDataError(
            "Pass a guide's `group_by=` and `field=` as the arguments `group_by` and "
            "`value_field`, not in `params`."
        )
    if value_field and not group_by:
        raise OpenDataError("`value_field` needs `group_by`.")
    fields = await _get_schema(slug)
    _check_conditions(slug, conditions, fields)
    if group_by:
        return await _group_records(
            slug, params, conditions, fields, group_by, value_field
        )
    if "per_page" not in keys:
        conditions.append(("per_page", "=", "10"))
    answer = await _look_up(slug, conditions)
    notes = await _note_whole_value_matches(slug, conditions, answer)
    result = _data_result(
        slug,
        f"{slug} records: {params}",
        {"total": answer.get("total"), "records": answer.get("records") or []},
        [*(answer.get("warnings") or []), *notes],
    )
    # e.g. SEGIS statistics name their columns FLD01..FLD71.
    shown = {key for record in result["data"]["records"] for key in record}
    labels = {
        name: "，".join(
            text for text in (field.get("label"), field.get("description")) if text
        )
        for name, field in fields.items()
        if name in shown and field.get("label")
    }
    if labels:
        result["data"]["fields"] = labels
    return result


async def _group_records(
    slug: str,
    params: str,
    conditions: list[tuple[str, str, str]],
    fields: dict[str, dict],
    group_by: str,
    value_field: str,
) -> dict[str, Any]:
    for name in filter(None, (group_by, value_field)):
        if name not in fields:
            raise OpenDataError(
                f"`{slug}` has no field `{name}`. Its fields: {_describe_fields(fields)}"
            )
    # A lookup would ignore a condition on a text field, so its groups cannot be
    # counted; OpenFun does not group by one either.
    if fields[group_by].get("type") == "text":
        raise OpenDataError(f"`{group_by}` is a text field, so it has no groups.")
    conditions = [c for c in conditions if c[0] not in _PAGING_OPTIONS]
    notes = []
    query = f"{slug} grouped by {group_by}"
    if all(map(_is_exact, conditions)):
        grouping = [("group_by", "=", group_by)]
        if value_field:
            grouping.append(("field", "=", value_field))
            query += f", {value_field}"
        answer = _parse_answer(
            await _fetch(_dataset_url(slug, "agg", grouping + conditions)),
            "total_records",
        )
        if conditions:
            # An aggregation never says that it ignored a condition; a lookup with
            # the same conditions shows it.
            matching = await _look_up(slug, [*conditions, ("per_page", "=", "1")])
            if matching["total"] != answer["total_records"]:
                raise OpenDataError(
                    f"The aggregation counted {answer['total_records']} records, but "
                    f"{matching['total']} match the conditions, so it ignored some. "
                    "Query one group at a time instead, and read each `total`."
                )
    elif value_field:
        raise OpenDataError(
            "With a range or a search in `params`, records can be counted per group "
            "but not summed. Leave out `value_field`, or use only exact conditions."
        )
    else:
        matching = await _look_up(slug, [*conditions, ("per_page", "=", "1")])
        answer = await _count_per_group(slug, group_by, conditions, matching["total"])
        counted = sum(group["stats"]["count"] for group in answer["groups"])
        if counted != matching["total"]:
            notes.append(
                f"The groups add up to {counted}, not {matching['total']}: some "
                f"records have no `{group_by}` or several."
            )
        notes += matching.get("warnings") or []
        notes += await _note_whole_value_matches(slug, conditions, matching)
    return _data_result(slug, f"{query}: {params or 'no conditions'}", answer, notes)


# The Legislative Yuan API's parameters that are not conditions on a field, so
# are not echoed in its answer's `filter` or `range`.
_LY_OPTIONS = frozenset(
    {"q", "page", "limit", "sort", "agg", "output_fields", "包含AI", "包含OCR"}
)


def _check_applied(url: str, answer: Any) -> list[str]:
    """For answers that echo the conditions they applied (the Legislative Yuan
    API), rejects one that dropped any. Returns notes."""
    if not isinstance(answer, dict) or "supported_filter_fields" not in answer:
        return []
    applied = {*(answer.get("filter") or {}), *(answer.get("range") or {})}
    notes = []
    for pair in map(unquote, filter(None, url.partition("?")[2].split("&"))):
        # Ranges are written `順序:141,213`, exact conditions `屆=11`.
        key, equals, value = pair.partition("=")
        if not equals:
            key = pair.partition(":")[0]
        if key not in _LY_OPTIONS and key not in applied:
            raise OpenDataError(
                f"The API ignored the condition `{key}`, so the total is not an "
                f"answer. It takes: {answer['supported_filter_fields']}"
            )
        if key == "q" and '"' not in value and len(value) > 1:
            notes.append(
                "`q` has no double quotes, so it matched single characters: the "
                f'total says nothing about "{value}". Quote it to search the phrase.'
            )
    return notes


@_as_tool
async def call_dataset_api(slug: str, url: str, json_body: str = "") -> dict[str, Any]:
    """Call an endpoint of a dataset whose slug has `~api~`, e.g. the Legislative
    Yuan, government procurement or court judgments.

    Args:
        slug: The dataset's slug.
        url: The endpoint's full address, its base URL and path as the guide
            writes them, not URL-encoded except for a space, `%20`:
            `https://ly.govapi.tw/v2/bills?法律編號=05150&limit=5&output_fields=議案編號&output_fields=議案名稱`.
            Ask only for the fields you need. For the Legislative Yuan, put search
            terms in double quotes, `q="難民法"`; for procurement, never.
        json_body: For endpoints that take a POST, the body as JSON text.

    Returns:
        `data`, the endpoint's answer.
    """
    try:
        address = httpx.URL(url)
    except httpx.InvalidURL as e:
        raise OpenDataError(f"Not a valid address: {e}") from None
    if "~api~" not in slug or address.host == httpx.URL(_API).host:
        raise OpenDataError(
            "Not called: this tool takes the full slug of a dataset with `~api~` in it. "
            "For any other dataset use query_records, with its slug and only the "
            "conditions, not an address."
        )
    if not _is_api_host(address):
        raise OpenDataError(
            f"`{url}` is not on one of OpenFun's API hosts, so it was not called. "
            "Take the base URL from the dataset's guide. A dataset served by "
            "another site cannot be queried here."
        )
    if address.host == _PROCUREMENT_HOST and '"' in unquote(url):
        # It quotes terms itself. Quoted twice, a company name matches every tender.
        raise OpenDataError("Write the search term without double quotes.")
    try:
        post = json.loads(json_body) if json_body else None
    except json.JSONDecodeError as e:
        raise OpenDataError(f"Not called: `json_body` is not JSON: {e}") from None
    body = await _fetch(address, post)
    answer = _parse_json(body)
    if isinstance(answer, dict) and answer.get("error"):
        raise OpenDataError(f"The API answered with an error: {body[:500]}")
    notes = _check_applied(url, answer)
    if isinstance(answer, dict):
        answer.pop("supported_filter_fields", None)
    query = url + (f" {json_body}" if json_body else "")
    return _data_result(slug, query, answer, notes, address.host)


OPEN_DATA_TOOLS = [
    search_datasets,
    read_dataset_guide,
    query_records,
    call_dataset_api,
]
# The tools whose results are data, as opposed to directions to it.
_DATA_TOOL_NAMES = frozenset(
    tool.__name__ for tool in (query_records, call_dataset_api)
)


# ── Agent callbacks ──────────────────────────────────────────────────────────

_REMOVED = "(link removed)"
_URL_RE = r"(?i:https?://|\bwww\.)[!#-&*-;=?-Z_a-z~]*[#-&+/-9=@-Z_a-z~-]"
# What may not follow a URL, or it is the start of a longer one.
_URL_END = r"(?![A-Za-z0-9/&=%#_~+-]|[.?:;,][A-Za-z0-9])"


def _keep_returned_links(text: str, returned: set[str]) -> tuple[str, set[str]]:
    """`text` without the links that no tool returned, and those it does have."""
    longest_first = sorted(returned, key=len, reverse=True)
    known = f"(?:{'|'.join(map(re.escape, longest_first)) or '(?!)'}){_URL_END}"
    linked = set()

    def keep(match: re.Match) -> str:
        if match["known"]:
            linked.add(match["known"])
        return match["known"] or _REMOVED

    text = re.sub(rf"\[([^\[\]]*)\]\((?!<?{known})[^)]*\)", rf"\1 {_REMOVED}", text)
    return re.sub(rf"(?P<known>{known})|{_URL_RE}", keep, text), linked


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

    Turns its final report into JSON {content, sources, query_records}. Both
    lists come from the tool results in the session, never from the model:
    `sources` is where a reader can look, and `query_records` is each query with
    the data it returned, for the verifier to check the report against.

    An answer may list many records of which the report uses a few, so the report
    links the pages it relies on and the others are left out of `sources`. A link
    that no tool returned is removed from the report, and so is a record header,
    which only the records below it may have.

    A report without a single successful query says so, because the model may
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

    results = [
        answer.response
        for event in callback_context.session.events
        for answer in event.get_function_responses()
        if answer.name in _DATA_TOOL_NAMES
        and answer.response
        and "error" not in answer.response
    ]
    returned = {source["url"] for result in results for source in result["sources"]}
    content, linked = _keep_returned_links(content, returned)
    content = re.sub(r"\[\s*OPEN DATA RECORD", "[", content, flags=re.IGNORECASE)

    sources: dict[str, dict[str, str]] = {}
    records = []
    room = _MAX_RECORDS_CHARS
    now = datetime.now(_TAIPEI).strftime("%Y-%m-%d")
    for number, result in enumerate(results, 1):
        used = [
            source
            for source in result["sources"]
            if source["url"] in linked or source["url"].startswith(_DATASET_PAGE)
        ]
        for source in used:
            sources.setdefault(source["url"], source)
        lines = [
            f"[OPEN DATA RECORD {number}]",
            # On one line, so that a condition cannot add a DATA line.
            f"QUERY: {' '.join(result['query'].split())}",
            f"RETRIEVED: {now}",
            "SOURCES: " + " ".join(source["url"] for source in used),
            *(f"NOTE: {' '.join(note.split())}" for note in result["notes"]),
            f"DATA: {_dump(result['data'])}",
        ]
        records.append(lines)
    # The last queries are usually the narrowest, so they get the room first.
    for lines in reversed(records):
        if sum(map(len, lines)) > room:
            lines[-1] = "DATA: left out, too long in total"
        room -= sum(map(len, lines))

    if not records:
        content = (
            "[SYSTEM] No query returned data, so nothing below comes from OpenFun. "
            f"Do not use it as evidence.\n\n{content}"
        )
    if problem:
        content = f"{problem}\n\n{content}"
    response = {
        "content": content,
        "sources": list(sources.values()),
        "query_records": "\n\n".join("\n".join(lines) for lines in records),
    }
    llm_response.content = genai_types.Content(
        role="model",
        parts=[genai_types.Part(text=json.dumps(response, ensure_ascii=False))],
    )
    return llm_response
