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
                table = {"schema": SCHEMAS[slug], "total": 1734021}
                return httpx.Response(200, json=table)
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
    monkeypatch.setattr(open_data, "_table_cache", {})
    monkeypatch.setenv("OPENFUN_TOKEN", "ofk_test")
    return fake


class TestQueryRecords:
    async def test_sends_every_kind_of_condition(self, openfun):
        openfun.answers = [{"total": 1, "records": [COMPANY]}, {"total": 5}]

        result = await open_data.query_records(
            COMPANIES,
            "營業地址.縣市=65000&q[營業人名稱]=宏發&資本額>=100"
            "&營業地址.geo.level=exact&sort=資本額>&per_page=2",
        )

        assert openfun.urls[:1] == [
            f"https://data.openfun.tw/api/v1/datasets/{COMPANIES}/records"
            "?營業地址.縣市=65000&q[營業人名稱]=宏發&資本額>=100"
            "&營業地址.geo.level=exact&sort=資本額>&per_page=2&schema=0"
        ]
        assert openfun.requests[0].headers["Authorization"] == "Bearer ofk_test"
        # As OpenFun's guides write a range: the `=` stays bare.
        assert b"&%E8%B3%87%E6%9C%AC%E9%A1%8D%3E=100&" in openfun.requests[0].url.query
        assert result["data"] == {"total": 1, "records": [COMPANY]}
        assert result["dataset"] == {
            "title": f"歐噴資料庫 {COMPANIES}",
            "url": f"https://data.openfun.tw/datasets/{COMPANIES}",
        }

    async def test_syntax_we_do_not_know_is_sent(self, openfun):
        openfun.answers = [{"total": 1, "records": []}, {"total": 5}]
        await open_data.query_records(COMPANIES, "資本額:1,2&new")
        assert "/records?資本額:1,2&new&" in openfun.urls[0]

    # On 2026-12-31 each of these still made OpenFun answer as if it were not there,
    # without a warning.
    @pytest.mark.parametrize(
        "ignored", ["營業人名稱=宏發國際有限公司", "實收資本>=100"]
    )
    @pytest.mark.parametrize("group_by", ["", "營業地址.縣市"])
    async def test_condition_that_changes_nothing_is_noted(
        self, openfun, ignored, group_by
    ):
        def answer(url):
            total = 227 if "組織別名稱=有限合夥" in url else 1734021
            return {"total": total, "total_records": total, "records": []}

        openfun.answers = answer
        result = await open_data.query_records(
            COMPANIES, f"{ignored}&組織別名稱=有限合夥&sort=資本額>", group_by
        )
        assert len(result["notes"]) == 1
        assert f"Without `{ignored}` the total is 227" in result["notes"][0]

    async def test_failed_check_does_not_lose_the_answer(self, openfun):
        openfun.answers = [{"total": 1, "records": [COMPANY]}, "<html>busy"]
        result = await open_data.query_records(COMPANIES, "統一編號=1&資本額>=1")
        assert result["data"]["total"] == 1
        assert all("Could not check" in note for note in result["notes"])
        assert len(result["notes"]) == 2

    async def test_ignored_condition_reported_by_openfun_is_an_error(self, openfun):
        openfun.answers = [
            {
                "total": 1734021,
                "records": [COMPANY],
                "warnings": ["未知查詢參數：負責人（已忽略，請確認欄位名稱）"],
            }
        ]
        result = await open_data.query_records(COMPANIES, "負責人=王小明")
        assert "ignored a condition" in result["error"]

    async def test_other_warnings_are_passed_on(self, openfun):
        warning = "未知欄位：統一編號代碼（已忽略）"
        openfun.answers = [
            {"total": 1, "records": [COMPANY], "warnings": [warning]},
            {"total": 5},
        ]
        result = await open_data.query_records(
            COMPANIES, "統一編號=90124122&cols=統一編號代碼"
        )
        assert result["notes"] == [warning]

    @pytest.mark.parametrize("schema", [None, ["x"], {"統一編號": "keyword"}])
    async def test_works_without_a_schema_it_can_read(
        self, openfun, monkeypatch, schema
    ):
        """OpenFun may change how it describes fields, or add parameters."""
        monkeypatch.setitem(SCHEMAS, COMPANIES, schema)
        openfun.answers = [{"total": 1, "records": [COMPANY]}]
        result = await open_data.query_records(COMPANIES, "營業人名稱=x&new>=1")
        assert result["data"]["total"] == 1
        assert "Could not check" in result["notes"][0]

    @pytest.mark.parametrize("group_by", ["", "組織別名稱"])
    async def test_whole_table_is_noted(self, openfun, group_by):
        """OpenFun ignores an exact match on a point field, without a warning."""
        openfun.answers = [{"total": 1734021, "total_records": 1734021}]
        result = await open_data.query_records(
            COMPANIES, "營業地址.geo=exact", group_by
        )
        assert "every record of the dataset" in result["notes"][0]

    async def test_whole_table_is_not_noted_when_asked_for(self, openfun):
        openfun.answers = [{"total": 1734021, "records": [COMPANY]}]
        result = await open_data.query_records(COMPANIES, "per_page=5")
        assert result["notes"] == []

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

    async def test_refusal_is_passed_on(self, openfun):
        """What OpenFun answers for a dataset with an API of its own."""
        openfun.status = 400
        openfun.answers = [{"error": "This dataset does not support record queries"}]
        result = await open_data.query_records(COMPANIES, "屆=11")
        assert "does not support record queries" in result["error"]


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
        assert openfun.urls[-1].endswith(
            "/records?營業地址.縣市=65000&q=全聯&sort=資本額>&per_page=1&schema=0"
        )
        assert result["data"]["total"] == 1
        assert "matches 1801" in result["notes"][-1]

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
    async def test_arguments_do_not_go_in_params(self, openfun):
        """As a guide writes an aggregation's address."""
        result = await open_data.query_records(COMPANIES, "group_by=組織別名稱")
        assert "as the arguments" in result["error"]
        assert openfun.requests == []

    async def test_groups_are_aggregated(self, openfun):
        openfun.answers = [{"total_records": 7, "groups": []}, {"total": 7}]
        result = await open_data.query_records(
            COMPANIES, "統一編號=1&per_page=5", "營業地址.縣市", "資本額"
        )
        dataset = f"https://data.openfun.tw/api/v1/datasets/{COMPANIES}"
        assert openfun.urls == [
            f"{dataset}/agg?group_by=營業地址.縣市&field=資本額&統一編號=1&per_page=5",
            f"{dataset}/records?統一編號=1&per_page=1&schema=0",
        ]
        assert result["data"]["total_records"] == 7

    async def test_condition_the_aggregation_ignored_is_counted_group_by_group(
        self, openfun
    ):
        """OpenFun's aggregation counts 258,222 companies here, not 8,390, although
        its introduction says that it takes a range."""

        def answer(url):
            if "/agg?" in url:
                groups = [{"key": key} for key in ("獨資", "有限公司", "股份有限公司")]
                return {
                    "total_records": 258222,
                    "group_by": "組織別名稱",
                    "total_groups": 3,
                    "groups": groups,
                }
            counts = {"=獨資": 0, "=有限公司": 252, "=股份有限公司": 8138}
            if "資本額>=" not in url or "營業地址.縣市=" not in url:
                return {"total": 258222}
            return {
                "total": next((n for k, n in counts.items() if k in url), 8390),
                "records": [],
            }

        openfun.answers = answer
        result = await open_data.query_records(
            COMPANIES, "營業地址.縣市=63000&資本額>=100000000", "組織別名稱"
        )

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

    @staticmethod
    def ignoring(total_groups: int, groups: list[dict]) -> dict:
        return {
            "total_records": 1732208,
            "group_by": "營業地址.縣市",
            "total_groups": total_groups,
            "groups": groups,
        }

    async def test_aggregation_of_fewer_records_is_an_error(self, openfun):
        openfun.answers = [{"total_records": 0, "groups": []}, {"total": 1734021}]
        result = await open_data.query_records(
            COMPANIES, "營業地址.geo=exact", "組織別名稱"
        )
        assert "ignored some" in result["error"]

    async def test_groups_that_do_not_add_up_are_noted(self, openfun):
        aggregation = self.ignoring(1, [{"key": "65000"}])
        openfun.answers = [aggregation, {"total": 100}, {"total": 3}]
        result = await open_data.query_records(
            COMPANIES, "資本額>=100", "營業地址.縣市"
        )
        assert "add up to 3, not 100" in result["notes"][0]

    async def test_too_many_groups_to_count_is_an_error(self, openfun):
        openfun.answers = [self.ignoring(368, []), {"total": 9}]
        result = await open_data.query_records(
            COMPANIES, "資本額>=100", "營業地址.縣市"
        )
        assert "368 groups" in result["error"]

    async def test_groups_left_out_are_noted(self, openfun):
        groups = [{"key": "65000"}]
        openfun.answers = [
            {"total_records": 9, "total_groups": 368, "groups": groups},
            {"total": 9},
        ]
        result = await open_data.query_records(COMPANIES, "統一編號=1", "營業地址.縣市")
        assert result["notes"] == ["Only 1 of the 368 groups are listed."]

    async def test_ignored_condition_is_not_summed(self, openfun):
        openfun.answers = [self.ignoring(1, [{"key": "65000"}]), {"total": 9}]
        result = await open_data.query_records(
            COMPANIES, "資本額>=100", "營業地址.縣市", "資本額"
        )
        assert "ignored some" in result["error"]


