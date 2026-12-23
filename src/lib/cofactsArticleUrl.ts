// `\b` also lets subdomains through (dev.cofacts.tw, en.cofacts.ai), which serve
// the same article pages.
const COFACTS_ARTICLE_URL = /\bcofacts\.(?:tw|ai)\/article\/[\w-]+/i

/**
 * Whether `text` has the link of a message on Cofacts, which is what the AI needs
 * to start from. `origin` is this deployment's own: its /article/:id pages count
 * too, since a PR preview is not on a cofacts domain.
 */
export function hasCofactsArticleUrl(text: string, origin: string): boolean {
  return COFACTS_ARTICLE_URL.test(text) || text.includes(`${origin}/article/`)
}
