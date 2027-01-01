"""Unit tests for the `attachmentUrl` of the articles the Cofacts tools return.

The API answers here are what rumors-api returns once a video's PREVIEW is a JPEG
of its frames and audio has no PREVIEW. The verifier needs the file itself, so
VIDEO and AUDIO must come from ORIGINAL, and IMAGE stays on the smaller PREVIEW.
"""

from typing import Any, Optional

import pytest

from cofacts_ai import tools

BUCKET = "cofacts-media-collection/production"
SPRITE = "sprite0000000000.jpeg"


def signed(path: str) -> str:
    return f"https://storage.googleapis.com/{BUCKET}/{path}?X-Goog-Signature=abc"


def article(
    article_type: str, preview: Optional[str], original: Optional[str]
) -> dict[str, Any]:
    return {
        "id": article_type.lower(),
        "articleType": article_type,
        "attachmentUrl": preview,
        "originalAttachmentUrl": original,
    }


def image() -> dict[str, Any]:
    return article("IMAGE", signed("image/i/webp600w"), signed("image/i/original"))


def video() -> dict[str, Any]:
    return article("VIDEO", signed(f"video/v/{SPRITE}"), signed("video/v/original"))


def audio() -> dict[str, Any]:
    return article("AUDIO", None, signed("audio/a/original"))


CASES = [
    pytest.param(image, f"gs://{BUCKET}/image/i/webp600w", id="image"),
    pytest.param(video, f"gs://{BUCKET}/video/v/original", id="video"),
    pytest.param(audio, f"gs://{BUCKET}/audio/a/original", id="audio"),
    # Logged out, rumors-api gives no original: no media, rather than the frames.
    pytest.param(
        lambda: article("VIDEO", signed(f"video/v/{SPRITE}"), None),
        None,
        id="video-logged-out",
    ),
    pytest.param(lambda: article("TEXT", None, None), None, id="text"),
]


@pytest.fixture
def answer(monkeypatch: pytest.MonkeyPatch):
    """Make rumors-api answer with the given data; returns the queries it was sent."""

    def set_answer(data: dict[str, Any]) -> list[str]:
        queries: list[str] = []

        async def execute(query: str, **_: Any) -> dict[str, Any]:
            queries.append(query)
            return {"success": True, "data": data}

        monkeypatch.setattr(tools, "_execute_cofacts_graphql", execute)
        return queries

    return set_answer


@pytest.mark.parametrize("make, expected", CASES)
async def test_single_article(answer, make, expected) -> None:
    queries = answer({"GetArticle": make()})
    result = (await tools.get_single_cofacts_article("x"))["article"]
    assert result["attachmentUrl"] == expected
    assert "originalAttachmentUrl" not in result
    # The article and its bundled messages each ask for the original.
    assert (
        queries[0].count("originalAttachmentUrl: attachmentUrl(variant: ORIGINAL)") == 2
    )


@pytest.mark.parametrize("make, expected", CASES)
async def test_search(answer, make, expected) -> None:
    answer({"ListArticles": {"edges": [{"node": make()}]}})
    result = await tools.search_cofacts_database(query="x")
    node = result["data"]["edges"][0]["node"]
    assert node["attachmentUrl"] == expected
    assert "originalAttachmentUrl" not in node


@pytest.mark.parametrize("make, expected", CASES)
async def test_bundled_messages(answer, make, expected) -> None:
    text = article("TEXT", None, None)
    answer({"GetArticle": {**text, "bundledMessages": [{"articles": [make()]}]}})
    result = (await tools.get_single_cofacts_article("x"))["article"]
    message = result["bundledMessages"][0]["articles"][0]
    assert message["attachmentUrl"] == expected
    assert "originalAttachmentUrl" not in message
