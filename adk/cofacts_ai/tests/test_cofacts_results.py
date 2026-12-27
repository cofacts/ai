"""Tests for cutting Cofacts tool results to a size a model can take (#212)."""

import asyncio
import copy
import json
from typing import Any, cast

import pytest
from google.adk.agents.callback_context import CallbackContext
from google.adk.models.llm_request import LlmRequest
from google.genai import types as genai_types

from cofacts_ai import tools
from cofacts_ai.cofacts_results import trim_cofacts_result
from cofacts_ai.writer_request import prepare_writer_request

SEARCH = "search_cofacts_database"
ARTICLE = "get_single_cofacts_article"
LONG_URL = "https://example.com/" + "a" * 3_000


def article(i: int = 0, page_chars: int = 40_000, replies: int = 3) -> dict:
    return {
        "id": f"article-{i}",
        "text": f"訊息{i}" + "文" * 3_000,
        "hyperlinks": [{"url": LONG_URL, "summary": "頁" * page_chars}],
        "factCheckResponses": [
            {
                "reply": {"id": f"reply-{i}-{r}", "text": "回" * 2_000},
                "feedbacks": [{"vote": "UPVOTE", "comment": "讚" * 200}] * 5,
            }
            for r in range(replies)
        ],
        "stats": [{"date": "2026-12-01", "lineUser": 2, "webUser": None}] * 90,
        "relatedArticles": {"edges": [{"node": {"id": "x", "text": "似" * 2_000}}]},
    }


def search_result(count: int = 20, **kwargs: Any) -> dict:
    return {
        "data": {
            "totalCount": 999,
            "edges": [
                {"node": article(i, **kwargs), "cursor": f"c{i}"} for i in range(count)
            ],
        },
        "cite_as": f"[^{SEARCH}-abc]",
        "cite_hint": "hint",
    }


def size(value: Any) -> int:
    return len(json.dumps(value, ensure_ascii=False))


def test_search_result_fits_and_keeps_every_article():
    # URLs are never cut, so use a short one here to leave room for 20 articles.
    response = search_result()
    for edge in response["data"]["edges"]:
        edge["node"]["hyperlinks"][0]["url"] = "https://example.com/a"
    original = copy.deepcopy(response)
    assert size(response) > 800_000

    trimmed = trim_cofacts_result(SEARCH, response)

    assert size(trimmed) < 41_000
    assert [e["node"]["id"] for e in trimmed["data"]["edges"]] == [
        f"article-{i}" for i in range(20)
    ]
    first = trimmed["data"]["edges"][0]["node"]
    assert "relatedArticles" not in first
    assert first["stats"] == {"lineUser": 180}
    assert first["text"].startswith("訊息0")
    assert "of 3003 characters shown]" in first["text"]
    assert trimmed["cite_as"] == f"[^{SEARCH}-abc]"
    assert ARTICLE in trimmed["trimmed"]
    # The stored event is what archived_pages and the session database read.
    assert response == original


def test_one_huge_article_does_not_shrink_the_others():
    response = search_result(count=1, page_chars=200_000)
    small = {"node": {"id": "small", "text": "短" * 1_500}}
    response["data"]["edges"] += [small] * 9
    trimmed = trim_cofacts_result(SEARCH, response)
    assert trimmed["data"]["edges"][1:] == [small] * 9


def test_many_articles_with_long_urls_still_fit():
    # Stored before the tool capped `limit`.
    trimmed = trim_cofacts_result(SEARCH, search_result(count=60))
    assert size(trimmed) < 51_000
    edges = trimmed["data"]["edges"]
    assert [e["cursor"] for e in edges] == [f"c{i}" for i in range(len(edges))]
    assert f"The last {60 - len(edges)} matches were left out" in trimmed["trimmed"]


