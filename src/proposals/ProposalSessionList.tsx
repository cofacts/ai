/**
 * [提案] 使用者研究（2026-12）第 7 項：查核紀錄好找回。
 *
 * Checkers found past checks by the message's topic, but the list showed AI-made titles and
 * mixed sent and unsent checks. Here each check is titled with the message's own title (cut to
 * one line; for an image, video or audio message, or one that is only a link, the topic the AI
 * summarised), the kind's icon and the date sit on the second line (12/23: the first line is
 * all text), an unsent
 * check says 還沒送出, and a search box filters by title.
 *
 * Same frame as Sidebar (256px, 新查核任務, 查核紀錄), fake data only; it doesn't navigate.
 */
import { useId, useState } from 'react'
import type { MaterialSymbol } from '@/components/icons/material-symbols'
import { Input } from '@/components/ui/input'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { cn } from '@/lib/utils'

export type MessageKind = 'image' | 'video' | 'audio' | 'link'

const KINDS: Record<MessageKind, { icon: MaterialSymbol; label: string }> = {
  image: { icon: 'image', label: '圖片訊息' },
  video: { icon: 'videocam', label: '影片訊息' },
  audio: { icon: 'graphic_eq', label: '語音訊息' },
  link: { icon: 'link', label: '只有網址的訊息' },
}

export interface ProposalSession {
  id: string
  /** The message's own title; for an image- or link-only message, the AI's summary of its topic. */
  title: string
  /** The title is the AI's summary, not the message's own words. */
  titleFromAi?: boolean
  /**
   * What the message is, when it isn't plain text: Cofacts' IMAGE, VIDEO and AUDIO messages, and
   * a text message that is only a link.
   */
  kind?: MessageKind
  /** Shown on the second line, e.g. 「12月18日」. */
  dateLabel: string
  /** The reply was sent to Cofacts. */
  sent: boolean
}

function SessionItem({
  session,
  active,
}: {
  session: ProposalSession
  active: boolean
}) {
  return (
    <a
      href="#"
      onClick={(e) => e.preventDefault()}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex flex-col gap-spacing-4 rounded-radius-10 p-spacing-12 transition-colors',
        active
          ? 'bg-surface-accent-subtle text-text-on-accent'
          : 'text-text-secondary hover:bg-surface-raised',
      )}
    >
      {/* 12/23: the first line is all text; the type icon moves to the second line. */}
      <span
        className={cn(
          'min-w-0 truncate text-type-body-s',
          !active && 'text-text-primary',
        )}
      >
        {session.title}
      </span>
      <span className="flex min-w-0 items-center gap-spacing-8 text-type-ui-xs">
        {session.kind && (
          <span title={KINDS[session.kind].label} className="flex shrink-0">
            <MaterialIcon
              name={KINDS[session.kind].icon}
              size={16}
              className={cn(!active && 'text-text-tertiary')}
              aria-hidden="true"
            />
            <span className="sr-only">{KINDS[session.kind].label}：</span>
          </span>
        )}
        <span className={cn(!active && 'text-text-secondary')}>
          {session.dateLabel}
        </span>
        {!session.sent && (
          // Same look as SuspiciousMessageCard's 待查核.
          <span className="ml-auto shrink-0 rounded-radius-5 bg-surface-selected px-spacing-8 py-spacing-2 text-text-secondary">
            還沒送出
          </span>
        )}
      </span>
    </a>
  )
}

export function ProposalSessionList({
  sessions,
  activeId,
  initialQuery = '',
  footer,
}: {
  sessions: Array<ProposalSession>
  activeId?: string
  /** The bottom of the list, e.g. the 公開範圍 setting (item 8). */
  footer?: React.ReactNode
  /** For stories. */
  initialQuery?: string
}) {
  const [query, setQuery] = useState(initialQuery)
  const searchId = useId()
  const headingId = useId()
  const q = query.trim().toLowerCase()
  const shown = q
    ? sessions.filter((s) => s.title.toLowerCase().includes(q))
    : sessions

  return (
    <aside className="flex w-[256px] shrink-0 flex-col border-r border-border-subtle bg-surface-base">
      <div className="p-spacing-16">
        <a
          href="#"
          onClick={(e) => e.preventDefault()}
          className="flex w-full items-center justify-center gap-spacing-8 rounded-radius-10 border border-border-accent bg-surface-base px-spacing-16 py-[10px] text-text-primary transition-colors hover:bg-surface-accent-subtle hover:text-text-on-accent"
        >
          <MaterialIcon name="add" size={24} aria-hidden="true" />
          <span>新查核任務</span>
        </a>
      </div>

      <nav aria-labelledby={headingId} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-spacing-8 px-spacing-16 pb-spacing-8">
          <div className="flex items-center gap-spacing-8">
            <h2
              id={headingId}
              className="text-type-ui-xs-bold text-text-tertiary"
            >
              查核紀錄
            </h2>
          </div>
          <div className="relative">
            <MaterialIcon
              name="search"
              size={20}
              className="pointer-events-none absolute left-spacing-8 top-1/2 -translate-y-1/2 text-text-tertiary"
              aria-hidden="true"
            />
            <label htmlFor={searchId} className="sr-only">
              搜尋查核紀錄
            </label>
            <Input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋訊息主題"
              className="pl-[34px]"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-spacing-8 pb-spacing-16">
          {shown.length === 0 ? (
            <p
              role="status"
              className="px-spacing-12 py-spacing-16 text-center text-type-body-s text-text-secondary"
            >
              找不到符合「{query.trim()}」的查核紀錄
            </p>
          ) : (
            <ul className="space-y-spacing-4">
              {shown.map((session) => (
                <li key={session.id}>
                  <SessionItem
                    session={session}
                    active={session.id === activeId}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </nav>

      {footer && (
        <div className="border-t border-border-subtle bg-surface-raised p-spacing-8">
          {footer}
        </div>
      )}
    </aside>
  )
}