class TestCallDatasetApi:
    async def test_answer_is_passed_on_with_its_dataset(self, openfun):
        openfun.answers = [{"hits": {"total": {"value": 2687}, "hits": []}}]
        url = "https://elastic-jud-data.api.openfun.app/jud-data_decisions/_search"
        result = await open_data.call_dataset_api(JUDGMENTS, url, '{"size": 1}')
        assert openfun.requests[0].method == "POST"
        assert json.loads(openfun.requests[0].content) == {"size": 1}
        assert result == {
            "query": f'{url} {{"size": 1}}',
            "notes": [],
            "data": openfun.answers[0],
            "dataset": {
                "title": f"歐噴資料庫 {JUDGMENTS}",
                "url": f"https://data.openfun.tw/datasets/{JUDGMENTS}",
            },
        }

    async def test_warnings_become_notes(self, openfun):
        """The Legislative Yuan's API names the parameters it ignored."""
        openfun.answers = [{"total": 150374, "warnings": ["不認識的參數「foo」"]}]
        result = await open_data.call_dataset_api(
            LEGISLATION, "https://ly.govapi.tw/v2/bills?foo=1"
        )
        assert result["notes"] == ["不認識的參數「foo」"]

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

    async def test_records_are_sent_to_their_own_tool(self, openfun):
        result = await open_data.call_dataset_api(
            COMPANIES,
            f"https://data.openfun.tw/api/v1/datasets/{COMPANIES}/records?q=全聯",
        )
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

    async def test_reads_the_introduction(self, openfun):
        openfun.answers = ["# 歐噴資料庫"]
        assert await open_data.read_dataset_guide() == {"guide": "# 歐噴資料庫"}
        assert openfun.urls == ["https://data.openfun.tw/llms.txt"]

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
        (f"[https://made-up.example/1]({P})", f"[(link removed)]({P})", {P}),
    ],
)
def test_only_known_links_are_kept(report, kept, linked):
    known = {P, f"{P}(1).html"}
    text, titles = open_data._keep_links(report, known.__contains__)
    assert (text, set(titles)) == (kept, linked)


