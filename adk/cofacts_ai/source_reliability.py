"""Offline source-quality hints, not a substitute for claim verification (#170)."""

import json
import logging
from collections import defaultdict
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit

logger = logging.getLogger(__name__)
_SNAPSHOT = Path(__file__).with_name("source_ratings") / "zh_wikipedia.json"
_WIKIPEDIA_DOMAIN = "wikipedia.org"
_RATINGS = frozenset(
    {
        "generally_reliable",
        "semi_reliable",
        "generally_unreliable",
        "prefer_alternatives",
        "deprecated",
        "blacklisted",
        "no_consensus",
    }
)


def _url_host_path(url: str) -> tuple[str, str] | None:
    try:
        parts = urlsplit(url.replace("\\\\", "/"))
        if parts.scheme.lower() not in ("http", "https") or not parts.hostname:
            return None
        host = (
            unquote(parts.hostname).rstrip(".").lower().encode("idna").decode("ascii")
        )
        return host, parts.path.rstrip("/")
    except (ValueError, UnicodeError):
        return None


def is_wikipedia_evidence(url: str) -> bool:
    """Match the actual host, never a substring in a credential, path or query.

    Only direct Wikipedia URLs are covered. Do not fetch redirects at draft
    time or guess what an opaque short link resolves to.
    """
    parsed = _url_host_path(url)
    if not parsed:
        return False
    host, _ = parsed
    return host == _WIKIPEDIA_DOMAIN or host.endswith("." + _WIKIPEDIA_DOMAIN)


@dataclass(frozen=True)
class _Rule:
    path: str
    rating: str
    conditional: bool
    revision: int
    topic_note: str = ""


@cache
def _index() -> dict[str, tuple[_Rule, ...]]:
    """A bounded, immutable lookup index over a pinned repository artifact.

    An unavailable/malformed snapshot only disables optional hints; the
    separate direct-Wikipedia evidence gate remains active.
    """
    try:
        snapshot = json.loads(_SNAPSHOT.read_text(encoding="utf-8"))
        if snapshot["schema"] != 1:
            raise ValueError("Unknown source rating snapshot schema")
        rules: dict[str, list[_Rule]] = defaultdict(list)
        for entry in snapshot["entries"]:
            if entry["rating"] not in _RATINGS:
                raise ValueError("Unknown source rating")
            for domain in entry["domains"]:
                parsed = _url_host_path("https://" + domain)
                if not parsed:
                    raise ValueError("Invalid domain rule")
                host, path = parsed
                rules[host].append(
                    _Rule(
                        path=path,
                        rating=entry["rating"],
                        conditional=entry["conditional"],
                        revision=entry["revision"],
                        topic_note=entry.get("topic_note", ""),
                    )
                )
        return {host: tuple(values) for host, values in rules.items()}
    except (OSError, ValueError, KeyError, TypeError):
        logger.warning("Source-rating snapshot unavailable; skipping advisory hints")
        return {}


def _matches(url: str) -> tuple[_Rule, ...]:
    parsed = _url_host_path(url)
    if not parsed:
        return ()
    host, path = parsed
    if host.startswith("www."):
        host = host[4:]
    index = _index()
    # Prefer the most specific host, then the longest path boundary. Never
    # match example.org.evil.test or /newsroom against example.org/news.
    while "." in host:
        candidates = tuple(
            r
            for r in index.get(host, ())
            if not r.path or path == r.path or path.startswith(r.path + "/")
        )
        if candidates:
            longest = max(len(r.path) for r in candidates)
            return tuple(r for r in candidates if len(r.path) == longest)
        host = host.split(".", 1)[1]
    return ()


def source_reliability_hint(url: str) -> str | None:
    """Give the writer compact, topic-aware community advice if listed.

    This never evaluates whether the particular article supports its claim.
    Unlisted domains (including official or academic sites) remain unrated.
    """
    if is_wikipedia_evidence(url):
        return "Wikipedia: research lead, not factual support. Verify the original source or narrow the claim."
    matches = _matches(url)
    if not matches:
        return None
    grades = {rule.rating for rule in matches}
    if len(grades) > 1:
        return "zh Wikipedia advisory: multiple ratings; check topic/source. Not a claim verdict."
    rule = matches[0]
    baseline = rule.rating.replace("_", " ")
    notes = {r.topic_note for r in matches if r.topic_note}
    if len(notes) == 1:
        note = next(iter(notes))
        return f"zh Wikipedia advisory ({baseline}): {note} Not a claim verdict."
    if any(r.conditional for r in matches):
        return f"zh Wikipedia advisory ({baseline}): topic/path-dependent. Verify the specific claim."
    return f"zh Wikipedia advisory: {baseline}; verify the claim."


def annotate_source_reliability(sources: list[dict[str, Any]]) -> None:
    """Add optional hints only; keep URLs, titles, order and membership intact."""
    for source in sources:
        url = source.get("url")
        if isinstance(url, str) and (hint := source_reliability_hint(url)):
            source["reliability_hint"] = hint
