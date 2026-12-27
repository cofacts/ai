"""Tests for the filters `search_cofacts_database` sends to rumors-api."""

import pytest

from cofacts_ai import tools


@pytest.mark.parametrize("count", [0, 1])
async def test_reply_count_max_is_inclusive(monkeypatch, count):
    sent = []

    async def fake_execute(query, variables, **kwargs):
        sent.append(variables)
        return {"data": {"ListArticles": {"edges": []}}}

    monkeypatch.setattr(tools, "_execute_cofacts_graphql", fake_execute)
    await tools.search_cofacts_database(reply_count_max=count)
    assert sent[0]["filter"]["replyCount"] == {"LTE": count}
