"""Build a versioned offline rating snapshot from saved MediaWiki query pages.

Input is a JSON array of query.pages objects (rvprop=ids|timestamp|content,
rvslots=main). No network or LLM calls. See the data attribution README.
"""

import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

STATUS = {
    "gr": "generally_reliable",
    "sr": "semi_reliable",
    "gu": "generally_unreliable",
    "rp": "prefer_alternatives",
    "d": "deprecated",
    "b": "blacklisted",
    "nc": "no_consensus",
}
# Human-reviewed short paraphrases, bound to the exact reviewed revisions.
# Do not auto-interpret arbitrary wikitext as an instruction or a rating rule.
CONTEXT = {
    ("Wikipedia:來源評級/列表/聯合報系", 95731456): (
        "Political reporting: semi-reliable; other reporting: generally reliable; "
        "blogs: generally unreliable. Distinguish the outlet and subject."
    ),
    ("Wikipedia:來源評級/列表/旺旺中時媒體集團", 94959992): (
        "Political reporting: generally unreliable; non-political reporting: semi-reliable."
    ),
    ("Wikipedia:來源評級/列表/自由時報", 94508098): (
        "Politics and cross-strait reporting: semi-reliable; reporting on its own group: "
        "generally unreliable; other news: generally reliable; opinion is not factual evidence."
    ),
    ("Wikipedia:來源評級/列表/精鏡傳媒集團", 94172223): (
        "Political reporting: semi-reliable; other news: generally reliable. "
        "Check major political claims against different perspectives; distinguish republished and opinion content."
    ),
    ("Wikipedia:來源評級/列表/三立電視", 94370599): (
        "Conspiracy/prediction and unverified social-media reporting: generally unreliable; "
        "prefer alternative sources for other content."
    ),
    ("Wikipedia:來源評級/列表/中央通訊社", 94688458): (
        "Post-July 1996 reporting: generally reliable; consider political perspective and "
        "corroborate political claims as needed."
    ),
    ("Wikipedia:來源評級/列表/維基百科", 93637061): (
        "Use as a research lead; follow the cited original source and verify it independently."
    ),
    ("Wikipedia:來源評級/列表/Meta", 93787882): (
        "User posts generally unreliable; an official account can establish the publisher's own statement. "
        "Prefer the publisher's original source for independent verification."
    ),
}
RATING_TAG = re.compile(
    r"\{\{\s*(通常可靠|半可靠|通常不可靠|應替代|应替代|應停用|应停用|列入黑名單|列入黑名单|"
    r"來源無共識|来源无共识|RSNG\s*\|\s*[A-Za-z]+)\s*(?:\||\}\})"
)
INFOBOX = re.compile(r"\{\{\s*Infobox source reliability\b", re.I)
DOMAIN_FIELD = re.compile(
    r"^[ \t]*\|[ \t]*domain\d*[ \t]*=[ \t]*([^\n\r|]*)", re.M | re.I
)
DOMAIN_USE = re.compile(r"\{\{\s*Domain uses\s*\|\s*([^|}\r\n]+)", re.I)
STATUS_FIELD = re.compile(r"^[ \t]*\|[ \t]*status[ \t]*=[ \t]*([^|\r\n]+)", re.M | re.I)


def infoboxes(text):
    """Find balanced outer templates, retaining nested Domain uses lists."""
    for start in INFOBOX.finditer(text):
        depth = 1
        for match in re.finditer(r"\{\{|\}\}", text[start.end() :]):
            depth += 1 if match.group() == "{{" else -1
            if depth == 0:
                yield text[start.end() : start.end() + match.start()]
                break


def domain_rule(value):
    value = re.sub(r"<!--.*?-->", "", value, flags=re.S).strip()
    if not value or any(c.isspace() for c in value):
        return None
    if not value.startswith(("http://", "https://")):
        value = "https://" + value
    try:
        url = urlsplit(value)
        host = (url.hostname or "").rstrip(".").lower().encode("idna").decode("ascii")
        if (
            url.username
            or url.password
            or url.port is not None
            or url.query
            or url.fragment
        ):
            return None
    except (ValueError, UnicodeError):
        return None
    if (
        not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?", host)
        or "." not in host
        or ".." in host
    ):
        return None
    if host.startswith("www."):
        host = host[4:]
    return host + url.path.rstrip("/")


def make_snapshot(pages, index_revision, fetched_on):
    entries = []
    missing = []
    skipped = []
    seen_pages = set()
    seen_entries = set()
    for page in pages:
        title = page["title"]
        if title in seen_pages:
            continue
        seen_pages.add(title)
        revisions = page.get("revisions", [])
        if not revisions:
            missing.append(title)
            continue
        revision = revisions[0]
        rev_id = revision["revid"]
        raw = revision["slots"]["main"]["content"]
        # Keep structural tags, but never put raw source prose into model prompts.
        text = re.sub(r"<!--.*?-->", "", raw, flags=re.S)
        boxes = list(infoboxes(text))
        summary = re.search(
            r"^==\s*(?:摘要|總結|总结)\s*==\s*(.*?)(?=^==\s*[^=]|\Z)",
            text,
            re.M | re.S,
        )
        summary_text = summary.group(1) if summary else ""
        tags = set(RATING_TAG.findall(summary_text))
        note = CONTEXT.get((title, rev_id))
        conditional = bool(
            len(boxes) > 1
            or len(tags) > 1
            or re.search(r"^===", summary_text, re.M)
            or note
        )
        included = False
        for box in boxes:
            status = STATUS_FIELD.search(box)
            rating = STATUS.get(status.group(1).strip() if status else "")
            values = DOMAIN_FIELD.findall(box) + DOMAIN_USE.findall(box)
            domains = sorted(
                {domain for value in values if (domain := domain_rule(value))}
            )
            if not rating or not domains:
                continue
            key = (title, rev_id, rating, tuple(domains))
            if key in seen_entries:
                continue
            seen_entries.add(key)
            entry = {
                "page": title,
                "revision": rev_id,
                "rating": rating,
                "domains": domains,
                "conditional": conditional,
            }
            row_note = note
            if (title, rev_id) == (
                "Wikipedia:來源評級/列表/Google公司",
                93636487,
            ) and set(domains) <= {"youtube.com", "youtu.be"}:
                row_note = (
                    "User videos generally unreliable; a verified video may establish the publisher's own "
                    "statement. Prefer independently verified original evidence."
                )
            if row_note:
                entry["topic_note"] = row_note
            entries.append(entry)
            included = True
        if not included:
            skipped.append(title)
    return {
        "schema": 1,
        "source_index_revision": index_revision,
        "retrieved_on": fetched_on,
        "license": "CC-BY-SA-4.0",
        "unique_pages": len(seen_pages),
        "missing_pages": sorted(missing),
        "unmapped_pages": sorted(skipped),
        "entries": sorted(
            entries, key=lambda e: (e["page"], e["rating"], e["domains"])
        ),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pages", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--index-revision", type=int, required=True)
    parser.add_argument("--fetched-on", required=True)
    args = parser.parse_args()
    pages = json.loads(args.pages.read_text(encoding="utf-8"))
    snapshot = make_snapshot(pages, args.index_revision, args.fetched_on)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(
        f"Built {len(snapshot['entries'])} entries from {snapshot['unique_pages']} unique pages"
    )


if __name__ == "__main__":
    main()
