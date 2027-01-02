"""F in #170: Wikipedia is not the factual evidence for a claim."""

import pytest

from cofacts_ai.tools import draft_factcheck_response


def draft(source: str, extra: str = "", classification: str = "RUMOR"):
    return draft_factcheck_response(
        classification,
        "A synthetic fact.",
        f"{source} Primary evidence" + (f"\n{extra} Subject or lead" if extra else ""),
        [
            {
                "claim": "A synthetic fact.",
                "source_url": source,
                "verifier_confirmed": True,
            }
        ],
    )


@pytest.mark.parametrize(
    "source",
    [
        "https://zh.wikipedia.org/wiki/Test",
        "https://en.m.wikipedia.org/wiki/Test",
        "https://wikipedia.org/wiki/Test",
        "https://ZH.WIKIPEDIA.ORG./wiki/Test",
        "https://user@ja.wikipedia.org/wiki/Test",
        "https://%77ikipedia.org/wiki/Test",
        "https://en.wikipedia.org\\\\@official.example/wiki/Test",
    ],
)
def test_wikipedia_support_requires_verified_primary_evidence(source):
    result = draft(source)
    assert result["success"] is False
    assert "Wikipedia" in result["text"]
    assert "verifier" in result["text"]


@pytest.mark.parametrize(
    "source",
    [
        "https://official.example/a",
        "https://notwikipedia.org/a",
        "https://en.wikipedia.org.evil.example/a",
        "https://en.wikipedia.org@official.example/a",
        "https://official.example/a?ref=zh.wikipedia.org",
    ],
)
def test_wikipedia_as_subject_or_research_lead_is_not_a_blanket_block(source):
    assert (
        draft(source, extra="https://zh.wikipedia.org/wiki/Subject")["success"] is True
    )


def test_not_article_remains_exempt():
    assert (
        draft("https://zh.wikipedia.org/wiki/Subject", classification="NOT_ARTICLE")[
            "success"
        ]
        is True
    )
