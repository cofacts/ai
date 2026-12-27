"""ai_open_data's tools: a query OpenFun would answer wrongly must fail, the token
must stay with OpenFun, and what comes back must fit and carry pages a reader can
open.

The answers here are OpenFun's own, recorded on 2026-12-23 and shortened.
"""

import functools
import json
from typing import Any
from urllib.parse import unquote

import httpx
import pytest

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
        {"name": "組織別名稱", "type": "keyword"},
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
    """Stands in for OpenFun's servers. Returns the requests it got, schema lookups
    aside; set `.answers` to the bodies it sends, the last one again and again, or
    to a function from the request's URL to the body."""

    class Fake:
        answers: Any = []
        status = 200
        headers: dict = {}

        def __init__(self):
            self.requests: list[httpx.Request] = []

        @property
        def urls(self):
            return [unquote(str(request.url)) for request in self.requests]

        def __call__(self, request: httpx.Request) -> httpx.Response:
            if request.url.query == b"per_page=1":
                slug = request.url.path.split("/")[-2]
                return httpx.Response(200, json={"schema": SCHEMAS[slug]})
            self.requests.append(request)
            if callable(self.answers):
                answer = self.answers(self.urls[-1])
            else:
                answer = self.answers[min(len(self.requests), len(self.answers)) - 1]
            if isinstance(answer, str):
                return httpx.Response(self.status, text=answer, headers=self.headers)
            return httpx.Response(self.status, json=answer)

    fake = Fake()
    client = functools.partial(httpx.AsyncClient, transport=httpx.MockTransport(fake))
    monkeypatch.setattr(httpx, "AsyncClient", client)
    monkeypatch.setattr(open_data, "_schema_cache", {})
    monkeypatch.setenv("OPENFUN_TOKEN", "ofk_test")
    return fake


class TestQueryRecords:
    async def test_sends_every_kind_of_condition(self, openfun):
        openfun.answers = [{"total": 1, "records": [COMPANY]}]

        result = await open_data.query_records(
            COMPANIES,
            "營業地址.縣市=65000&q[營業人名稱]=宏發&資本額>=100"
            "&營業地址.geo.level=exact&sort=資本額>&per_page=2",
        )

        assert openfun.urls == [
            f"https://data.openfun.tw/api/v1/datasets/{COMPANIES}/records"
            "?營業地址.縣市=65000&q[營業人名稱]=宏發&資本額>=100"
            "&營業地址.geo.level=exact&sort=資本額>&per_page=2&schema=0"
        ]
        assert openfun.requests[0].headers["Authorization"] == "Bearer ofk_test"
        # As OpenFun's guides write a range: the `=` stays bare.
        assert b"&%E8%B3%87%E6%9C%AC%E9%A1%8D%3E=100&" in openfun.requests[0].url.query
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
        assert openfun.requests == []

    async def test_ignored_condition_reported_by_openfun_is_an_error(self, openfun):
        openfun.answers = [
            {
                "total": 1732208,
                "records": [COMPANY],
                "warnings": ["未知查詢參數：x（已忽略，請確認欄位名稱）"],
            }
        ]
        result = await open_data.query_records(COMPANIES, "統一編號=90124122")
        assert "ignored a condition" in result["error"]

    async def test_explains_coded_field_names(self, openfun):
        openfun.answers = [
            {"total": 1, "records": [{"ID": "65000-102Y1S", "FLD02": 23}]}
        ]
        result = await open_data.query_records("housing", "")
        assert result["data"]["fields"] == {"FLD02": "住宅平均屋齡，單位：年"}

    async def test_long_answer_loses_whole_rows_and_says_so(self, openfun):
        openfun.answers = [
            {
                "total": 500,
                "records": [{"統一編號": str(i), "x": "字" * 1000} for i in range(100)],
            }
        ]
        result = await open_data.query_records(COMPANIES, "per_page=100")

        rows = result["data"]["records"]
        assert 1 < len(rows) < 20
        assert rows[0]["x"] == "字" * 1000
        assert result["data"]["total"] == 500
        assert f"first {len(rows)} of the 100 rows" in result["notes"][0]

    async def test_error_sent_as_an_answer_is_not_zero_records(self, openfun):
        openfun.answers = [{"error": True, "message": "internal"}]
        result = await open_data.query_records(COMPANIES, "統一編號=1")
        assert "no `total`" in result["error"]

    async def test_api_dataset_is_sent_to_its_own_tool(self, openfun):
        result = await open_data.query_records(LEGISLATION, "屆=11")
        assert "use call_dataset_api" in result["error"]
        assert openfun.requests == []


