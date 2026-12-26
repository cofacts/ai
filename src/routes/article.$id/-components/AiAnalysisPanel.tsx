import { useId, useState } from 'react'

import type { AiReplyVote } from '../-related.functions'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

export type AiAnalysisVoting = {
  /** The vote given on this page load: 1 = 👍, -1 = 👎, 0 = none. */
  vote: AiReplyVote
  /** 👍 or 👎; pressing the chosen one again takes the vote back (0). */
  onVote: (vote: AiReplyVote) => void
  /** The comment asked for after a vote. */
  onComment: (comment: string) => void
  /** 「感謝你的回饋。」 or an error, read out politely. */
  statusMessage?: string | null
}

export type AiAnalysisPanelProps = {
  /** The anchor of the section (`ai-analysis`). */
  id: string
  /** rumors-api's AI reply. The page leaves the panel out when there is none. */
  text: string
  /** Where 「與 Cofacts AI 討論」 goes: the AI page with this message. */
  discussHref: string
  /** 👍 / 👎 (rumors-site VoteButtons). Left out when voting is off. */
  voting?: AiAnalysisVoting
  /** Folded when the message already has fact-check replies (rumors-site). */
  defaultExpanded?: boolean
  className?: string
}

const COMMENT_PROMPT: Record<1 | -1, string> = {
  1: '有什麼想補充的嗎？',
  [-1]: '為什麼覺得沒有幫助？',
}

/**
 * [Penpot Content/AIAnalysisPanel](https://design.penpot.app/?screen=workspace&team-id=1710bc7f-8249-8127-8007-d006475d6947&file-id=81f57451-85cc-819d-8008-71f291481dd2&page-id=86907e95-1cb8-8122-8008-4f4d51befa98&layout=layers&board-id=616271fc-5104-804e-8008-833d5dcf1bc2):
 * AI 自動分析, rumors-api's AI reply to the message (rumors-site AIReplySection).
 * It only shows the reply: there is no way to ask for one here.
 *
 * The heading is a disclosure button that folds the panel. 👍 / 👎 are
 * rumors-site's VoteButtons: after a vote, a popover asks for a comment.
 */
export function AiAnalysisPanel({
  id,
  text,
  discussHref,
  voting,
  defaultExpanded = true,
  className,
}: AiAnalysisPanelProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const headingId = `${id}-heading`
  const bodyId = `${id}-body`

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      // Clears the sticky site nav, plus the 本頁索引 row on mobile (ArticleSection).
      className={cn(
        // The page is still white (surface-base) where Penpot's is grey, so the
        // card gets an outline to read as one.
        'flex scroll-mt-[124px] flex-col gap-spacing-20 rounded-radius-10 border border-border-subtle bg-surface-base p-spacing-20 md:p-spacing-32 lg:scroll-mt-[88px]',
        className,
      )}
    >
      <h2 id={headingId} className="text-type-heading-xs text-text-primary">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((open) => !open)}
          className="flex w-full items-center justify-between gap-spacing-20 text-left"
        >
          AI 自動分析
          <MaterialIcon
            name={expanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}
            className="text-icon-default"
          />
        </button>
      </h2>

      <div
        id={bodyId}
        hidden={!expanded}
        className="flex flex-col gap-spacing-20 border-t border-border-strong pt-spacing-20"
      >
        <p className="flex gap-spacing-4 text-type-body-s text-status-outofscope">
          <MaterialIcon name="error" className="mt-[2px]" />
          以下是 AI
          初步分析此訊息的結果，希望能在有人查核之前，先帶給您一些想法。
        </p>

        <p className="text-type-body-m whitespace-pre-line text-text-secondary [overflow-wrap:anywhere]">
          {text}
        </p>

        <div className="flex flex-wrap items-center gap-spacing-8">
          {/* Goes to another page, so a link styled as Penpot's Medium button. Penpot
              gives this one the light accent (surface-accent-subtle), lighter
              than 我要回應此訊息's primary. */}
          <a
            href={discussHref}
            className={cn(
              buttonVariants({ size: 'md' }),
              'bg-surface-accent-subtle hover:bg-surface-accent active:bg-surface-accent-pressed',
            )}
          >
            與 Cofacts AI 討論
          </a>
          {voting && <VoteButtons {...voting} />}
        </div>
      </div>
    </section>
  )
}

function VoteButtons({
  vote,
  onVote,
  onComment,
  statusMessage,
}: AiAnalysisVoting) {
  const [commentOpen, setCommentOpen] = useState(false)
  const [comment, setComment] = useState('')
  const commentId = useId()

  const choose = (value: 1 | -1) => {
    const next = vote === value ? 0 : value
    onVote(next)
    setComment('')
    setCommentOpen(next !== 0)
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!comment.trim()) return
    onComment(comment.trim())
    setCommentOpen(false)
    setComment('')
  }

  return (
    <>
      <Popover
        open={commentOpen}
        // Opening is choose()'s job; Esc, a click outside or the chosen
        // button again close it.
        onOpenChange={(open) => {
          if (!open) setCommentOpen(false)
        }}
      >
        <div
          role="group"
          aria-label="這則 AI 分析有幫助嗎？"
          className="flex gap-spacing-8"
        >
          {([1, -1] as const).map((value) => {
            const pressed = vote === value
            return (
              <PopoverTrigger
                key={value}
                aria-label={value === 1 ? '有幫助' : '沒幫助'}
                aria-pressed={pressed}
                onClick={() => choose(value)}
                // Penpot Base/Button Outline, Icon = Only. Chosen: the icon turns
                // brand yellow with a border-strong outline and aria-pressed (R2).
                className={cn(
                  buttonVariants({
                    variant: 'outline',
                    size: 'md',
                    iconOnly: true,
                  }),
                  pressed
                    ? 'border-border-strong text-icon-brand'
                    : 'text-icon-default',
                )}
              >
                <MaterialIcon
                  name={value === 1 ? 'thumb_up' : 'thumb_down'}
                  filled
                />
              </PopoverTrigger>
            )
          })}
        </div>
        <PopoverContent align="start">
          <form onSubmit={submit} className="flex flex-col gap-spacing-12">
            <label
              htmlFor={commentId}
              className="text-type-ui-m-bold text-text-primary"
            >
              {vote !== 0 && COMMENT_PROMPT[vote]}
            </label>
            <Textarea
              id={commentId}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
            <Button type="submit" size="sm" disabled={!comment.trim()}>
              送出
            </Button>
          </form>
        </PopoverContent>
      </Popover>
      <p role="status" className="text-type-body-s text-text-secondary">
        {statusMessage}
      </p>
    </>
  )
}
