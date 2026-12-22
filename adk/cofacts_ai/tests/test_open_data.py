"""ai_open_data's tools: a query OpenFun would answer wrongly must fail, and what
comes back must fit and carry pages a reader can open.

The answers here are OpenFun's own, recorded on 2026-12-23 and shortened. The
last test runs the real MCP client against a local server.
"""

import asyncio
import json
import socket
import threading

import pytest
import uvicorn
from mcp.server.mcpserver import MCPServer

from cofacts_ai import open_data

CANDIDATES = "tw.gov.cec~ref~candidates"
COMPANIES = "tw.gov.fia.eip~ref~business-tax"
LEGISLATION = "tw.openfun~api~legislation"
PROCUREMENT = "tw.openfun~api~procurement"
JUDGMENTS = "tw.openfun~api~elastic-jud-data"

COMPANY = {
    "統一編號": "90124122",
    "營業人名稱": "宏發國際有限公司",
    "資本額": 10000000,
    "營業地址.縣市": "65000",
}
SCHEMAS = {
    COMPANIES: [
        {"name": "統一編號", "type": "keyword"},
        {"name": "營業人名稱", "type": "text"},
        {"name": "資本額", "type": "number"},
        {"name": "營業地址.縣市", "type": "keyword"},
        {
            "name": "營業地址.geo",
            "type": "point",
            "children": [{"name": "level", "type": "keyword"}],
        },
    ],
    "housing": [
        {"name": "ID", "type": "keyword", "description": "複合識別碼"},
        {
            "name": "FLD02",
            "type": "number",
            "label": "住宅平均屋齡",
            "description": "單位：年",
        },
    ],
}


@pytest.fixture
def openfun(monkeypatch):
    """Stands in for OpenFun's MCP server. Returns the calls it got, schema
    lookups aside; set `.answer` to what it says."""

    class Fake:
        answer: object = None

        def __init__(self):
            self.calls = []

        async def __call__(self, tool_name, arguments):
            if arguments.get("params") == {"per_page": 1}:
                return json.dumps({"schema": SCHEMAS[arguments["slug"]]})
            self.calls.append((tool_name, arguments))
            answer = self.answer
            return answer if isinstance(answer, str) else json.dumps(answer)

    fake = Fake()
    monkeypatch.setattr(open_data, "_call_openfun", fake)
    monkeypatch.setattr(open_data, "_schema_cache", {})
    return fake


def api_answer(body: object) -> str:
    text = body if isinstance(body, str) else json.dumps(body, ensure_ascii=False)
    return f"HTTP 200（GET https://api.example/x）\n\n{text}"


class TestQueryRecords:
    async def test_sends_every_kind_of_condition(self, openfun):
        openfun.answer = {"total": 1, "records": [COMPANY]}

        result = await open_data.query_records(
            COMPANIES,
            "營業地址.縣市=65000&q[營業人名稱]=宏發&資本額>=100"
            "&營業地址.geo.level=exact&sort=資本額>&per_page=2",
        )

        assert openfun.calls == [
            (
                "openfun_query",
                {
                    "slug": COMPANIES,
                    "params": {
                        "營業地址.縣市": "65000",
                        "q[營業人名稱]": "宏發",
                        "資本額>=": "100",
                        "營業地址.geo.level": "exact",
                        "sort": "資本額>",
                        "per_page": "2",
                        "schema": 0,
                    },
                },
            )
        ]
        assert result["data"] == {"total": 1, "records": [COMPANY]}
        assert result["sources"] == [
            {
                "title": f"歐噴資料庫 {COMPANIES}",
                "url": f"https://data.openfun.tw/datasets/{COMPANIES}",
            }
        ]

    # Each of these made OpenFun answer with the whole table, and only a
    # misspelt exact condition came with a warning.
    @pytest.mark.parametrize(
        "params, hint",
        [
            ("營業人名稱=宏發國際有限公司", "q[營業人名稱]="),
            ("負責人=王小明", "has no field `負責人`"),
            ("實收資本>=100", "has no field `實收資本`"),
            ("q[負責人]=王小明", "has no field `負責人`"),
            ("統一編號>=1", "takes no range"),
        ],
    )
    async def test_condition_openfun_would_ignore_is_not_sent(
        self, openfun, params, hint
    ):
        result = await open_data.query_records(COMPANIES, params)

        assert hint in result["error"]
        assert openfun.calls == []

    async def test_ignored_condition_reported_by_openfun_is_an_error(self, openfun):
        openfun.answer = {
            "total": 1732208,
            "records": [COMPANY],
            "warnings": ["未知查詢參數：x（已忽略，請確認欄位名稱）"],
        }
        result = await open_data.query_records(COMPANIES, "統一編號=90124122")
        assert "ignored a condition" in result["error"]

    async def test_explains_coded_field_names(self, openfun):
        openfun.answer = {"total": 1, "records": [{"ID": "65000-102Y1S", "FLD02": 23}]}
        result = await open_data.query_records("housing", "")
        assert result["data"]["fields"] == {"FLD02": "住宅平均屋齡，單位：年"}

    async def test_long_answer_loses_whole_rows_and_says_so(self, openfun):
        openfun.answer = {
            "total": 500,
            "records": [{"統一編號": str(i), "x": "字" * 1000} for i in range(100)],
        }
        result = await open_data.query_records(COMPANIES, "per_page=100")

        rows = result["data"]["records"]
        assert 1 < len(rows) < 20
        assert rows[0]["x"] == "字" * 1000
        assert result["data"]["total"] == 500
        assert f"first {len(rows)} of the 100 rows" in result["notes"][0]