class TestFieldThatMatchesOnlyItsWholeValue:
    """`q[營業人名稱]=全聯` finds one company of the 1,801 that `q=全聯` finds."""

    @staticmethod
    def answer(url):
        if "&q=全聯&" in url or "?q=全聯&" in url:
            return {"total": 1801, "records": [COMPANY]}
        return {"total": 1, "records": [{"營業人名稱": "全聯"}]}

    async def test_larger_total_is_noted(self, openfun):
        openfun.answers = self.answer
        result = await open_data.query_records(
            COMPANIES, "營業地址.縣市=65000&q[營業人名稱]=全聯&sort=資本額>"
        )
        assert openfun.urls[1].endswith(
            "/records?營業地址.縣市=65000&q=全聯&per_page=1&schema=0"
        )
        assert result["data"]["total"] == 1
        assert "matches 1801" in result["notes"][0]

    async def test_zero_records_too(self, openfun):
        openfun.answers = [{"total": 0, "records": []}, {"total": 1, "records": []}]
        result = await open_data.query_records(COMPANIES, "q[營業人名稱]=台灣積體電路")
        assert "matched 0 records" in result["notes"][0]

    async def test_no_second_lookup_when_a_part_was_enough(self, openfun):
        """`q[姓名]=王育` finds 王育敏."""
        openfun.answers = [{"total": 15, "records": [COMPANY]}]
        result = await open_data.query_records(COMPANIES, "q[營業人名稱]=宏發")
        assert result["notes"] == []
        assert len(openfun.requests) == 1

    async def test_failed_second_lookup_does_not_lose_the_answer(self, openfun):
        openfun.answers = [{"total": 0, "records": []}, "<html>busy"]
        result = await open_data.query_records(COMPANIES, "q[營業人名稱]=宏發")
        assert result["data"]["total"] == 0
        assert "failed" in result["notes"][0]


class TestGroupedRecords:
    @pytest.mark.parametrize(
        "group_by, params",
        [
            ("縣市", ""),
            ("營業人名稱", "資本額>=100"),
            ("組織別名稱", "不存在=x"),
            ("組織別名稱", "營業人名稱=宏發"),
            # As a guide writes an aggregation's address.
            ("", "group_by=組織別名稱"),
            ("組織別名稱", "field=資本額"),
        ],
    )
    async def test_what_openfun_would_ignore_is_not_sent(
        self, openfun, group_by, params
    ):
        result = await open_data.query_records(COMPANIES, params, group_by)
        assert "error" in result
        assert openfun.requests == []

    async def test_exact_conditions_are_aggregated(self, openfun):
        openfun.answers = [{"total_records": 7, "groups": []}, {"total": 7}]
        result = await open_data.query_records(
            COMPANIES, "統一編號=1&per_page=5", "營業地址.縣市", "資本額"
        )
        dataset = f"https://data.openfun.tw/api/v1/datasets/{COMPANIES}"
        assert openfun.urls == [
            f"{dataset}/agg?group_by=營業地址.縣市&field=資本額&統一編號=1",
            f"{dataset}/records?統一編號=1&per_page=1&schema=0",
        ]
        assert result["data"]["total_records"] == 7

    async def test_condition_the_aggregation_ignored_is_an_error(self, openfun):
        openfun.answers = [{"total_records": 1732208, "groups": []}, {"total": 7}]
        result = await open_data.query_records(COMPANIES, "統一編號=1", "營業地址.縣市")
        assert "it ignored some" in result["error"]

    async def test_range_is_counted_group_by_group(self, openfun):
        """OpenFun's aggregation would have counted 258,222 companies, not 8,390."""

        def answer(url):
            if "/agg?" in url:
                groups = [{"key": key} for key in ("獨資", "有限公司", "股份有限公司")]
                return {
                    "total_records": 258222,
                    "total_groups": 3,
                    "groups": groups,
                }
            counts = {"=獨資": 0, "=有限公司": 252, "=股份有限公司": 8138}
            return {
                "total": next((n for k, n in counts.items() if k in url), 8390),
                "records": [],
            }

        openfun.answers = answer
        result = await open_data.query_records(
            COMPANIES, "營業地址.縣市=63000&資本額>=100000000", "組織別名稱"
        )

        assert "/agg?group_by=組織別名稱&營業地址.縣市=63000" in openfun.urls[1]
        assert "資本額" not in openfun.urls[1]
        assert all("資本額>=100000000" in url for url in openfun.urls[2:])
        assert result["data"] == {
            "total_records": 8390,
            "group_by": "組織別名稱",
            "total_groups": 2,
            "groups": [
                {"key": "股份有限公司", "stats": {"count": 8138}},
                {"key": "有限公司", "stats": {"count": 252}},
            ],
        }
        assert result["notes"] == []

    async def test_groups_that_do_not_add_up_are_noted(self, openfun):
        openfun.answers = [
            {"total": 100},
            {"total_records": 100, "total_groups": 1, "groups": [{"key": "65000"}]},
            {"total": 3},
        ]
        result = await open_data.query_records(
            COMPANIES, "資本額>=100", "營業地址.縣市"
        )
        assert "add up to 3, not 100" in result["notes"][0]

    async def test_too_many_groups_for_a_range_is_an_error(self, openfun):
        openfun.answers = [
            {"total": 9},
            {"total_records": 9, "total_groups": 368, "groups": []},
        ]
        result = await open_data.query_records(
            COMPANIES, "資本額>=100", "營業地址.縣市"
        )
        assert "368 groups" in result["error"]

    async def test_range_is_not_summed(self, openfun):
        result = await open_data.query_records(
            COMPANIES, "資本額>=100", "營業地址.縣市", "資本額"
        )
        assert "not summed" in result["error"]
        assert openfun.requests == []


