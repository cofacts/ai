import ReactMarkdown from 'react-markdown'
import remarkCjkFriendly from 'remark-cjk-friendly'
import remarkGfm from 'remark-gfm'

import { remarkTrimAutolinks } from '@/lib/remarkTrimAutolinks'

/**
 * Markdown written by the AI. Standard Markdown expects spaces between words, so on its own it
 * leaves the asterisks in 「這是**「不實訊息」**的說法」 and links the text after a URL.
 */
export function ChatMarkdown({ children }: { children: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkCjkFriendly, remarkTrimAutolinks]}
    >
      {children}
    </ReactMarkdown>
  )
}