class TestAggregateRecords:
    async def test_sends_exact_conditions(self, openfun):
        openfun.answer = {"total_records": 258111, "groups": []}
        await open_data.aggregate_records(
            COMPANIES, "營業地址.縣市", "統一編號=1", "資本額"
        )
        assert openfun.calls == [
            (
                "openfun_agg",
                {
                    "slug": COMPANIES,
                    "group_by": "營業地址.縣市",
                    "field": "資本額",
                    "params": {"統一編號": "1"},
                },
            )
        ]

    # openfun_agg counts the whole table for all of these, without a warning.
    @pytest.mark.parametrize(
        "params", ["不存在=x", "營業人名稱=宏發", "資本額>=100", "q=宏發"]
    )
    async def test_condition_openfun_would_ignore_is_not_sent(self, openfun, params):
        result = await open_data.aggregate_records(COMPANIES, "營業地址.縣市", params)
        assert "error" in result
        assert openfun.calls == []


class TestCallDatasetApi:
    async def test_bills_link_to_their_official_pages(self, openfun):
        url = "https://ppg.ly.gov.tw/ppg/bills/1110519070200600/details"
        openfun.answer = api_answer(
            {
                "total": 19,
                "filter": {"法律編號": ["05150"]},
                "output_fields": ["議案編號", "議案名稱", "url", "法律編號"],
                "bills": [{"議案名稱": "「難民法草案」，請審議案。", "url": url}],
                "supported_filter_fields": ["屆", "法律編號"],
            }
        )
        result = await open_data.call_dataset_api(
            LEGISLATION, "/bills?法律編號=05150&limit=1&output_fields=議案名稱"
        )
        assert result["data"]["total"] == 19
        assert result["notes"] == []
        assert result["sources"][0] == {
            "title": "「難民法草案」，請審議案。",
            "url": url,
        }

    async def test_ignored_condition_is_an_error(self, openfun):
        openfun.answer = api_answer(
            {
                "total": 150370,
                "filter": {},
                "bills": [{"議案編號": "203110259260000"}],
                "supported_filter_fields": ["屆", "法律編號"],
            }
        )
        result = await open_data.call_dataset_api(
            LEGISLATION, "/bills?法律名稱=難民法&limit=1"
        )
        assert "ignored the condition `法律名稱`" in result["error"]

    async def test_range_and_options_are_not_mistaken_for_ignored(self, openfun):
        openfun.answer = api_answer(
            {
                "total": 484,
                "filter": {"屆": ["11"]},
                "range": {"日期": ["2026-11-01", "2026-11-30"]},
                "speeches": [],
                "supported_filter_fields": ["屆", "日期"],
            }
        )
        result = await open_data.call_dataset_api(
            LEGISLATION,
            '/speeches?q="災害防救"&屆=11&包含AI=1&日期:2026-11-01,2026-11-30&limit=1',
        )
        assert result["data"]["total"] == 484
        assert result["notes"] == []

    async def test_unquoted_search_is_flagged(self, openfun):
        openfun.answer = api_answer(
            {"total": 9755, "bills": [], "supported_filter_fields": []}
        )
        result = await open_data.call_dataset_api(LEGISLATION, "/bills?q=難民")
        assert "matched single characters" in result["notes"][0]

    async def test_error_page_with_status_200_is_an_error(self, openfun):
        openfun.answer = api_answer("<!DOCTYPE html>\n<html>404 Method not found")
        result = await open_data.call_dataset_api(PROCUREMENT, "/api/nosuchendpoint")
        assert "not JSON" in result["error"]

    async def test_error_body_with_status_200_is_an_error(self, openfun):
        openfun.answer = api_answer({"error": True, "message": "找不到資料"})
        result = await open_data.call_dataset_api(LEGISLATION, "/bill/000")
        assert "找不到資料" in result["error"]

    async def test_judgment_links_to_the_judicial_yuan(self, openfun):
        openfun.answer = api_answer(
            {
                "hits": {
                    "total": {"value": 2687},
                    "hits": [{"_id": "TPDM,105,簡,1581,20160629,1", "_source": {}}],
                }
            }
        )
        result = await open_data.call_dataset_api(
            JUDGMENTS, "/jud-data_decisions/_search", '{"size": 1}'
        )
        assert openfun.calls[0][1]["method"] == "POST"
        assert openfun.calls[0][1]["body"] == {"size": 1}
        assert result["sources"][0]["url"] == (
            "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id="
            "TPDM%2C105%2C%E7%B0%A1%2C1581%2C20160629%2C1"
        )


