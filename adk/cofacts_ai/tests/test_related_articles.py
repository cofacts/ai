"""A shared URL pattern can score higher than an actual duplicate (#146)."""

from unittest.mock import AsyncMock

import pytest

from cofacts_ai import tools

URL = "https://www.facebook.com/share/r/example/"
SHORTS = "https://www.youtube.com/shorts/example?si=abc"
INSTAGRAM = "https://instagram.com/reel/1"
TIKTOK = "https://www.tiktok.com/@example/video/123"
FB_REELS = {"url": URL, "title": "Jonny on Reels"}
REELS_TITLE = "How to create accessible videos on Reels"
REEL_LOGIN = "Jonny sent you a reelLog in to join them on Facebook."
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
        pytest.param(
            SHORTS,
            [{"url": SHORTS, "title": REELS_TITLE, "summary": ""}],
            RELATED,
            id="shorts-title-ending-in-on-reels",
        ),
        (SHORTS, [{"title": "高雄港的煙火表演", "summary": ""}], RELATED),
        (SHORTS, [{"title": SHORTS, "summary": None}], EMPTY),
        (SHORTS, [{"title": "影片標題", "error": "timeout"}], EMPTY),
        (TIKTOK, [{"url": TIKTOK, "title": "  TikTok - Make Your Day  "}], EMPTY),
        (SHORTS, [{"url": SHORTS, "title": "TikTok - Make Your Day"}], RELATED),
        (SHORTS, [{"url": SHORTS, "title": "Facebook"}], RELATED),
        # The same descriptive suffix is ambiguous on the Reels platforms.
        (URL, [{"url": URL, "title": REELS_TITLE}], EMPTY),
        (INSTAGRAM, [{"url": INSTAGRAM, "title": REELS_TITLE}], EMPTY),
        (URL, [{"url": "https://notfacebook.com/", "title": REELS_TITLE}], RELATED),
        (
            URL,
            [{"url": "https://instagram.com.example.org/", "title": REELS_TITLE}],
            RELATED,
        ),
        (URL, [{"title": "Jonny on Reels"}], EMPTY),
        (
            URL,
            [{**FB_REELS, "url": "https://[bad", "summary": "高雄港的煙火表演"}],
            RELATED,
        ),
        (URL, [{"url": URL, "title": "Facebook", "summary": REEL_LOGIN}], EMPTY),
        (URL, [{**FB_REELS, "summary": "Log in to Facebook"}], EMPTY),
        (
            URL,
            [{**FB_REELS, "summary": "How to post on Reels"}],
            RELATED,
        ),
        (URL, [{**FB_REELS, "summary": REEL_LOGIN}], EMPTY),
        (
            URL,
            [{"summary": "陳 小明 sent you a reel  Log in to join them on Facebook."}],
            EMPTY,
        ),
        (URL, [{**FB_REELS, "summary": "高雄港的煙火表演"}], RELATED),
        (URL, [{"title": "高雄港的煙火表演", "summary": REEL_LOGIN}], RELATED),
        (
            URL,
            [
                {**FB_REELS, "summary": REEL_LOGIN},
                {"url": SHORTS, "title": REELS_TITLE},
            ],
            RELATED,
        ),
        (URL, [{"url": URL, "title": "Tips on Reels for beginners"}], RELATED),
        (URL, [{"summary": "Jonny sent you a reel about the election."}], RELATED),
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
        {
            "node": {
                "text": SHORTS,
                "hyperlinks": [{"url": SHORTS, "title": REELS_TITLE, "summary": ""}],
                "relatedArticles": RELATED,
            }
        },
        {
            "node": {
                "text": URL,
                "hyperlinks": [{**FB_REELS, "summary": REEL_LOGIN}],
                "relatedArticles": RELATED,
            }
        },
        {"node": {"text": URL, "relatedArticles": RELATED}},
        {"node": {"text": "查核這則訊息", "relatedArticles": RELATED}},
        {"node": {"text": f"{URL}「台灣發生的事件」", "relatedArticles": RELATED}},
    ]
    execute = AsyncMock(return_value={"data": {"ListArticles": {"edges": edges}}})
    monkeypatch.setattr(tools, "_execute_cofacts_graphql", execute)

    result = await tools.search_cofacts_database(query="訊息")

    assert [edge["node"]["relatedArticles"] for edge in result["data"]["edges"]] == [
        RELATED,
        EMPTY,
        EMPTY,
        RELATED,
        RELATED,
    ]
