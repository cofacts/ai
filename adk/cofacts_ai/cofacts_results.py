"""
Keep Cofacts tool results small enough to put in a model's request.

One ``search_cofacts_database`` call used to return up to 830K characters:
whole crawled pages, every reply in full, and ten related articles per match.
Two such results pushed ai_writer past Claude's 1M-token limit, and since they
stay in the session's history, every later turn failed too (cofacts/ai#212).

The trimming happens where a result is *read* -- ``prepare_writer_request`` for
the writer, ``writer_citations`` for a sub-agent it is quoted to -- and not in
the tool, so the stored event stays whole:

- A session that already holds oversized results works again.
- ``archived_pages`` still finds the full page text Cofacts crawled, which the
  verifier falls back to when a live fetch fails.

The result only depends on the stored response, so every request sends the same
prefix, as prompt caching needs.

Decision record: ``docs/decisions/20261227-trim-cofacts-results-when-sent.md``.
"""

import json
import re
from typing import Any, Callable, Optional

from .tools import get_single_cofacts_article, search_cofacts_database

# Budgets in characters of the serialized result. Chinese text is roughly one
# token per character.
_SEARCH_BUDGET = 40_000
_ARTICLE_BUDGET = 100_000

# Prose that may be cut. Ids, URLs and dates are useless unless whole.
_PROSE_KEYS = frozenset({"text", "summary", "reference", "comment", "reason", "title"})
# ASCII only: Chinese text often follows a URL without a space.
_URL_RE = re.compile(r"https?://[!-~]+")

# (longest prose, longest list), tried in order until the result fits.
#
# The most reported articles are large because of hundreds of short reply
# requests, so lists go first: the message and its replies are what matter.
_ARTICLE_LEVELS = (
    (8_000, 300),
    (8_000, 100),
    (8_000, 50),
    (8_000, 20),
    (4_000, 20),
    (2_000, 20),
    (1_000, 20),
    (500, 10),
    (300, 5),
    (100, 2),
    (50, 1),
)
# A search is for spotting which articles matter, so it needs less of each.
_SEARCH_LEVELS = (
    (1_000, None),
    (500, 20),
    (500, 10),
    (300, 5),
    (200, 3),
    (100, 2),
    (50, 1),
)

_SEARCH_NOTE = (
    "Long texts and lists in these search results were cut to save space, and "
    "`stats` is the total of the daily numbers of the last 90 days. Call "
    "get_single_cofacts_article with an article's id to read it in full before "
    "relying on it."
)
_ARTICLE_NOTE = (
    "This article is very large, so long texts and lists in it were cut to save space."
)


def _size(value: Any) -> int:
    return len(json.dumps(value, ensure_ascii=False, default=str))


def _cut_prose(text: str, longest: int) -> str:
    if len(text) <= longest:
        return text
    end = longest
    # Half a URL still looks like one the model could open or cite.
    for url in _URL_RE.finditer(text):
        if url.start() < end < url.end():
            end = url.start()
            break
    return f"{text[:end]}… [cut: {end} of {len(text)} characters shown]"


def _cut_list(items: list, longest: Optional[int], *, newest: bool) -> list:
    if longest is None or len(items) <= longest:
        return items
    shown = items[-longest:] if newest else items[:longest]
    return [*shown, f"[cut: {longest} of {len(items)} items shown]"]


def _cut(value: Any, max_prose: int, max_items: Optional[int], key: str = "") -> Any:
    """A copy of `value` with long prose and long lists cut."""
    if isinstance(value, str):
        return _cut_prose(value, max_prose) if key in _PROSE_KEYS else value
    if isinstance(value, list):
        # `stats` runs from the oldest day to the newest.
        kept = _cut_list(value, max_items, newest=key == "stats")
        return [_cut(item, max_prose, max_items) for item in kept]
    if isinstance(value, dict):
        return {k: _cut(v, max_prose, max_items, k) for k, v in value.items()}
    return value


def _fit(node: Any, budget: int, levels: tuple) -> Any:
    """`node`, cut only as far as it takes to fit `budget`."""
    if _size(node) <= budget:
        return node
    cut = node
    for max_prose, max_items in levels:
        cut = _cut(node, max_prose, max_items)
        if _size(cut) <= budget:
            break
    return cut


def _total_stats(stats: Any) -> Any:
    """Daily numbers added up: 90 days of them outweigh the article itself."""
    if not isinstance(stats, list):
        return stats
    totals: dict = {}
    for day in stats:
        for key, value in day.items() if isinstance(day, dict) else ():
            if isinstance(value, (int, float)):
                totals[key] = totals.get(key, 0) + value
    return totals


def _edited_nodes(edges: list, edit: Callable[[dict], dict]) -> list:
    return [
        {**edge, "node": edit(edge["node"])}
        if isinstance(edge, dict) and isinstance(edge.get("node"), dict)
        else edge
        for edge in edges
    ]


def _trim_search(response: dict) -> dict:
    data = response.get("data")
    if not isinstance(data, dict) or not isinstance(data.get("edges"), list):
        return response
    # Only in results stored before the tool stopped asking for it.
    edges = _edited_nodes(
        data["edges"],
        lambda node: {k: v for k, v in node.items() if k != "relatedArticles"},
    )
    if _size(edges) <= _SEARCH_BUDGET:
        return {**response, "data": {**data, "edges": edges}}

    edges = _edited_nodes(
        edges,
        lambda node: (
            {**node, "stats": _total_stats(node["stats"])} if "stats" in node else node
        ),
    )
    # Every article gets an equal share, and what short ones leave over goes to
    # the longer ones. One huge article must not crowd out the other matches.
    left = _SEARCH_BUDGET
    order = sorted(range(len(edges)), key=lambda i: _size(edges[i]))
    for done, i in enumerate(order):
        edges[i] = _fit(edges[i], left // (len(order) - done), _SEARCH_LEVELS)
        left = max(0, left - _size(edges[i]))

    # Ids and URLs are never cut, so a very long list can still be too big.
    found = len(edges)
    while len(edges) > 1 and _size(edges) > _SEARCH_BUDGET * 1.25:
        edges.pop()
    note = _SEARCH_NOTE
    if dropped := found - len(edges):
        note += (
            f" The last {dropped} matches were left out: to get them, search again "
            "with the `cursor` of the last match shown here as `after`."
        )
    return {**response, "data": {**data, "edges": edges}, "trimmed": note}


def trim_cofacts_result(tool_name: Optional[str], response: dict) -> dict:
    """`response` as a model should see it. Never changes `response` itself.

    A result that already fits stays as it is, except that a search loses
    `relatedArticles`. Results of other tools are left alone.
    """
    if tool_name == search_cofacts_database.__name__:
        return _trim_search(response)
    if tool_name == get_single_cofacts_article.__name__:
        fitted = _fit(response, _ARTICLE_BUDGET, _ARTICLE_LEVELS)
        return response if fitted is response else {**fitted, "trimmed": _ARTICLE_NOTE}
    return response
