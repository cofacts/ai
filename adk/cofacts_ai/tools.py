"""
Fact-checking tools for Cofacts AI agents to verify suspicious messages and claims.

Articles in Cofacts represent suspicious messages reported by users through LINE.
Each Article may have multiple ArticleReplies (fact-check responses from collaborators)
and ReplyRequests (additional context provided by reporters or collaborators).
"""

import json
import os
import re
from typing import Any, Dict, List, Optional
from urllib.parse import urlsplit

import httpx
from google.cloud import vision
from .auth_context import cofacts_token_var
from .media_filedata import signed_url_to_gs
from .url_patterns import CJK_URL_STOP

# GraphQL fragment for common Article fields
COMMON_ARTICLE_FIELDS = """
  fragment CommonArticleFields on Article {
    id
    text
    createdAt
    articleType
    # _resolve_attachment_urls keeps one of these two, as attachmentUrl.
    attachmentUrl(variant: PREVIEW)
    originalAttachmentUrl: attachmentUrl(variant: ORIGINAL)
    factCheckCount: replyCount
    communityDemandCount: replyRequestCount
    hyperlinks {
      url
      title
      summary
      # When Cofacts resolved this URL -- NOT when the article was reported;
      # old articles carry hyperlinks backfilled years later. Without it there
      # is no way to tell a summary fetched minutes ago from one fetched in
      # 2018, which is the difference between reusable and worthless.
      fetchedAt
      status
      error
    }
    factCheckResponses: articleReplies(statuses: [NORMAL]) {
      reply {
        id
        type
        text
        createdAt
        reference
        user {
          name
        }
        hyperlinks {
          url
          normalizedUrl
          title
          summary
          topImageUrl
          fetchedAt
          status
          error
        }
      }
      user {
        name
      }
      createdAt
      helpfulCount: positiveFeedbackCount
      unhelpfulCount: negativeFeedbackCount
      feedbacks(statuses: [NORMAL]) {
        vote
        comment
        createdAt
        user {
          name
        }
      }
    }
    additionalContext: replyRequests(statuses: [NORMAL]) {
      user {
        name
      }
      reason
      createdAt
      helpfulCount: positiveFeedbackCount
      unhelpfulCount: negativeFeedbackCount
    }
    bundledMessages: cooccurrences {
      id
      articleIds
      createdAt
      articles {
        id
        text
        articleType
        attachmentUrl(variant: PREVIEW)
        originalAttachmentUrl: attachmentUrl(variant: ORIGINAL)
      }
    }
    relatedArticles(first: 10) {
      totalCount
      edges {
        node {
          id
          text
          articleType
          factCheckCount: replyCount
          createdAt
          factCheckResponses: articleReplies(statuses: [NORMAL]) {
            reply {
              id
              type
              text
            }
            helpfulCount: positiveFeedbackCount
            unhelpfulCount: negativeFeedbackCount
          }
        }
        score
      }
    }
    stats(dateRange: { GTE: "now-90d/d" }) {
      date
      lineUser
      lineVisit
      webUser
      webVisit
      downstreamBotUsers: liffUser
      downstreamBotVisits: liffVisit
    }
  }
"""


# Exact matches for generic previews. A discussion of logging in still counts.
_LOGIN_PREVIEWS = {
    "log in to facebook",
    "log into facebook",
    "登入 facebook",
    "log into facebook to start sharing and connecting with your friends, family, and people you know",
    "see posts, photos and more on facebook",
    "登入 facebook 即可開始和親朋好友及認識的人分享聯繫",
}


def _has_content(text: str) -> bool:
    # Chinese prose can follow a URL directly, without a separating space.
    return bool(text) and not re.fullmatch(
        rf"(?:https?://|www\.)[^\s{CJK_URL_STOP}]+", text, re.IGNORECASE
    )


def _is_generic_title(title: str, url: str | None) -> bool:
    if title == "facebook":
        domains = ("facebook.com",)
    elif title == "tiktok - make your day":
        domains = ("tiktok.com",)
    elif title.endswith(" on reels"):
        # On these hosts we cannot distinguish a sender name from a descriptive title.
        domains = ("facebook.com", "instagram.com")
    else:
        return False

    # Without a usable host, keep filtering these templates as before.
    if not isinstance(url, str):
        return True
    try:
        host = (urlsplit(url).hostname or "").removesuffix(".")
    except ValueError:
        return True
    return not host or any(
        host == domain or host.endswith("." + domain) for domain in domains
    )