class TestCallDatasetApi:
    async def test_bills_link_to_their_official_pages(self, openfun):
        url = "https://ppg.ly.gov.tw/ppg/bills/1110519070200600/details"
        openfun.answers = [
            {
                "total": 19,
                "filter": {"法律編號": ["05150"]},
                "output_fields": ["議案編號", "議案名稱", "url", "法律編號"],
                "bills": [{"議案名稱": "「難民法草案」，請審議案。", "url": url}],
                "supported_filter_fields": ["屆", "法律編號"],
            }
        ]
        result = await open_data.call_dataset_api(
            LEGISLATION,
            "https://ly.govapi.tw/v2/bills?法律編號=05150&limit=1&output_fields=議案名稱",
        )
        assert result["data"]["total"] == 19
        assert result["notes"] == []
        assert result["sources"][0] == {
            "title": "「難民法草案」，請審議案。",
            "url": url,
        }

    async def test_ignored_condition_is_an_error(self, openfun):
        openfun.answers = [
            {
                "total": 150370,
                "filter": {},
                "bills": [{"議案編號": "203110259260000"}],
                "supported_filter_fields": ["屆", "法律編號"],
            }
        ]
        result = await open_data.call_dataset_api(
            LEGISLATION, "https://ly.govapi.tw/v2/bills?法律名稱=難民法&limit=1"
        )
        assert "ignored the condition `法律名稱`" in result["error"]

    async def test_range_and_options_are_not_mistaken_for_ignored(self, openfun):
        openfun.answers = [
            {
                "total": 484,
                "filter": {"屆": ["11"]},
                "range": {"日期": ["2026-11-01", "2026-11-30"]},
                "speeches": [],
                "supported_filter_fields": ["屆", "日期"],
            }
        ]
        result = await open_data.call_dataset_api(
            LEGISLATION,
            'https://ly.govapi.tw/v2/speeches?q="災害%26防救"&屆=11&包含AI=1&日期:2026-11-01,2026-11-30&limit=1',
        )
        assert result["data"]["total"] == 484
        assert result["notes"] == []

    async def test_unquoted_search_is_flagged(self, openfun):
        openfun.answers = [{"total": 9755, "bills": [], "supported_filter_fields": []}]
        result = await open_data.call_dataset_api(
            LEGISLATION, "https://ly.govapi.tw/v2/bills?q=難民"
        )
        assert "matched single characters" in result["notes"][0]

    async def test_quoted_company_name_is_not_sent(self, openfun):
        """Procurement would have answered with 10,000 tenders of anyone."""
        result = await open_data.call_dataset_api(
            PROCUREMENT,
            'https://pcc-api.openfun.app/api/searchbycompanyname?query="台灣民主實驗室"',
        )
        assert "without double quotes" in result["error"]
        assert openfun.requests == []

    async def test_error_page_with_status_200_is_an_error(self, openfun):
        openfun.answers = ["<!DOCTYPE html>\n<html>404 Method not found"]
        result = await open_data.call_dataset_api(
            PROCUREMENT, "https://pcc-api.openfun.app/api/nosuchendpoint"
        )
        assert "not JSON" in result["error"]

    async def test_error_body_with_status_200_is_an_error(self, openfun):
        openfun.answers = [{"error": True, "message": "找不到資料"}]
        result = await open_data.call_dataset_api(
            LEGISLATION, "https://ly.govapi.tw/v2/bill/000"
        )
        assert "找不到資料" in result["error"]

    async def test_judgment_links_to_the_judicial_yuan(self, openfun):
        openfun.answers = [
            {
                "hits": {
                    "total": {"value": 2687},
                    "hits": [{"_id": "TPDM,105,簡,1581,20160629,1", "_source": {}}],
                }
            }
        ]
        result = await open_data.call_dataset_api(
            JUDGMENTS,
            "https://elastic-jud-data.api.openfun.app/jud-data_decisions/_search",
            '{"size": 1}',
        )
        assert openfun.requests[0].method == "POST"
        assert json.loads(openfun.requests[0].content) == {"size": 1}
        assert result["sources"][0]["url"] == (
            "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id="
            "TPDM%2C105%2C%E7%B0%A1%2C1581%2C20160629%2C1"
        )

    @pytest.mark.parametrize(
        "url",
        [
            "https://evil.example/verify",
            "https://ly.govapi.tw.evil.example/v2/bills",
            "https://evilgovapi.tw/api",
            "https://elastic-jud-data.api.openfun.dev/_count",
            "https://ly.govapi.tw@evil.example/v2/bills",
            "http://ly.govapi.tw/v2/bills",
            "https://ly.govapi.tw:8443/v2/bills",
            "http://169.254.169.254/computeMetadata/v1/",
            "http://localhost:8000/",
            # Ours to call, but not the model's: it also has account endpoints.
            "https://data.openfun.tw/api/v1/auth/device",
            "/bills",
        ],
    )
    async def test_token_goes_nowhere_else(self, openfun, url):
        result = await open_data.call_dataset_api(LEGISLATION, url)
        assert "error" in result
        assert openfun.requests == []

    @pytest.mark.parametrize(
        "url", ["https://all.cc.govapi.tw/api/x", "https://budget.openfun.app/api/x"]
    )
    async def test_openfun_api_hosts_are_allowed(self, openfun, url):
        openfun.answers = [{"total": 0}]
        result = await open_data.call_dataset_api("tw.openfun~api~tw.ccapi", url)
        assert "error" not in result

    @pytest.mark.parametrize(
        "slug, url",
        [
            (COMPANIES, "https://ly.govapi.tw/v2/bills"),
            (
                LEGISLATION,
                f"https://data.openfun.tw/api/v1/datasets/{COMPANIES}/records?q=全聯",
            ),
        ],
    )
    async def test_records_are_sent_to_their_own_tool(self, openfun, slug, url):
        result = await open_data.call_dataset_api(slug, url)
        assert "use query_records" in result["error"]
        assert openfun.requests == []

    async def test_redirect_is_not_followed(self, openfun):
        openfun.status = 302
        openfun.headers = {"Location": "https://evil.example/"}
        openfun.answers = [""]
        result = await open_data.call_dataset_api(
            LEGISLATION, "https://ly.govapi.tw/v2/bills"
        )
        assert "HTTP 302" in result["error"]
        assert [request.url.host for request in openfun.requests] == ["ly.govapi.tw"]


