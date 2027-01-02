# Offline source ratings (Cofacts #170)

This directory contains data, not executable instructions. The Python code remains MIT;
the adapted source-list data in `zh_wikipedia.json` is distributed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Provenance and attribution

- Source: contributors to [Chinese Wikipedia's source-rating index](https://zh.wikipedia.org/w/index.php?oldid=96245747)
  (index revision 96245747, 2026-12-27 UTC), retrieved 2026-12-30.
- Each entry records the source subpage title and its own revision ID; the original
  text and contributor history are available via
  `https://zh.wikipedia.org/w/index.php?oldid=<revision>` and that page's history link.
  The source index enumerates the individual source subpages.
- Rating abbreviations are defined by [the infobox documentation](https://zh.wikipedia.org/w/index.php?oldid=92749733).
- Changes: converted infobox domain/path and rating fields to normalized JSON,
  dropped missing/unparseable records, recorded contextual indicators from
  headings/rating templates, and added short paraphrases for nine reviewed
  source subpages (bound to their exact revision IDs). Raw descriptions,
  redirects, executable text, external links and personal contributor data
  are not passed through to the writer. No endorsement by Wikimedia or Cofacts
  is implied by the ratings.
- 374 distinct source subpage links on the index resolved to 370 unique pages
  (redirect aliases/deduplication); 0 missing pages and 1 unmapped (no listed domain) page are
  recorded in the file. 396 valid infobox entries, 614 distinct domain/path
  rules (two conflicting equal-specificity rules), 112 contextual entries.
  This is a source-list snapshot, not a measurement of production coverage.
  Generic contextual entries are signalled, not automatically interpreted;
  the nine manually reviewed pages cover the high-impact examples from the
  October 20 meeting. New or changed topic notes need review.

License guidance: [Wikimedia Developer App Guidelines](https://foundation.wikimedia.org/wiki/Legal:Wikimedia_Developer_App_Guidelines).

## Updating the snapshot (manual, offline build)

Use the index revision to enumerate canonical source subpage titles from the href, not the translated title attribute. Fetch the public
MediaWiki API `action=query&prop=revisions&rvprop=ids|timestamp|content&rvslots=main&format=json&formatversion=2&redirects=1`
in sequential small batches, with a descriptive User-Agent and maxlag, following
[API etiquette](https://www.mediawiki.org/wiki/API:Etiquette). Combine
`query.pages` arrays into a JSON file. Store the raw export outside the repo;
the generated file contains the individual revision IDs for reproducibility.
Do not schedule automatic refreshes in the initial implementation.

From `adk/`:

```sh
python scripts/build_source_ratings.py /path/to/pages.json cofacts_ai/source_ratings/zh_wikipedia.json   --index-revision 96245747 --fetched-on 2026-12-30
```

Review changes in mappings, domain coverage, missing pages and contextual notes
before replacing the checked-in snapshot. An unknown or ambiguous source stays
unrated/conditional, not a negative rating. No runtime Wikimedia requests,
additional dependencies, new model calls, or paid jobs are required.