def _has_preview_content(link: Dict[str, Any]) -> bool:
    # rumors-api matches both fields. Shorts often have only a title.
    for field in ("title", "summary"):
        text = " ".join((link.get(field) or "").casefold().split()).rstrip(".。")
        if not _has_content(text) or text in _LOGIN_PREVIEWS:
            continue
        if field == "title" and _is_generic_title(text, link.get("url")):
            continue
        # Facebook may concatenate the invitation and login prompt (#301).
        if re.fullmatch(r".+ sent you a reel ?log in to join them on facebook", text):
            continue
        return True
    return False


def _has_article_context(article: Dict[str, Any]) -> bool:
    """URL similarity alone can match unrelated posts on the same platform."""
    if _has_content((article.get("text") or "").strip()):
        return True

    return any(
        _has_preview_content(link)
        for link in article.get("hyperlinks") or []
        if link and not link.get("error")
    )


def _prepare_article(article: Dict[str, Any]) -> None:
    _resolve_attachment_urls(article)
    if article.get("relatedArticles") and not _has_article_context(article):
        # Keep the connection shape expected by RightDrawer.
        article["relatedArticles"] = {"totalCount": 0, "edges": []}


def _resolve_attachment_urls(article: Dict[str, Any]) -> None:
    """
    Leave one attachmentUrl, as a gs:// URI, on the article and its bundled messages.

    VIDEO and AUDIO use the original file, so the verifier can watch or listen to
    it: a video's PREVIEW is a JPEG of a few frames, and audio has none. IMAGE uses
    the smaller PREVIEW.

    The gs:// form does not expire and Vertex reads it natively. A value that is not
    a GCS HTTPS URL (e.g. already gs://) is kept unchanged.
    """
    bundled = [
        message
        for bundle in article.get("bundledMessages") or []
        for message in bundle.get("articles") or []
        if message
    ]
    for item in [article, *bundled]:
        original_url = item.pop("originalAttachmentUrl", None)
        if item.get("articleType") in ("VIDEO", "AUDIO"):
            item["attachmentUrl"] = original_url
        url = item.get("attachmentUrl")
        if url:
            item["attachmentUrl"] = signed_url_to_gs(url) or url


