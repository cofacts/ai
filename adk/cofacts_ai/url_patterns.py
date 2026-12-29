"""URL boundaries shared by article filtering and page extraction."""

# Chinese prose can follow a URL without a space. Full-width parentheses
# can belong to the URL, so the extractor handles them by balancing pairs.
CJK_URL_STOP = "，。、！？；：〜～…—「」『』〈〉《》【】"
