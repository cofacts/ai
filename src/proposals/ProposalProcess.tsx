/**
 * [提案] 使用者研究（2026-12）第 4 項：AI 過程只顯示中文階段摘要，各階段明確分隔。
 *
 * Today each agent message shows the writer's long running text and English tool names
 * (`investigator`, `proofreader_kmt`…), and checkers skip it. Here one turn's process is one
 * block, always open (the stages are short enough): each stage is one row with its state, one
 * sentence on what the AI did, and buttons for what can be looked at (the sources, each agent),
 * which open the full output in the right drawer. The AI's closing message and the draft button
 * stay outside the block.
 *
 * Fake data only. To make it real, stages come from the turn's tool calls (see
 * `STAGE_OF_TOOL`), and each stage's sentence from the writer's text between them.
 */
import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { MaterialSymbol } from '@/components/icons/material-symbols'
import styles from '@/components/ChatArea.module.css'
import { Button } from '@/components/ui/button'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { cn } from '@/lib/utils'

/** How the writer's tools map to the stages shown here. */
export const STAGE_OF_TOOL: Record<string, string> = {
  get_single_cofacts_article: '讀取訊息',
  investigator: '找資料',
  verifier: '檢查來源',
  proofreader_kmt: '請代理人檢視',
  proofreader_dpp: '請代理人檢視',
  proofreader_tpp: '請代理人檢視',
  proofreader_minor_parties: '請代理人檢視',
  draft_factcheck_response: '撰寫草稿',
}

export type StageStatus = 'done' | 'active' | 'pending'

/** Something in a stage the user can open: the sources found, one agent's review… */
export interface StageAction {
  label: string
  toolCallId: string
  icon?: MaterialSymbol
  /** An agent's party, shown as a colored dot (`party-*` tokens) before the label. */
  party?: Party
}

export type Party = 'kmt' | 'dpp' | 'tpp' | 'minor'

/** Full class names, so Tailwind keeps them. */
const PARTY_DOT: Record<Party, string> = {
  kmt: 'bg-party-kmt',
  dpp: 'bg-party-dpp',
  tpp: 'bg-party-tpp',
  minor: 'bg-party-minor',
}

/** A source the AI found, listed on the stage. */
export interface StageSource {
  title: string
  url: string
}

export interface ProcessStage {
  id: string
  /** Chinese, short: 「找資料」「請 4 位代理人檢視」. */
  label: string
  status: StageStatus
  /** One sentence on what the AI did in this stage. */
  detail?: string
  /** Shown as buttons on the stage, once it has started. */
  actions?: Array<StageAction>
  /** The sources found in this stage, each listed as a link. */
  sources?: Array<StageSource>
  /** Marks a stage as a test feature (the agents). */
  beta?: boolean
}

/** The stage's state, as an icon plus screen-reader text (R1: not color alone). */
function StageMark({ status }: { status: StageStatus }) {
  if (status === 'done')
    return (
      <MaterialIcon
        name="check_circle"
        size={20}
        className="shrink-0 text-status-correct"
        aria-hidden="true"
      />
    )
  if (status === 'active')
    return (
      <span
        className={cn(styles.typing, 'flex w-[20px] shrink-0 justify-center')}
        aria-hidden="true"
      >
        <span />
        <span />
        <span />
      </span>
    )
  return (
    <span
      className="flex size-[20px] shrink-0 items-center justify-center"
      aria-hidden="true"
    >
      <span className="size-spacing-8 rounded-full border border-border-control" />
    </span>
  )
}

function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/**
 * The sources of a stage. Collapsed (default) they stay on one line and fade out at the right
 * edge when they don't fit; 「全部 N 筆」 on the next line wraps them to show all. The button only shows when
 * something is cut off.
 */
