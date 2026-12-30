/**
 * [提案] 使用者研究（2026-12）第 4 項，依 12/23 會議調整：AI 過程改成中文與工具項目混排。
 *
 * - 沒有「AI 查核過程」外框與表頭：writer 每一輪的中文輸出照常是一段文字，中間穿插可點的工具項目。
 * - 工具項目的標題是一句描述（方案 B：呼叫工具前，由 writer 先寫出「為什麼要做這一步」），
 *   下方一句結果摘要。資料來源與「查看完整結果」（開右側 side panel）直接顯示，不收合；
 *   交辦給查核員的完整指令收在標題的展開裡。標題不需要事後更新。
 * - 英文 thinking 一閃即過：AI 還在跑時只顯示最新一句；跑完全部收起，只留一個中文按鈕可展開。
 * - 4 位代理人各自一列、各自一句摘要（不做合併摘要），標「此為測試功能」。
 *
 * Fake data only; every sentence in the fixtures is a placeholder. To make it real (Johnson):
 * - 標題 ← writer 呼叫工具前產生的理由（方案 B，需改 prompt）。
 * - 摘要 ← 各工具的 output 摘一句；verifier 有時中文有時英文。
 * - 交辦內容 ← writer 給 investigator／verifier 的 input（原文照放）。
 * - thinking ← writer 每輪的英文文字；中文文字 ← 該輪真正的輸出。
 */
import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { MaterialSymbol } from '@/components/icons/material-symbols'
import styles from '@/components/ChatArea.module.css'
import { Button } from '@/components/ui/button'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { cn } from '@/lib/utils'

/** The writer's tools today, for reference when wiring this up. */
export const CURRENT_TOOLS = [
  'get_single_cofacts_article',
  'investigator',
  'verifier',
  'proofreader_kmt',
  'proofreader_dpp',
  'proofreader_tpp',
  'proofreader_minor_parties',
] as const

export type ToolStatus = 'done' | 'active'

export type Party = 'kmt' | 'dpp' | 'tpp' | 'minor'

/** Full class names, so Tailwind keeps them. */
const PARTY_DOT: Record<Party, string> = {
  kmt: 'bg-party-kmt',
  dpp: 'bg-party-dpp',
  tpp: 'bg-party-tpp',
  minor: 'bg-party-minor',
}

/** A source the AI found, listed in the tool's details. */
export interface ToolSource {
  title: string
  url: string
}

/** One agent's review, shown as its own row with its own summary. */
export interface AgentReview {
  party: Party
  /** 「國民黨支持者觀點」…（措辭待團隊決定）. */
  label: string
  status: ToolStatus
  /** One sentence from this agent's output. */
  summary?: string
  toolCallId: string
}

/** The writer's Chinese output for one turn, shown as plain text between the tools. */
export interface ProcessText {
  kind: 'text'
  id: string
  text: string
}

/** One tool call. */
export interface ProcessTool {
  kind: 'tool'
  id: string
  status: ToolStatus
  icon?: MaterialSymbol
  /** 方案 B: why the writer calls this tool, written before the call. */
  title: string
  /** One sentence on the result, once done: 「4 筆都有來源支持」. */
  summary?: string
  /** What the writer handed to the sub-agent, as is. In the details. */
  instruction?: string
  sources?: Array<ToolSource>
  /** Opens the full input／output in the side panel. */
  toolCallId?: string
  agents?: Array<AgentReview>
  /** Marks a test feature (the agents). */
  beta?: boolean
}

export type ProcessItem = ProcessText | ProcessTool

/** The tool's state, as an icon (R1: the summary text says it too). */
function StatusMark({ status }: { status: ToolStatus }) {
  if (status === 'done')
    return (
      <MaterialIcon
        name="check_circle"
        size={20}
        className="shrink-0 text-status-correct"
        aria-hidden="true"
      />
    )
  return <Typing />
}

function Typing({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        styles.typing,
        'flex h-[20px] w-[20px] shrink-0 items-center justify-center',
        className,
      )}
      aria-hidden="true"
    >
      <span />
      <span />
      <span />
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
 * The sources of a tool. Collapsed they stay on one line and fade out at the right edge when
 * they don't fit; 「全部 N 筆」 wraps them to show all. The button only shows when something is cut off.
 */
