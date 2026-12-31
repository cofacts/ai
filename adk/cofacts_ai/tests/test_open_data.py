"""ai_open_data's tool: the token must stay with OpenFun, what comes back must fit, and a
link must be one that OpenFun's answers bear out."""

import functools
import json

import httpx
import pytest

from cofacts_ai import open_data
from cofacts_ai.open_data import fetch_openfun

RECORDS = (
    "https://data.openfun.tw/api/v1/datasets/tw.gov.fia.eip~ref~business-tax/records"
)
JUDGMENTS = "https://jud-data.openfun.app/_search"


@pytest.fixture
def openfun(monkeypatch):
    """Stands in for OpenFun's servers. Set `.response`; returns the requests it got."""

    class Fake:
        response = httpx.Response(200, json={"total": 1})

        def __init__(self):
            self.requests: list[httpx.Request] = []

        def __call__(self, request: httpx.Request) -> httpx.Response:
            self.requests.append(request)
            return self.response

    fake = Fake()
    client = functools.partial(httpx.AsyncClient, transport=httpx.MockTransport(fake))
    monkeypatch.setattr(httpx, "AsyncClient", client)
    monkeypatch.setenv("OPENFUN_TOKEN", "ofk_test")
    return fake


async def test_data_comes_back_as_it_is(openfun):
    url = f"{RECORDS}?營業地址.縣市=65000&資本額>=100&q=a%26b"
    assert await fetch_openfun(url) == {"query": url, "data": {"total": 1}}

    [request] = openfun.requests
    assert request.method == "GET"
    assert request.headers["Authorization"] == "Bearer ofk_test"
    # As OpenFun's guides write a range: the `=` stays bare.
    assert request.url.query.endswith(
        b"=65000&%E8%B3%87%E6%9C%AC%E9%A1%8D%3E=100&q=a%26b"
    )


async def test_document_comes_back_as_text(openfun):
    openfun.response = httpx.Response(200, text="# 指引")
    result = await fetch_openfun(open_data.INTRODUCTION_URL)
    assert result == {"query": open_data.INTRODUCTION_URL, "text": "# 指引"}


async def test_body_is_posted(openfun):
    result = await fetch_openfun(JUDGMENTS, '{"size":\n1}')
    assert result["query"] == f'{JUDGMENTS} {{"size":1}}'
    [request] = openfun.requests
    assert (request.method, json.loads(request.content)) == ("POST", {"size": 1})


async def test_long_answer_is_read_in_parts(openfun, monkeypatch):
    monkeypatch.setattr(open_data, "_MAX_ANSWER_CHARS", 10)
    openfun.response = httpx.Response(200, json={"name": "宏發國際"})

    first = await fetch_openfun(RECORDS)
    assert first["data"] == '{"name":"宏'
    assert first["cut"] == (
        "characters 0 to 10 of 15; for the rest, ask for less or read on with start=10"
    )
    rest = await fetch_openfun(RECORDS, start=10)
    assert (rest["data"], rest["cut"]) == ('發國際"}', "characters 10 to 15 of 15")
    for start in (15, -5):
        result = await fetch_openfun(RECORDS, start=start)
        assert "15 characters" in result["error"]


@pytest.mark.parametrize(
    ("response", "error"),
    [
        (httpx.Response(400, text="未知欄位：屆"), "HTTP 400: 未知欄位：屆"),
        (httpx.Response(200, text="\n<!DOCTYPE html><title>x"), "web page"),
        (httpx.Response(302, headers={"Location": "https://evil.example/"}), "302"),
    ],
)
async def test_failure_is_an_error(openfun, response, error):
    openfun.response = response
    result = await fetch_openfun(RECORDS)
    assert error in result["error"]
    # A redirect is not followed.
    assert len(openfun.requests) == 1


async def test_unreachable_server_is_an_error(monkeypatch):
    def refuse(request):
        raise httpx.ConnectError("refused")

    client = functools.partial(httpx.AsyncClient, transport=httpx.MockTransport(refuse))
    monkeypatch.setattr(httpx, "AsyncClient", client)
    result = await fetch_openfun(RECORDS)
    assert "Could not reach OpenFun" in result["error"]


