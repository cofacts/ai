"""Cofacts retrieval preserves leads even when the original needs verification (#146)."""

from copy import deepcopy
from unittest.mock import AsyncMock

import pytest

from cofacts_ai import tools

SHORTS = "https://www.youtube.com/shorts/example?si=abc"
REEL = "https://www.facebook.com/share/r/example/"
TIKTOK = "https://www.tiktok.com/@example/video/123"
RELATED = {
    "totalCount": 25,
    "edges": [
        {
            "score": 647,
            "node": {"id": "other", "text": "投資詐騙", "factCheckCount": 1},
        },
        {"score": 237.6, "node": {"id": "second", "text": SHORTS, "factCheckCount": 2}},
    ],
}


@pytest.mark.parametrize("entry", ["single", "search"])
@pytest.mark.parametrize(
    "text, title, summary",
    [
        pytest.param(
            REEL,
            "Jonny on Reels",
            "Jonny sent you a reelLog in to join them on Facebook.",
            id="reel-login",
        ),
        (
            REEL,
            "陳小明 on Reels",
            "陳小明 sent you a reel Log in to join them on Facebook.",
        ),
        (SHORTS, "How to create accessible videos on Reels", ""),
        (SHORTS, None, None),
        (TIKTOK, "TikTok - Make Your Day", ""),
        ("這是台灣發生的事件", None, None),
        (SHORTS, None, "高雄港的煙火表演"),
        (None, None, None),
    ],
)
async def test_retrieval_preserves_related_articles(
    monkeypatch, entry, text, title, summary
):
    article = {
        "id": "original",
        "text": text,
        "hyperlinks": [{"url": text, "title": title, "summary": summary}]
        if text and text.startswith("https://")
        else [],
        "factCheckResponses": [
            {"reply": {"text": "直接回覆", "reference": "https://example.org/"}}
        ],
        "relatedArticles": RELATED,
        "attachmentUrl": None,
    }
    if text is None:
        article.update(articleType="VIDEO", attachmentUrl="gs://bucket/video/original")
    raw = deepcopy(article)
    if text is None:
        raw["originalAttachmentUrl"] = raw.pop("attachmentUrl")
    execute = AsyncMock()
    monkeypatch.setattr(tools, "_execute_cofacts_graphql", execute)

    if entry == "single":
        execute.return_value = {"data": {"GetArticle": raw}}
        result = await tools.get_single_cofacts_article("original")
        assert result == {"article_id": "original", "article": article}
    else:

        def page(node):
            # A search result can also omit the connection entirely.
            other = {"id": "no-related", "text": REEL, "attachmentUrl": None}
            return {"edges": [{"node": node, "score": 7}, {"node": other, "score": 3}]}

        execute.return_value = {"data": {"ListArticles": page(raw)}}
        result = await tools.search_cofacts_database(query="訊息")
        assert result == {"data": page(article)}
    execute.assert_awaited_once()
