"""A shared URL pattern can score higher than an actual duplicate (#146)."""

from unittest.mock import AsyncMock

import pytest

from cofacts_ai import tools

URL = "https://www.facebook.com/share/r/example/"
LOGIN = "Log into Facebook to start sharing and connecting with your friends, family, and people you know."
RELATED = {
    "totalCount": 25,
    "edges": [
        {"score": 647, "node": {"id": "other", "text": "投資詐騙", "factCheckCount": 1}}
    ],
}
EMPTY = {"totalCount": 0, "edges": []}


@pytest.mark.parametrize(
    "text, hyperlinks, expected",
    [
        (None, None, EMPTY),
        ("  ", [], EMPTY),
        (f" {URL}\n", [{"summary": "  "}], EMPTY),
        (URL, [{"summary": URL}], EMPTY),
        (f"{URL}，這是今天的影片嗎？", [], RELATED),
        ("https://example.com/a、這是台灣發生的事件", [], RELATED),
        (f"{URL}「這是今天的影片」", [], RELATED),
        (URL, [{"summary": "www.example.com/a『台灣新聞』"}], RELATED),
        (URL, [None, {"summary": None}, {"summary": LOGIN}], EMPTY),
        (
            URL,
            [{"summary": "登入 Facebook 即可開始和親朋好友及認識的人分享聯繫。"}],
            EMPTY,
        ),
        (URL, [{"summary": "See posts, photos and more on Facebook."}], EMPTY),
        (URL, [{"summary": "Page unavailable", "error": "timeout"}], EMPTY),
        (f"這是今天的影片嗎？ {URL}", [{"summary": LOGIN}], RELATED),
        (URL, [{"summary": LOGIN}, {"summary": "高雄港的煙火表演"}], RELATED),
        (None, [{"summary": "How to log in to Facebook on a new device"}], RELATED),
    ],
)
async def test_related_articles_need_context(monkeypatch, text, hyperlinks, expected):
    article = {
        "id": "original",
        "text": text,
        "hyperlinks": hyperlinks,
        "factCheckResponses": [{"reply": {"reference": "https://example.org/"}}],
        "relatedArticles": RELATED,
    }
    execute = AsyncMock(return_value={"data": {"GetArticle": article}})
    monkeypatch.setattr(tools, "_execute_cofacts_graphql", execute)

    result = await tools.get_single_cofacts_article("original")

    assert result["article"]["relatedArticles"] == expected
    assert result["article"]["text"] == text
    assert result["article"]["hyperlinks"] == hyperlinks
    assert (
        result["article"]["factCheckResponses"][0]["reply"]["reference"]
        == "https://example.org/"
    )
    execute.assert_awaited_once()


async def test_search_checks_each_article_independently(monkeypatch):
    edges = [
        {"node": {"text": URL, "relatedArticles": RELATED}},
        {"node": {"text": "查核這則訊息", "relatedArticles": RELATED}},
        {"node": {"text": f"{URL}「台灣發生的事件」", "relatedArticles": RELATED}},
    ]
    execute = AsyncMock(return_value={"data": {"ListArticles": {"edges": edges}}})
    monkeypatch.setattr(tools, "_execute_cofacts_graphql", execute)

    result = await tools.search_cofacts_database(query="訊息")

    assert [edge["node"]["relatedArticles"] for edge in result["data"]["edges"]] == [
        EMPTY,
        RELATED,
        RELATED,
    ]