@pytest.mark.parametrize(
    ("url", "json_body"),
    [
        ("https://evil.example/?u=data.openfun.tw", ""),
        ("https://evil-openfun.app/", ""),
        ("https://data.openfun.tw.evil.example/llms.txt", ""),
        ("https://data.openfun.tw@evil.example/llms.txt", ""),
        ("http://data.openfun.tw/llms.txt", ""),
        ("https://data.openfun.tw:8443/llms.txt", ""),
        ("/api/show/22099131", ""),
        ("https://data.openfun.tw/llms.txt", "{}"),
        # The account and sign-in pages.
        ("https://data.openfun.tw/user", ""),
        ("https://data.openfun.tw/datasets/../User/tokens", ""),
        ("https://data.openfun.tw/datasets/%2e%2e/user", ""),
        ("https://data.openfun.tw/datasets/..%2Fuser", ""),
        ("https://data.openfun.tw/api/v1/auth/token", ""),
        ("https://data.openfun.tw/mcp", "{}"),
        ("https://ly.govapi.tw/v2/bills", "{not json"),
        ("https://[", ""),
    ],
)
async def test_token_goes_nowhere_else(openfun, url, json_body):
    result = await fetch_openfun(url, json_body)
    assert result["error"].startswith("Not requested")
    assert openfun.requests == []


@pytest.mark.parametrize(
    "url",
    [
        "https://data.openfun.tw/datasets/tw.gov.moj~ref~law/skill.md",
        "https://ly.govapi.tw/v2/bills?屆=11",
        "https://pcc-api.openfun.app/api/getinfo",
    ],
)
async def test_openfun_hosts_are_allowed(openfun, url):
    assert "data" in await fetch_openfun(url)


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
        ("https://data.openfun.tw/datasets/tw.gov.moj~ref~law", True),
        ("https://data.openfun.tw/datasets/tw.gov.moj~ref", False),
        ("http://pcc-api.openfun.app/api/tender?unit_id=1", False),
        # Where the answer was cut.
        ("https://ppg.ly.gov.tw/ppg/bills/2", False),
        (f"{JUDGMENT}TPDM%2C105%2C%E7%B0%A1%2C1581%2C20160629%2C1", True),
        # Not a judgment in the data.
        (f"{JUDGMENT}TPDM%2C105%2C%E7%B0%A1%2C1581%2C20160629%2C2", False),
        (f"{JUDGMENT}TPDM%2C105", False),
        # The form itself, without a value.
        (MEETING, False),
        (f"{MEETING}%E9%99%A2%E6%9C%83-11-6-8", True),
        (f"{MEETING}%E9%99%A2%E6%9C%83-11-6-8#ai-17717-95", True),
        (f"{MEETING}%E9%99%A2%E6%9C%83-11-6-8#ai-17717-9", False),
        # Values of two answers, a key, and part of a value.
        (f"{MEETING}%E9%99%A2%E6%9C%83-11-6-8#ai-17718-95", False),
        (f"{MEETING}speeches", False),
        (f"{MEETING}105", False),
        ("https://evil.example/院會-11-6-8", False),
    ],
)
def test_a_page_is_in_an_answer_or_as_a_document_says(url, known):
    answers = [
        {
            "hits": [{"_id": "TPDM,105,簡,1581,20160629,1"}],
            "speeches": [{"會議代碼": "院會-11-6-8", "IVOD_ID": 17717, "秒數": 95}],
            "bills": [{"url": "https://ppg.ly.gov.tw/ppg/bills/1/details"}],
            "api": "http://pcc-api.openfun.app/api/tender?unit_id=1",
        },
        {"speeches": [{"會議代碼": "院會-11-6-9", "IVOD_ID": 17718, "秒數": 95}]},
    ]
    documents = [
        GUIDE,
        "人類可在 https://data.openfun.tw/datasets/tw.gov.moj~ref~law 看到同份內容。",
    ]
    data = [open_data._dump(answer) for answer in answers]
    data.append('[{"url":"https://ppg.ly.gov.tw/ppg/bills/2')
    assert open_data._is_known(url, documents, data) is known
