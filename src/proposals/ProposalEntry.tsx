/**
 * [提案] 使用者研究（2026-12）第 5 項：入口說明清楚；貼上網址後先出現原始訊息卡片，再顯示 AI 結果。
 *
 * Checkers didn't know what to paste, and once the AI started they couldn't tell which message
 * it was checking. The welcome screen now says to paste a Cofacts message link and shows what one
 * looks like; the moment a link is pasted, the message itself (SuspiciousMessageCard, the
 * small message card) shows above the box, and it stays first in the chat after sending.
 *
 * Fake data only.
 */
import { useState } from 'react'
import { ChatInput } from '@/components/ChatInput'
import { SuspiciousMessageCard } from '@/components/SuspiciousMessageCard'
import { WelcomeHero } from '@/components/WelcomeHero'
import { MaterialIcon } from '@/components/icons/MaterialIcon'

/** The message a pasted link is recognised as (fake data). */
export interface PastedMessage {
  text: string
  articleType: string
  /** Replies it already has; 0 shows 待查核. */
  factCheckCount: number
  /** How many people reported it. */
  communityDemandCount: number
  /** The message on cofacts.tw. */
  href: string
}

/**
 * The message card: SuspiciousMessageCard (the small card of RightDrawer's similar messages),
 * full width. The whole card links to the message on cofacts.tw, in a new tab.
 */
function MessageCard({ message }: { message: PastedMessage }) {
  return <SuspiciousMessageCard {...message} className="w-full" />
}

export const EXAMPLE_URL = 'https://cofacts.tw/article/2zn1u8mdq7dp6'

/** A Cofacts message link anywhere in the text: cofacts.tw/article/<id>. */
const ARTICLE_LINK = /https?:\/\/(?:www\.)?cofacts\.tw\/article\/([\w-]+)/

/**
 * The landing screen. The line under the title says what to paste; under the box, what a link
 * looks like. The moment a Cofacts message link is in the box (pasted or typed), the message
 * card appears above it, so the user knows which message they're about to check before sending.
 * Fake data: any message link shows `article`.
 */
export function ProposalWelcome({
  onSend,
  article,
  note,
}: {
  onSend: (text: string, files: Array<File>) => void
  /** A line under the box, e.g. the 公開範圍 setting (item 8). */
  note?: React.ReactNode
  /** The message a pasted link is recognised as. */
  article: PastedMessage
}) {
  const [linked, setLinked] = useState(false)
  return (
    <WelcomeHero description="在 Cofacts 網站打開想查核的訊息，複製網址列的網址貼上即可。">
      <div className="space-y-spacing-12 text-left">
        {linked && (
          // Same side padding as ChatInput's wrapper, so the card lines up with the box.
          <section
            aria-label="你要查核的訊息"
            aria-live="polite"
            className="space-y-spacing-8 px-spacing-12 md:px-spacing-16"
          >
            <p className="flex items-center gap-spacing-4 text-type-ui-xs text-text-secondary">
              <MaterialIcon
                name="fact_check"
                size={16}
                className="text-text-tertiary"
                aria-hidden="true"
              />
              你要查核的是這則訊息
            </p>
            <MessageCard message={article} />
          </section>
        )}
        <ChatInput
          onSend={onSend}
          onValueChange={(value) => setLinked(ARTICLE_LINK.test(value))}
          placeholder="貼上 Cofacts 訊息網址"
          sessionId="proposal-welcome"
          hideDisclaimer
        />
        {!linked && (
          <p className="text-center text-type-caption text-text-secondary">
            網址長這樣：
            <span className="break-all font-mono text-text-primary">
              {EXAMPLE_URL}
            </span>
          </p>
        )}
        {note}
      </div>
    </WelcomeHero>
  )
}

/**
 * The message the AI is checking, first thing after the user's link: a short label, then the
 * same small message card as on the welcome screen.
 */
export function ProposalArticleContext({
  message,
}: {
  message: PastedMessage
}) {
  return (
    <section aria-label="正在查核的訊息" className="w-full space-y-spacing-8">
      <p className="flex items-center gap-spacing-4 text-type-ui-xs text-text-secondary">
        <MaterialIcon
          name="fact_check"
          size={16}
          className="text-text-tertiary"
          aria-hidden="true"
        />
        AI 正在查核這則訊息
      </p>
      <MessageCard message={message} />
    </section>
  )
}