function SourceList({ sources }: { sources: Array<ToolSource> }) {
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

function BetaTag() {
  return (
    <span className="shrink-0 rounded-radius-5 bg-surface-accent-subtle px-spacing-4 py-spacing-2 text-type-ui-xs text-text-on-accent">
      此為測試功能
    </span>
  )
}

function AgentRows({
  agents,
  onOpenTool,
}: {
  agents: Array<AgentReview>
  onOpenTool?: (toolCallId: string) => void
}) {
  return (
    <ul className="space-y-spacing-8">
      {agents.map((agent) => (
        <li key={agent.toolCallId} className="flex items-start gap-spacing-8">
          {/* Decorative: the label names the party. */}
          <span
            aria-hidden="true"
            className={cn(
              'mt-[5px] size-spacing-12 shrink-0 rounded-full',
              PARTY_DOT[agent.party],
            )}
          />
          <div className="min-w-0 flex-1">
            <p className="text-type-ui-xs-bold text-text-primary">
              {agent.label}
            </p>
            {agent.status === 'done' ? (
              <p className="text-type-caption text-text-secondary">
                {agent.summary}
              </p>
            ) : (
              <p className="flex items-center gap-spacing-4 text-type-caption text-text-tertiary">
                <Typing className="w-auto" />
                檢視中
              </p>
            )}
          </div>
          {agent.status === 'done' && (
            <Button
              variant="outline"
              size="sm"
              aria-label={`查看${agent.label}的完整意見`}
              onClick={() => onOpenTool?.(agent.toolCallId)}
            >
              查看
            </Button>
          )}
        </li>
      ))}
    </ul>
  )
}

function ToolItem({
  tool,
  onOpenTool,
}: {
  tool: ProcessTool
  onOpenTool?: (toolCallId: string) => void
}) {
  const detailsId = useId()
  const [open, setOpen] = useState(false)
  const done = tool.status === 'done'
  // Only the instruction folds; sources and the full result stay visible (12/30).
  const hasDetails = !!tool.instruction
  const hasBody =
    !!tool.agents?.length ||
    (done && !!tool.sources?.length) ||
    (done && !!tool.toolCallId)

  const header = (
    <>
      <StatusMark status={tool.status} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-spacing-8">
          <span className="text-type-ui-s-bold text-text-primary">
            {tool.title}
          </span>
          {tool.beta && <BetaTag />}
        </span>
        {/* 12/30: the result is what people read, so 14px, set a little apart from the title. */}
        <span className="mt-spacing-4 block text-type-body-s text-text-secondary">
          {done ? tool.summary : '進行中…'}
        </span>
      </span>
    </>
  )

  return (
    <li className="rounded-radius-10 border border-border-subtle bg-surface-raised">
      {hasDetails ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen(!open)}
          className="flex w-full items-start gap-spacing-8 p-spacing-12 text-left"
        >
          {header}
          <MaterialIcon
            name={open ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}
            size={20}
            className="shrink-0 text-text-tertiary"
            aria-hidden="true"
          />
        </button>
      ) : (
        <div className="flex items-start gap-spacing-8 p-spacing-12">
          {header}
        </div>
      )}

      {hasDetails && open && (
        <div
          id={detailsId}
          className="space-y-spacing-4 px-spacing-12 pb-spacing-12 pl-[40px]"
        >
          <p className="text-type-ui-xs-bold text-text-secondary">交辦內容</p>
          <p className="whitespace-pre-line text-type-caption text-text-secondary">
            {tool.instruction}
          </p>
        </div>
      )}

      {hasBody && (
        <div className="space-y-spacing-12 px-spacing-12 pb-spacing-12 pl-[40px]">
          {tool.agents && tool.agents.length > 0 && (
            <AgentRows agents={tool.agents} onOpenTool={onOpenTool} />
          )}
          {done && tool.sources && tool.sources.length > 0 && (
            <SourceList sources={tool.sources} />
          )}
          {done && tool.toolCallId && (
            <Button
              variant="outline"
              size="sm"
              iconStart={tool.icon ?? 'side_navigation'}
              onClick={() => onOpenTool?.(tool.toolCallId!)}
            >
              查看完整結果
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

/** The English thinking, folded once the AI is done. A Chinese button says it can be opened. */
function ThinkingLog({ lines }: { lines: Array<string> }) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  return (
    <div className="space-y-spacing-8">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-spacing-4 text-type-ui-xs text-text-secondary hover:text-text-primary"
      >
        <MaterialIcon name="smart_toy" size={16} aria-hidden="true" />
        {open ? '收合 AI 思考過程' : 'AI 思考過程（英文）'}
        <MaterialIcon
          name={open ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}
          size={16}
          aria-hidden="true"
        />
      </button>
      {open && (
        <ol
          id={listId}
          lang="en"
          className="space-y-spacing-4 border-l-2 border-border-subtle pl-spacing-12 text-type-caption text-text-tertiary"
        >
          {lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function ProposalProcess({
  items,
  thinking = [],
  onOpenTool,
}: {
  items: Array<ProcessItem>
  /** The writer's English text, in order. Only the latest line shows while the AI is working. */
  thinking?: Array<string>
  onOpenTool?: (toolCallId: string) => void
}) {
  const running = items.some(
    (item) =>
      item.kind === 'tool' &&
      (item.status === 'active' ||
        item.agents?.some((a) => a.status === 'active')),
  )
  const latest = thinking.at(-1)

  // Consecutive tools sit in one list, text breaks the list.
  const groups: Array<ProcessText | Array<ProcessTool>> = []
  for (const item of items) {
    if (item.kind === 'text') groups.push(item)
    else {
      const last = groups.at(-1)
      if (Array.isArray(last)) last.push(item)
      else groups.push([item])
    }
  }

  return (
    <div className="w-full space-y-spacing-12">
      {!running && thinking.length > 0 && <ThinkingLog lines={thinking} />}

      {groups.map((group, i) =>
        Array.isArray(group) ? (
          <ul key={`tools-${i}`} className="space-y-spacing-8">
            {group.map((tool) => (
              <ToolItem key={tool.id} tool={tool} onOpenTool={onOpenTool} />
            ))}
          </ul>
        ) : (
          <p
            key={group.id}
            className="whitespace-pre-line text-type-body-m text-text-primary"
          >
            {group.text}
          </p>
        ),
      )}

      {/* 稍縱即逝：只顯示最新一句英文，讓人知道 AI 還在工作。螢幕閱讀器只聽到中文狀態。 */}
      {running && latest && (
        <p className="flex min-w-0 items-center gap-spacing-4 text-type-caption text-text-tertiary">
          <Typing />
          <span key={latest} lang="en" className="min-w-0 truncate">
            {latest}
          </span>
          <span className="sr-only" aria-live="polite">
            AI 處理中
          </span>
        </p>
      )}
    </div>
  )
}