async def _execute_cofacts_graphql(
    query: str,
    variables: Dict[str, Any],
    operation_name: str = "GraphQL request",
    auth_token: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Execute a GraphQL query against Cofacts API with standardized error handling.

    Args:
        query: The GraphQL query string
        variables: Variables for the GraphQL query
        operation_name: Name of the operation for error reporting
        auth_token: Optional JWT token issued by rumors-api for authenticated requests

    Returns:
        Response containing either data or error information
    """
    headers: Dict[str, str] = {"Content-Type": "application/json"}
    if auth_token:
        headers["x-app-id"] = "RUMORS_SITE"
        headers["Authorization"] = f"Bearer {auth_token}"

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            api_base = os.environ.get(
                "COFACTS_API_URL", "https://api.cofacts.tw"
            ).rstrip("/")
            response = await client.post(
                f"{api_base}/graphql",
                json={"query": query, "variables": variables},
                headers=headers,
            )
            response.raise_for_status()

            result = response.json()

            if "errors" in result:
                return {
                    "error": f"GraphQL errors: {result['errors']}",
                }

            return {
                "success": True,
                "data": result["data"],
            }

    except Exception as e:
        return {
            "error": f"Failed to execute {operation_name}: {str(e)}",
        }


async def search_cofacts_database(
    query: Optional[str] = None,
    article_ids: Optional[List[str]] = None,
    limit: int = 10,
    after: Optional[str] = None,
    reply_count_max: Optional[int] = None,
    days_back: Optional[int] = None,
    order_by: str = "_score",
) -> Dict[str, Any]:
    """
    Search the Cofacts database for articles using various filters.

    This unified function can:
    - Search by text similarity (query parameter)
    - Get specific articles by IDs (article_ids parameter)
    - Find trending articles needing fact-checks (reply_count_max + days_back)
    - Apply various filters and sorting options

    Cofacts Articles represent suspicious messages reported by LINE users. Key information includes:
    - articleType: Whether the message is TEXT, IMAGE, VIDEO, or AUDIO
    - text: For text messages, this is the content. For media, this is OCR/transcript result
    - attachmentUrl: gs:// URI of the media (when articleType is not TEXT): the original file for
      VIDEO and AUDIO, a downsized one for IMAGE
    - factCheckResponses: Fact-check responses from collaborators with community feedback scores (helpfulCount/unhelpfulCount)
    - additionalContext: Additional context from reporters with community ratings (helpfulCount/unhelpfulCount)
    - communityDemandCount: Number of people who wanted to know the truth before fact-checks were available
    - hyperlinks: URLs found in the message, with the page text Cofacts crawled at
      `fetchedAt` (`status`/`error` say whether that crawl succeeded). Treat a summary
      as evidence of what the page said *then*, not now
    - bundledMessages: Messages reported together, indicating they were shared as a set
    - relatedArticles: Similar messages that may have existing fact-checks
    - stats: Actual traffic/popularity data (views, visits) - use this for current hotness metrics

    Args:
        query: The suspicious message or claim to search for (for similarity search)
        article_ids: List of specific article IDs to retrieve (alternative to query)
        limit: Maximum number of results to return (default: 10)
        after: Cursor for pagination - returns results after this cursor
        reply_count_max: Maximum number of replies (useful for finding articles that need more fact-checks)
        days_back: Only include articles created within this many days (useful for trending articles)
        order_by: Sort order - "_score" (relevance), "replyRequestCount" (demand for fact-checks), "createdAt"

    Note about metrics:
    - communityDemandCount: Reflects community demand - how many people wanted to know the truth before fact-checks were available
    - stats field: Provides actual traffic/popularity data across different platforms:
      * LINE chatbot stats (lineUser/lineVisit) show direct user engagement
      * Website stats (webUser/webVisit) show web-based traffic
      * Downstream bot stats (downstreamBotUsers/downstreamBotVisits) indicate usage by third-party fact-checking services

    Returns:
        Search results from Cofacts database with pagination info
    """
    try:
        # Build filter object based on parameters
        filter_obj = {}

        if query:
            filter_obj["moreLikeThis"] = {"like": query, "minimumShouldMatch": "0"}

        if article_ids:
            filter_obj["ids"] = article_ids

        if reply_count_max is not None:
            filter_obj["replyCount"] = {"LT": reply_count_max}

        if days_back is not None:
            from datetime import datetime, timedelta

            end_date = datetime.now()
            start_date = end_date - timedelta(days=days_back)
            filter_obj["createdAt"] = {
                "GTE": start_date.isoformat(),
                "LTE": end_date.isoformat(),
            }

        # Build orderBy based on order_by parameter
        if order_by == "replyRequestCount":
            order_by_obj = [{"replyRequestCount": "DESC"}, {"createdAt": "DESC"}]
        elif order_by == "createdAt":
            order_by_obj = [{"createdAt": "DESC"}]
        else:  # default to _score
            order_by_obj = [{"_score": "DESC"}]

        graphql_query = f"""
        {COMMON_ARTICLE_FIELDS}

        query ListArticles($filter: ListArticleFilter!, $orderBy: [ListArticleOrderBy!]!, $first: Int!, $after: String) {{
          ListArticles(
            filter: $filter
            orderBy: $orderBy
            first: $first
            after: $after
          ) {{
            totalCount
            pageInfo {{
              firstCursor
              lastCursor
            }}
            edges {{
              node {{
                ...CommonArticleFields
              }}
              score
              cursor
            }}
          }}
        }}
        """

        variables = {
            "filter": filter_obj,
            "orderBy": order_by_obj,
            "first": limit,
            "after": after,
        }

        result = await _execute_cofacts_graphql(
            query=graphql_query,
            variables=variables,
            operation_name="search Cofacts database",
            auth_token=cofacts_token_var.get(),
        )

        if "error" in result:
            return result

        list_articles = result["data"]["ListArticles"]
        for edge in list_articles.get("edges") or []:
            _prepare_article(edge.get("node") or {})

        return {"data": list_articles}

    except Exception as e:
        return {
            "error": f"Failed to search Cofacts database: {str(e)}",
        }


async def get_single_cofacts_article(
    article_id: str,
) -> Dict[str, Any]:
    """
    Get a single article from Cofacts database by ID.

    Returns the same detailed article information as search_cofacts_database, but for a single specific article.
    For detailed field descriptions, see search_cofacts_database function documentation.

    The article ID can be used to construct Cofacts URLs: https://cofacts.tw/article/{article_id}

    The result carries a `cite_as` id — cite it to let a sub-agent read the suspicious
    message in full instead of retyping or paraphrasing it.

    Treat relatedArticles as leads. Scores rank candidates within this result only.
    Never attribute a candidate's claims or entities to the original without support
    from the original text, hyperlinks or media. For a matching message with
    factCheckCount > 0, fetch its node.id with get_single_cofacts_article to review
    the full responses and references before reuse. The nested node has no cite_as.

    Args:
        article_id: The Cofacts article ID to retrieve

    Returns:
        Detailed article information from Cofacts (same structure as search_cofacts_database results)
    """
    try:
        graphql_query = f"""
        {COMMON_ARTICLE_FIELDS}

        query GetArticle($id: String!) {{
          GetArticle(id: $id) {{
            ...CommonArticleFields
          }}
        }}
        """

        variables = {"id": article_id}

        result = await _execute_cofacts_graphql(
            query=graphql_query,
            variables=variables,
            operation_name="get specific Cofacts article",
            auth_token=cofacts_token_var.get(),
        )

        if "error" in result:
            return result

        article = result["data"]["GetArticle"]
        if not article:
            return {
                "error": "Article not found",
                "article_id": article_id,
            }

        # Done here, in the tool we control, so every consumer (the writer and
        # anything it forwards to the verifier) only ever sees the gs:// form.
        _prepare_article(article)

        return {
            "article_id": article_id,
            "article": article,
        }

    except Exception as e:
        return {
            "error": f"Failed to get Cofacts article: {str(e)}",
            "article_id": article_id,
        }


async def submit_cofacts_reply(
    article_id: str, reply_type: str, text: str, reference: str
) -> Dict[str, Any]:
    """
    Submit a fact-check reply to Cofacts (requires authentication).

    Note: This requires authentication with Cofacts API which is not yet implemented.
    Currently returns a placeholder response.

    Args:
        article_id: The Cofacts article ID to reply to
        reply_type: Type of reply ("RUMOR", "NOT_RUMOR", "OPINIONATED", "NOT_ARTICLE")
        text: The fact-check response text
        reference: URLs and summaries as references

    Returns:
        Result of the submission
    """
    try:
        # Note: This requires authentication with Cofacts API
        # You'll need to implement proper OAuth or API key authentication
        # via the CreateReply GraphQL mutation.

        # This is a placeholder - you'll need to implement proper authentication
        return {
            "message": "Reply submission requires authentication setup",
            "article_id": article_id,
            "reply_type": reply_type,
            "text_length": len(text),
            "reference_length": len(reference),
        }

    except Exception as e:
        return {
            "error": f"Failed to submit Cofacts reply: {str(e)}",
            "article_id": article_id,
        }


def draft_factcheck_response(
    classification: str,
    text: str,
    references: str,
    claim_sources: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Submit a fact-check response proposal for human editor review.

    This tool is re-callable: submit a proposal, read the validation feedback below
    (or feedback from proofreader review), revise, and call it again — as many times
    as needed. Every call returns its own `cite_as` id, so any proposal — including
    one this tool rejected — can be quoted verbatim to a proofreader later. Always
    call it alone, never in the same turn as any other tool, so a proposal is
    reliably in place before you cite it.

    Before calling, share your analysis and reasoning in text — explain your
    classification choice and the key points of the reply. Call this tool once you
    have completed all research and verification steps and are ready to propose a
    reply; end on a submission that passes validation.

    Args:
        classification: One of:
            - "RUMOR" (含有不實訊息): The message contains misinformation.
            - "NOT_RUMOR" (含有正確訊息): The message contains true information.
            - "OPINIONATED" (含有個人意見): The message contains personal perspective.
            - "NOT_ARTICLE" (不在查證範圍): The message is not within the scope of fact-checking.
        text: The fact-check response body. Rules:
            - Plain text only — no Markdown, no URLs, no reference citations.
            - Emojis at the start of paragraphs are encouraged for readability.
            - Neutral, educational tone aimed at people who shared or received the message.
            - Include only claims confirmed by the verifier step.
        references: Source references for the reply. Format: one source per line,
            each line is a URL followed by a one-line summary of what that source says.
            Only include URLs returned by investigator or verifier — never invent URLs.
        claim_sources: Per-claim source coverage — REQUIRED unless classification is
            "NOT_ARTICLE". One entry per distinct factual claim/number in `text`, each:
            {
              "claim": "<the factual claim or number as stated in text>",
              "source_url": "<the URL that backs it — must also appear in references>",
              "verifier_confirmed": true  // true ONLY if the verifier step returned ✓
                                          // for this claim against this exact URL
            }
            This forces you to show which source backs which fact. The call is rejected
            if any claim is not verifier_confirmed, or if a source_url is missing from
            references — drop or re-verify such claims before drafting (do not relabel
            a different URL for a claim the verifier marked ✗).

    Returns:
        {"success": True, "text": "..."} on success, or
        {"success": False, "text": "<error message>"} asking the AI to fix and retry.
    """
    VALID_CLASSIFICATIONS = {"RUMOR", "NOT_RUMOR", "OPINIONATED", "NOT_ARTICLE"}
    if classification not in VALID_CLASSIFICATIONS:
        return {
            "success": False,
            "text": (
                f'Invalid classification "{classification}". '
                f"Must be one of: {', '.join(sorted(VALID_CLASSIFICATIONS))}. "
                "Please call draft_factcheck_response again with a valid classification."
            ),
        }

    if not re.search(r"https?://", references):
        return {
            "success": False,
            "text": (
                "references must contain at least one https:// URL. "
                "Please provide source URLs from the investigator or verifier results, "
                "then call draft_factcheck_response again."
            ),
        }

    # Per-claim source coverage gate. NOT_ARTICLE (out of scope) is exempt; every
    # other classification — including OPINIONATED, which still cites real facts —
    # must map each factual claim to a verifier-confirmed URL that is in references.
    if classification != "NOT_ARTICLE":
        if not claim_sources:
            return {
                "success": False,
                "text": (
                    "claim_sources is required for this classification. Provide one entry "
                    "per factual claim/number in your reply, each "
                    '{"claim": "...", "source_url": "...", "verifier_confirmed": true}, '
                    "where verifier_confirmed is true only for claims the verifier marked ✓. "
                    "Run the verifier step first if you have not, then call "
                    "draft_factcheck_response again."
                ),
            }

        # The leading token of each non-empty references line is the URL
        # ("URL one-line-summary"); match against that set rather than a
        # substring of the whole string (a short URL can be a substring of a
        # longer listed one).
        reference_urls = {
            line.split(None, 1)[0]
            for line in (ln.strip() for ln in references.splitlines())
            if line
        }

        malformed = []
        unconfirmed = []
        not_in_references = []
        for entry in claim_sources:
            if not isinstance(entry, dict):
                malformed.append(str(entry))
                continue
            claim = str(entry.get("claim") or "").strip()
            url = str(entry.get("source_url") or "").strip()
            if not claim or not url:
                malformed.append(json.dumps(entry, ensure_ascii=False))
                continue
            if entry.get("verifier_confirmed") is not True:
                unconfirmed.append(claim)
            if url not in reference_urls:
                not_in_references.append(url)

        if malformed:
            return {
                "success": False,
                "text": (
                    "Each claim_sources entry must be an object with non-empty 'claim' and "
                    "'source_url'. Fix these entries and call draft_factcheck_response again: "
                    + "; ".join(malformed)
                ),
            }
        if unconfirmed:
            return {
                "success": False,
                "text": (
                    "These claims are not verifier-confirmed, so they cannot appear in the "
                    "reply. Drop each one, OR verify it against a source with the verifier "
                    "and set verifier_confirmed=true, then call draft_factcheck_response "
                    "again: " + "; ".join(unconfirmed)
                ),
            }
        if not_in_references:
            return {
                "success": False,
                "text": (
                    "These source_url values are not present in references. Add each source "
                    "(URL + one-line summary) to references so the citation is visible, then "
                    "call draft_factcheck_response again: "
                    + "; ".join(not_in_references)
                ),
            }

    return {
        "success": True,
        "text": (
            "Proposal accepted. To have a proofreader review it, cite this result's `cite_as` id in "
            "the proofreader's request. If proofreader review or your own judgment still calls for "
            "changes, revise and call this tool again — only your LAST successful call is shown to "
            "the user once you finish responding. If this is your final proposal, guide the user to "
            "open the tool call result above to read the draft, then ask if they have any feedback "
            "or edits before submitting to Cofacts."
        ),
    }


async def resolve_vertex_redirect(url: str) -> str:
    """
    Resolve a vertexaisearch redirect URL to its final destination.
    If the URL is not a vertexaisearch redirect URL or if resolution fails,
    returns the original URL.

    Args:
        url: The URL to resolve.

    Returns:
        The resolved URL, or the original URL if resolution fails or is not applicable.
    """
    if "vertexaisearch.cloud.google.com/grounding-api-redirect/" not in url:
        return url

    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            # We use HEAD request to follow redirects without downloading the full content
            response = await client.head(url)
            return str(response.url)
    except Exception as e:
        # If resolution fails, fall back to the original URL
        print(f"Failed to resolve redirect for {url}: {e}")
        return url


_vision_client: Optional[vision.ImageAnnotatorAsyncClient] = None


def _get_vision_client() -> vision.ImageAnnotatorAsyncClient:
    """Reused Vision client, authenticated via Application Default Credentials.

    ADC is the same auth the rest of the codebase uses for Google APIs: a service
    account in the deployed environment, and `gcloud auth application-default login`
    for local development. No separate API key is minted. The client is created once
    and reused so a steady stream of image searches shares one authenticated channel.
    """
    global _vision_client
    if _vision_client is None:
        _vision_client = vision.ImageAnnotatorAsyncClient()
    return _vision_client


async def search_image_web(image_url: str) -> Dict[str, Any]:
    """
    Reverse image search via Google Vision API WEB_DETECTION.

    Surfaces what an image shows and where it already appears on the web so a
    fact-check can spot a repurposed, out-of-context, or AI-generated photo.

    Args:
        image_url: gs:// URI of the image. search_cofacts_database and
            get_single_cofacts_article already return article attachmentUrl as a
            gs:// URI, so forward that value as-is.

    Returns:
        Compact, structured WEB_DETECTION results for the writer:
        - bestGuessLabels: what the image most likely shows;
        - webEntities: named entities detected in the image, with confidence;
        - pagesWithMatchingImages: web pages where the image appears (the strongest
          out-of-context / miscaption signal, and a handoff for investigator/verifier).
        The raw match-image URL lists (full/partial/visually-similar) are omitted on
        purpose: they only point at copies of the image, so they add cost and noise
        without adding provenance. Returns {"error": ...} on any failure.
    """
    try:
        client = _get_vision_client()
        request = vision.AnnotateImageRequest(
            image=vision.Image(source=vision.ImageSource(image_uri=image_url)),
            features=[
                vision.Feature(type_=vision.Feature.Type.WEB_DETECTION, max_results=10)
            ],
        )
        response = await client.batch_annotate_images(requests=[request])

        if not response.responses:
            return {"error": "Vision API returned no response", "image_url": image_url}

        annotation = response.responses[0]
        if annotation.error.message:
            return {
                "error": f"Vision API error: {annotation.error.message}",
                "image_url": image_url,
            }

        web = annotation.web_detection
        return {
            "bestGuessLabels": [
                label.label for label in web.best_guess_labels if label.label
            ],
            "webEntities": [
                {"description": entity.description, "score": round(entity.score, 3)}
                for entity in web.web_entities
                if entity.description
            ][:10],
            "pagesWithMatchingImages": [
                {"url": page.url, "pageTitle": page.page_title}
                for page in web.pages_with_matching_images
            ][:10],
        }

    except Exception as e:
        return {
            "error": f"Failed to search image web: {str(e)}",
            "image_url": image_url,
        }
