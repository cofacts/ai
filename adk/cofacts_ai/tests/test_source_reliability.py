"""Source-list lookup and both real ADK callbacks without model or network calls."""

import json
from pathlib import Path
from types import SimpleNamespace
from typing import cast

from google.adk.agents.callback_context import CallbackContext
from google.adk.models.llm_response import LlmResponse
from google.genai import types as genai_types

from cofacts_ai import source_reliability as ratings
from cofacts_ai.agent import append_grounding_sources, append_verifier_sources
from cofacts_ai.resolved_pages import RESOLVED_META_STATE_KEY
from cofacts_ai.tools import draft_factcheck_response


def test_pinned_snapshot_contains_revision_metadata_and_real_rules():
    data = json.loads(ratings._SNAPSHOT.read_text(encoding="utf-8"))
    assert data["source_index_revision"] > 0
    assert data["license"] == "CC-BY-SA-4.0"
    assert len({domain for e in data["entries"] for domain in e["domains"]}) >= 500
    assert all(e["revision"] > 0 and e["domains"] for e in data["entries"])


def test_known_sources_and_topic_specific_advice():
    central = ratings.source_reliability_hint("https://www.cna.com.tw/news/a")
    politics = ratings.source_reliability_hint(
        "https://www.chinatimes.com/realtimenews/1"
    )
    assert (
        central
        and "generally reliable" in central
        and "political perspective" in central
    )
    assert politics and "Political reporting: generally unreliable" in politics
    assert "non-political reporting: semi-reliable" in politics
    assert "Not a claim verdict" in politics


def test_unknown_not_downgraded_and_exact_domain_boundary():
    for url in (
        "https://government.example/report",
        "https://university.example/paper",
        "https://chinatimes.com.evil.example/a",
        "https://cna.com.tw@official.example/a",
        "https://unknown.example/?source=www.cna.com.tw",
        "not a URL",
    ):
        assert ratings.source_reliability_hint(url) is None


def test_path_scope_and_conflicting_entries_are_advisory():
    news = ratings.source_reliability_hint("https://udn.com/news/story/1")
    blog = ratings.source_reliability_hint("https://blog.udn.com/a")
    other = ratings.source_reliability_hint("https://udn.com/newsroom/a")
    conflict = ratings.source_reliability_hint("https://moguravr.com/a")
    assert news and "Political reporting: semi-reliable" in news
    assert blog and "blogs: generally unreliable" in blog
    assert other is None
    assert conflict and "multiple ratings" in conflict


def test_snapshot_unavailable_keeps_gate_and_unknown_unchanged(
    monkeypatch, tmp_path: Path
):
    monkeypatch.setattr(ratings, "_SNAPSHOT", tmp_path / "missing.json")
    ratings._index.cache_clear()
    try:
        assert ratings.source_reliability_hint("https://www.cna.com.tw/news/a") is None
        assert ratings.source_reliability_hint("https://en.wikipedia.org/wiki/A")
        assert (
            draft_factcheck_response(
                "RUMOR",
                "Synthetic claim",
                "https://en.wikipedia.org/wiki/A lead",
                [
                    {
                        "claim": "Synthetic claim",
                        "source_url": "https://en.wikipedia.org/wiki/A",
                        "verifier_confirmed": True,
                    }
                ],
            )["success"]
            is False
        )
    finally:
        ratings._index.cache_clear()


def grounding_response():
    urls = [
        ("https://www.cna.com.tw/news/a", "CNA"),
        ("https://unknown.example/a", "Unknown"),
        ("https://en.wikipedia.org/wiki/A", "Wiki lead"),
    ]
    return LlmResponse(
        content=genai_types.Content(
            role="model", parts=[genai_types.Part(text="synthetic report")]
        ),
        grounding_metadata=genai_types.GroundingMetadata(
            grounding_chunks=[
                genai_types.GroundingChunk(
                    web=genai_types.GroundingChunkWeb(uri=url, title=title)
                )
                for url, title in urls
            ]
        ),
    ), urls


def assert_annotated(response: LlmResponse | None, urls):
    assert response and response.content and response.content.parts
    text = response.content.parts[0].text
    assert text
    payload = json.loads(text)
    assert payload["content"] == "synthetic report"
    sources = payload["sources"]
    assert [(s["url"], s["title"]) for s in sources] == urls
    assert "generally reliable" in sources[0]["reliability_hint"]
    assert "reliability_hint" not in sources[1]
    assert "not factual support" in sources[2]["reliability_hint"]


async def test_investigator_callback_keeps_grounded_source_list():
    response, urls = grounding_response()
    result = await append_grounding_sources(
        cast(CallbackContext, SimpleNamespace()), response
    )
    assert_annotated(result, urls)


async def test_verifier_callback_keeps_requested_and_grounded_sources():
    response, urls = grounding_response()
    context = cast(
        CallbackContext,
        SimpleNamespace(
            state={
                RESOLVED_META_STATE_KEY: {
                    urls[0][0]: {
                        "status": "resolved",
                        "title": urls[0][1],
                        "canonical": "https://www.cna.com.tw/",
                    }
                }
            }
        ),
    )
    result = await append_verifier_sources(context, response)
    assert_annotated(result, urls)