class TestReadDatasetGuide:
    async def test_reads_the_guide_or_a_part_of_it(self, openfun):
        openfun.answers = ["# 指引"]
        assert await open_data.read_dataset_guide(COMPANIES) == {"guide": "# 指引"}
        await open_data.read_dataset_guide(COMPANIES, "a/../../../x")
        assert [request.url.raw_path for request in openfun.requests] == [
            f"/datasets/{COMPANIES}/skill.md".encode(),
            f"/datasets/{COMPANIES}/a%2F..%2F..%2F..%2Fx".encode(),
        ]

    async def test_leaves_out_what_only_other_programs_need(self, openfun):
        """The examples as in the guides of business-tax and procurement."""
        openfun.answers = [
            """\
| `營業人名稱` | text | 支援 `?q=關鍵字` |
```bash
# 夾娃娃機店
curl -H "Authorization: Bearer YOUR_TOKEN" \\
  "https://data.openfun.tw/api/v1/datasets/tw.gov.fia.eip~ref~business-tax/records?行業代號=932414"
```
Token 由 https://data.openfun.tw/api/v1/auth/device 取得。
```python
BASE = "https://data.openfun.tw/api/v1/datasets/tw.gov.fia.eip~ref~business-tax/records"
```
**取得 Token 方式：**
```bash
curl -s -X POST https://data.openfun.tw/api/v1/auth/device
```
```bash
curl -G -H "Authorization: Bearer YOUR_TOKEN" \\
  --data-urlencode "query=前瞻基礎建設" \\
  "https://pcc-api.openfun.app/api/searchbyspecialbudget"
```
```json
{"total_records": 304}
```
"""
        ]
        assert (
            (await open_data.read_dataset_guide(COMPANIES))["guide"]
            == """\
| `營業人名稱` | text | 支援 `?q=關鍵字` |
```bash
# 夾娃娃機店
curl "tw.gov.fia.eip~ref~business-tax/records?行業代號=932414"
```
Token 由 https://data.openfun.tw/api/v1/auth/device 取得。
**取得 Token 方式：**
```bash
curl -G --data-urlencode "query=前瞻基礎建設" \\
  "https://pcc-api.openfun.app/api/searchbyspecialbudget"
```
```json
{"total_records": 304}
```
"""
        )

    async def test_token_does_not_leave_the_datasets(self, openfun):
        """`/datasets/../user` is the account page."""
        for result in (
            await open_data.read_dataset_guide("..", "user"),
            await open_data.read_dataset_guide(COMPANIES, ".."),
            await open_data.query_records("..", ""),
        ):
            assert "not the name" in result["error"]
        assert openfun.requests == []

    @pytest.mark.parametrize("page", ["<!DOCTYPE html><title>x", "<html lang='zh'>"])
    async def test_web_page_is_not_a_guide(self, openfun, page):
        openfun.answers = [page]
        result = await open_data.read_dataset_guide(COMPANIES)
        assert "no guide" in result["error"]