async def test_search_leaves_out_datasets_openfun_cannot_query(openfun):
    openfun.answer = {
        "datasets": {
            "results": [
                {"slug": "a", "title": "A", "description": "x" * 300, "mcp": "direct"},
                {"slug": "b", "title": "B", "mcp": "agent"},
            ]
        },
        "entities": {"groups": []},
    }
    result = await open_data.search_datasets("判決書")
    assert result["datasets"] == [{"slug": "a", "title": "A", "description": "x" * 200}]


@pytest.fixture
def mcp_server(monkeypatch):
    """A local MCP server speaking Streamable HTTP. Yields the Authorization
    headers it got."""
    server = MCPServer("openfun")

    @server.tool()
    async def openfun_search(q: str, per_dataset: int) -> str:
        await asyncio.sleep(0.2 if q == "slow" else 0)
        if q == "bad":
            raise ValueError("Dataset not found")
        return json.dumps({"datasets": {"results": [{"slug": q}]}})

    app = server.streamable_http_app()
    headers = []

    async def recording_app(scope, receive, send):
        if scope["type"] == "http":
            headers.append(dict(scope["headers"]).get(b"authorization"))
        await app(scope, receive, send)

    sock = socket.create_server(("127.0.0.1", 0))
    runner = uvicorn.Server(uvicorn.Config(recording_app, log_level="error"))
    thread = threading.Thread(target=runner.run, kwargs={"sockets": [sock]})
    thread.start()
    port = sock.getsockname()[1]
    monkeypatch.setattr(open_data, "OPENFUN_MCP_URL", f"http://127.0.0.1:{port}/mcp")
    monkeypatch.setenv("OPENFUN_TOKEN", "ofk_test")
    monkeypatch.setenv("NO_PROXY", "127.0.0.1")
    yield headers
    runner.should_exit = True
    thread.join()
    sock.close()


async def test_calls_over_http(mcp_server):
    # Two chats looking something up at once: the fast one finishing must not
    # end the slow one's connection.
    slow, fast, bad = await asyncio.gather(
        *(open_data.search_datasets(q) for q in ("slow", "fast", "bad"))
    )
    assert slow["datasets"][0]["slug"] == "slow"
    assert fast["datasets"][0]["slug"] == "fast"
    assert "rejected the call" in bad["error"]
    assert set(mcp_server) == {b"Bearer ofk_test"}


async def test_unreachable_server_is_an_error(monkeypatch):
    monkeypatch.setenv("OPENFUN_TOKEN", "ofk_test")
    monkeypatch.setenv("NO_PROXY", "127.0.0.1")
    monkeypatch.setattr(open_data, "OPENFUN_MCP_URL", "http://127.0.0.1:9/mcp")
    result = await open_data.search_datasets("x")
    assert "Could not reach OpenFun" in result["error"]
