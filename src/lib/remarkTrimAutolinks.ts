import { splitLinks } from './linkify'

type Position = { start: { offset?: number }; end: { offset?: number } }
type MdastNode = {
  type: string
  url?: string
  value?: string
  position?: Position
  children?: Array<MdastNode>
}

/** The nodes for a bare URL that remark-gfm linked, or null when `node` isn't one. */
function splitAutolink(node: MdastNode): Array<MdastNode> | null {
  const [child, ...others] = node.children ?? []
  const text = others.length
    ? undefined
    : (child as MdastNode | undefined)?.value
  if (node.type !== 'link' || !node.url || !text) return null
  // `www.x.org` is linked to `http://www.x.org`.
  if (!/^https?:/.test(node.url) || !node.url.endsWith(text)) return null
  // `[https://x.org](https://x.org)` and `<https://x.org>` are longer in the source than the
  // text they show. Whoever wrote those has already said where the URL ends.
  // remark-gfm gives no position to a `www.` link it finds after punctuation such as 「：」.
  const start = node.position?.start.offset
  const end = node.position?.end.offset
  if (start !== undefined && end !== undefined && end - start !== text.length) {
    return null
  }

  const implied = node.url.length - text.length
  return splitLinks(node.url).map(({ type, value }, index) => {
    const shown = index === 0 ? value.slice(implied) : value
    const label = { type: 'text', value: shown }
    return type === 'link'
      ? { type: 'link', url: value, children: [label] }
      : label
  })
}

/**
 * remark-gfm ends a bare URL only at whitespace, so 「見https://x.org，謝謝」 links to a page that
 * doesn't exist. This ends it where `splitLinks` does. Use it after remark-gfm.
 */
export function remarkTrimAutolinks() {
  const visit = (node: MdastNode) => {
    node.children = node.children?.flatMap((child) => {
      const parts = splitAutolink(child)
      if (parts) return parts
      visit(child)
      return [child]
    })
  }
  return visit
}