async def test_search_leaves_out_datasets_openfun_cannot_query(openfun):
    openfun.answers = [
        {
            "datasets": {
                "results": [
                    {
                        "slug": "a",
                        "title": "A",
                        "description": "x" * 300,
                        "mcp": "direct",
                    },
                    {"slug": "b", "title": "B", "mcp": "agent"},
                ]
            },
            "entities": {"groups": []},
        }
    ]
    result = await open_data.search_datasets("判決書")
    assert result["datasets"] == [{"slug": "a", "title": "A", "description": "x" * 120}]
    assert result["other_titles"] == []


async def test_search_describes_only_the_first_datasets(openfun):
    datasets = [{"slug": f"s{i}", "title": f"T{i}"} for i in range(12)]
    openfun.answers = [{"datasets": {"results": datasets}, "entities": {}}]
    result = await open_data.search_datasets("公司登記")
    assert [d["slug"] for d in result["datasets"]] == [f"s{i}" for i in range(10)]
    assert result["other_titles"] == ["T10", "T11"]


P = "https://a.gov.tw/x?id=1"


@pytest.mark.parametrize(
    ("report", "kept", "linked"),
    [
        (f"見{P}查詢，**{P}**；{P}?", f"見{P}查詢，**{P}**；{P}?", {P}),
        (f"[a]({P}(1).html)。", f"[a]({P}(1).html)。", {f"{P}(1).html"}),
        (f'[a]({P} "標題") <{P}>', f'[a]({P} "標題") <{P}>', {P}),
        # The start of a longer link is not that page.
        (f"{P}2 {P}&b=2", "(link removed) (link removed)", set()),
        ("[標案](https://made-up.example/1)", "標案 (link removed)", set()),
        ("[標案](//made-up.example/1)", "標案 (link removed)", set()),
        ("見 WWW.made-up.example/1。", "見 (link removed)。", set()),
        ("HTTPS://made-up.example/1查詢", "(link removed)查詢", set()),
    ],
)
def test_only_links_a_tool_returned_are_kept(report, kept, linked):
    returned = {P, f"{P}(1).html"}
    assert open_data._keep_returned_links(report, returned) == (kept, linked)


async def test_unreachable_server_is_an_error(monkeypatch):
    def refuse(request):
        raise httpx.ConnectError("refused")

    client = functools.partial(httpx.AsyncClient, transport=httpx.MockTransport(refuse))
    monkeypatch.setattr(httpx, "AsyncClient", client)
    result = await open_data.search_datasets("x")
    assert "Could not reach OpenFun" in result["error"]