function SourceList({ sources }: { sources: Array<StageSource> }) {
  const listRef = useRef<HTMLUListElement>(null)
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [overflows, setOverflows] = useState(false)
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    const measure = () => {
      if (!open) setOverflows(el.scrollWidth > el.clientWidth + 1)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [open, sources])

  return (
    <div className="space-y-spacing-4">
      <ul
        ref={listRef}
        id={listId}
        className={cn(
          'flex min-w-0 gap-spacing-8',
          open ? 'flex-wrap' : 'overflow-hidden',
          !open &&
            overflows &&
            '[mask-image:linear-gradient(to_right,black_75%,transparent)]',
        )}
      >
        {sources.map((source) => (
          <li key={source.url} className="min-w-0 max-w-full shrink-0">
            {/* Small clickable card: hover darkens the outline (a11y.md). */}
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-w-0 items-center gap-spacing-4 rounded-full border border-border-subtle bg-surface-base px-spacing-12 py-spacing-4 text-type-ui-xs text-text-primary transition-colors hover:border-border-control"
            >
              <MaterialIcon
                name="language"
                size={16}
                className="shrink-0 text-text-tertiary"
                aria-hidden="true"
              />
              <span className="min-w-0 truncate">{source.title}</span>
              <span className="shrink-0 text-text-tertiary">
                {domainOf(source.url)}
              </span>
            </a>
          </li>
        ))}
      </ul>
      {(overflows || open) && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen(!open)}
          className="flex items-center gap-spacing-2 text-type-ui-xs text-text-link"
        >
          {open ? '收合' : `全部 ${sources.length} 筆`}
          <MaterialIcon
            name={open ? 'arrow_drop_up' : 'arrow_drop_down'}
            size={16}
            aria-hidden="true"
          />
        </button>
      )}
    </div>
  )
}

const STATUS_TEXT: Record<StageStatus, string> = {
  done: '完成',
  active: '進行中',
  pending: '尚未開始',
}

export function ProposalProcess({
  stages,
  onOpenTool,
}: {
  stages: Array<ProcessStage>
  onOpenTool?: (toolCallId: string) => void
}) {
  const titleId = useId()
  const active = stages.find((s) => s.status === 'active')
  const doneCount = stages.filter((s) => s.status === 'done').length
  const summary = active
    ? `${active.label}中…`
    : doneCount === stages.length
      ? `已完成 ${stages.length} 個階段`
      : `已完成 ${doneCount}／${stages.length} 個階段`

  return (
    <section
      aria-labelledby={titleId}
      className="w-full rounded-radius-10 border border-border-subtle bg-surface-raised"
    >
      <div className="flex items-center gap-spacing-8 p-spacing-12">
        <MaterialIcon
          name="smart_toy"
          size={20}
          className="shrink-0 text-text-tertiary"
          aria-hidden="true"
        />
        <h2 id={titleId} className="text-type-heading-xs text-text-primary">
          AI 查核過程
        </h2>
        <span
          className="min-w-0 truncate text-type-ui-xs text-text-secondary"
          aria-live="polite"
        >
          {summary}
        </span>
      </div>

      {/* One row per stage, divided by lines. */}
      <ol className="border-t border-border-subtle">
        {stages.map((stage, i) => {
          const started = stage.status !== 'pending'
          return (
            <li
              key={stage.id}
              className={cn(
                'flex gap-spacing-8 p-spacing-12',
                i > 0 && 'border-t border-border-subtle',
              )}
            >
              <StageMark status={stage.status} />
              <div className="min-w-0 flex-1 space-y-spacing-8">
                {/* min-h matches the 20px state icon, so the label centres on it. */}
                <div className="flex min-h-[20px] flex-wrap items-center gap-spacing-8">
                  <h3
                    className={cn(
                      'text-type-ui-s-bold',
                      started ? 'text-text-primary' : 'text-text-tertiary',
                    )}
                  >
                    {stage.label}
                    <span className="sr-only">
                      ：{STATUS_TEXT[stage.status]}
                    </span>
                  </h3>
                  {stage.beta && (
                    <span className="rounded-radius-5 bg-surface-accent-subtle px-spacing-4 py-spacing-2 text-type-ui-xs text-text-on-accent">
                      此為測試功能
                    </span>
                  )}
                </div>
                {stage.detail && (
                  <p className="text-type-caption text-text-secondary">
                    {stage.detail}
                  </p>
                )}
                {started && stage.sources && stage.sources.length > 0 && (
                  <SourceList sources={stage.sources} />
                )}
                {started && stage.actions && stage.actions.length > 0 && (
                  <div className="flex flex-wrap gap-spacing-8">
                    {stage.actions.map((action) =>
                      action.party ? (
                        <Button
                          key={action.toolCallId}
                          variant="outline"
                          size="sm"
                          onClick={() => onOpenTool?.(action.toolCallId)}
                        >
                          {/* Decorative: the label names the party. */}
                          <span
                            aria-hidden="true"
                            className={cn(
                              'size-spacing-12 shrink-0 rounded-full',
                              PARTY_DOT[action.party],
                            )}
                          />
                          {action.label}
                        </Button>
                      ) : (
                        <Button
                          key={action.toolCallId}
                          variant="outline"
                          size="sm"
                          iconStart={action.icon}
                          onClick={() => onOpenTool?.(action.toolCallId)}
                        >
                          {action.label}
                        </Button>
                      ),
                    )}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