def test_a_link_is_titled_by_its_label():
    report = f"見{P}與[ 某標案 ]({P}2)、[又]({P}2)"
    _, titles = open_data._keep_links(report, lambda url: True)
    assert titles == {P: P, f"{P}2": "某標案"}


JUDGMENT = "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id="
MEETING = "https://lymeet.openfun.app/meet/"
# As the guides of the judgments and of the Legislative Yuan write them.
GUIDE = f"""\
```
{JUDGMENT}{{URL_ENCODE(_id)}}
```
| 還沒有公報的會議 | `{MEETING}{{會議代碼}}#ai-{{IVOD_ID}}-{{秒數}}` | `/speeches` |
| 一場會議 | `{MEETING}{{會議代碼}}`（例 `委員會-11-6-36-10`） |
{{網址}} https://{{代碼}}.example/{{x}}
"""


@pytest.mark.parametrize(
    ("url", "known"),
    [
        ("https://ppg.ly.gov.tw/ppg/bills/1/details", True),
        ("https://ppg.ly.gov.tw/ppg/bills/1", False),
        ("http://pcc-api.openfun.app/api/tender?unit_id=1", False),
        (f"{JUDGMENT}TPDM%2C105%2C%E7%B0%A1%2C1581%2C20160629%2C1", True),
        # Not a judgment in the data.
        (f"{JUDGMENT}TPDM%2C105%2C%E7%B0%A1%2C1581%2C20160629%2C2", False),
        (f"{JUDGMENT}TPDM%2C105", False),
        (f"{MEETING}%E9%99%A2%E6%9C%83-11-6-8", True),
        (f"{MEETING}%E9%99%A2%E6%9C%83-11-6-8#ai-17717-95", True),
        (f"{MEETING}%E9%99%A2%E6%9C%83-11-6-8#ai-17717-9", False),
        # Values of two meetings, a key, and part of a value.
        (f"{MEETING}%E9%99%A2%E6%9C%83-11-6-8#ai-17718-95", False),
        (f"{MEETING}speeches", False),
        (f"{MEETING}105", False),
        ("https://evil.example/院會-11-6-8", False),
        ("https://院會-11-6-8.example/院會-11-6-8", False),
    ],
)
def test_a_page_is_in_the_data_or_as_the_guide_says(url, known):
    records = open_data._records(
        {
            "hits": [{"_id": "TPDM,105,簡,1581,20160629,1"}],
            "speeches": [
                {"會議代碼": "院會-11-6-8", "影片": {"IVOD_ID": 17717, "秒數": 95}},
                {"會議代碼": "院會-11-6-9", "影片": {"IVOD_ID": 17718, "秒數": 95}},
            ],
            "bills": [{"url": "https://ppg.ly.gov.tw/ppg/bills/1/details"}],
            "api": "http://pcc-api.openfun.app/api/tender?unit_id=1",
        }
    )
    assert open_data._is_page_of(url, records, open_data._page_patterns(GUIDE)) is known


async def test_unreachable_server_is_an_error(monkeypatch):
    def refuse(request):
        raise httpx.ConnectError("refused")

    client = functools.partial(httpx.AsyncClient, transport=httpx.MockTransport(refuse))
    monkeypatch.setattr(httpx, "AsyncClient", client)
    result = await open_data.search_datasets("x")
    assert "Could not reach OpenFun" in result["error"]