def test_much_reported_article_keeps_its_message_and_replies():
    """Hundreds of short reply requests are what makes these articles large."""
    popular = article(page_chars=100)
    popular["stats"] = [{"date": f"day{i}"} for i in range(90)]
    popular["additionalContext"] = [{"reason": "請問" * 60}] * 900
    trimmed = trim_cofacts_result(ARTICLE, {"article": popular})
    shown = trimmed["article"]
    assert 50_000 < size(trimmed) < 101_000
    assert shown["text"] == popular["text"]
    assert shown["factCheckResponses"] == popular["factCheckResponses"]
    assert shown["stats"] == popular["stats"]
    assert shown["additionalContext"][-1] == "[cut: 300 of 900 items shown]"


def test_the_newest_stats_are_kept():
    huge = {"stats": [{"date": f"day{i}"} for i in range(90)], "x": LONG_URL * 50}
    stats = trim_cofacts_result(ARTICLE, {"article": huge})["article"]["stats"]
    assert stats[-2] == {"date": "day89"}


@pytest.mark.parametrize("padding", range(980, 1_001, 5))
def test_a_url_inside_a_text_is_shown_whole_or_not_at_all(padding):
    url = "https://example.com/some/page"
    response = search_result(count=2)
    node = response["data"]["edges"][0]["node"]
    node["text"] = "文" * padding + url + "後面還有中文" * 500
    text = trim_cofacts_result(SEARCH, response)["data"]["edges"][0]["node"]["text"]
    assert url in text or "http" not in text


def test_urls_are_never_cut():
    trimmed = trim_cofacts_result(SEARCH, search_result(count=3))
    link = trimmed["data"]["edges"][0]["node"]["hyperlinks"][0]
    assert link["url"] == LONG_URL
    assert len(link["summary"]) < 1_100


def test_small_results_are_unchanged():
    small = {"data": {"edges": [{"node": {"id": "a", "text": "短" * 5_000}}]}}
    assert trim_cofacts_result(SEARCH, small) == small
    one = {"article": article()}
    assert trim_cofacts_result(ARTICLE, one) == one


def test_very_large_article_fits():
    response = {"article_id": "a", "article": article(page_chars=200_000, replies=300)}
    trimmed = trim_cofacts_result(ARTICLE, response)
    assert size(trimmed) < 101_000
    assert trimmed["article"]["id"] == "article-0"
    assert trimmed["trimmed"]


@pytest.mark.parametrize(
    "response",
    [{}, {"error": "x"}, {"data": None}, {"data": {"edges": None}}, {"result": "x"}],
)
def test_other_shapes_pass_through(response):
    assert trim_cofacts_result(SEARCH, response) == response
    assert trim_cofacts_result(ARTICLE, response) == response


def test_other_tools_are_left_alone():
    response = {"content": "字" * 200_000}
    assert trim_cofacts_result("verifier", response) is response


def test_session_that_already_holds_oversized_results_is_sendable():
    """The session in #212: two 20-article searches in one turn."""
    parts = [
        genai_types.Part(
            function_response=genai_types.FunctionResponse(
                id=f"call{i}", name=SEARCH, response=search_result()
            )
        )
        for i in range(2)
    ]
    request = LlmRequest(contents=[genai_types.Content(role="user", parts=parts)])
    prepare_writer_request(cast(CallbackContext, None), request)
    sent = request.contents[0].parts
    assert sent is not None
    for part in sent:
        assert part.function_response and part.function_response.response
        assert len(part.function_response.response["content"]) < 81_000


def test_search_caps_limit_and_skips_related_articles(monkeypatch):
    sent = []

    async def fake_execute(query, variables, **kwargs):
        sent.append((query, variables))
        return {"data": {"ListArticles": {"edges": []}, "GetArticle": {"id": "a"}}}

    monkeypatch.setattr(tools, "_execute_cofacts_graphql", fake_execute)
    asyncio.run(tools.search_cofacts_database(query="x", limit=500))
    asyncio.run(tools.get_single_cofacts_article("a"))

    (search_query, search_variables), (article_query, _) = sent
    assert search_variables["first"] == 20
    assert "relatedArticles" not in search_query
    assert "relatedArticles(first: 10)" in article_query
