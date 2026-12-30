/**
 * [提案] 使用者研究（2026-12）第 1–3 項：草稿分層、佐證逐條核對、同畫面送出。
 *
 * A design proposal built on PR #195, with fake data only: it does not read the chat, store
 * edits or call Cofacts. The fields keep #195's editing style (always-editable text fields), with
 * no edit marks, only the draft's version number. The draft is split into conclusion, details
 * and reading tips instead of #195's one text field; turning that into real data needs the
 * writer's output structure changed (talk with Johnson). Engineers replace this with the real
 * panel.
 */
import { useEffect, useId, useRef, useState } from 'react'
import type { ReplyCategory } from '@/lib/factCheckDraft'
import { ClassificationPicker } from '@/components/FactCheckDraftPanel'
import { SubmitReplyFooter } from '@/components/SubmitReplyFooter'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { cn } from '@/lib/utils'

// ── Fake data shape ──────────────────────────────────────────────

/** Official and original sources come first; the UI only shows the type, it doesn't judge it. */
export type SourceType = 'official' | 'original' | 'news' | 'blog'

export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  official: '官方',
  original: '原始資料',
  news: '新聞',
  blog: '部落格',
}

const SOURCE_TYPE_ORDER: Array<SourceType> = [
  'official',
  'original',
  'news',
  'blog',
]

export interface ProposalEvidence {
  id: string
  title: string
  url: string
  type: SourceType
  /** One sentence on what this source says, so it can be checked on its own. */
  summary: string
}

export interface ProposalDraft {
  /** The draft's version: the AI's Nth proposal in this chat. */
  version: number
  classification: ReplyCategory
  /** 查核草稿: the short reply, always shown first. */
  conclusion: string
  /** 補充說明, folded by default. */
  details: string
  evidence: Array<ProposalEvidence>
  /** 判讀提示: how a reader can judge similar messages. Shown at the bottom, not editable. */
  readingTips: string
}

function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function sortEvidence(list: Array<ProposalEvidence>) {
  return [...list].sort(
    (a, b) =>
      SOURCE_TYPE_ORDER.indexOf(a.type) - SOURCE_TYPE_ORDER.indexOf(b.type),
  )
}

// ── Pieces ───────────────────────────────────────────────────────

/**
 * One group of the draft: a white card with a level-1 heading (ui-m bold, text-primary) and an
 * optional item on the right. Field labels inside are level 2 (caption, text-tertiary). Three
 * groups (查核草稿, 佐證資料, 判讀提示) sit on the grey drawer, so the draft reads in blocks.
 */
function Group({
  headingId,
  title,
  icon,
  extra,
  children,
}: {
  headingId: string
  title: React.ReactNode
  icon?: React.ComponentProps<typeof MaterialIcon>['name']
  extra?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-spacing-12 rounded-radius-10 border border-border-subtle bg-surface-base p-spacing-16"
    >
      <div className="flex items-center gap-spacing-8">
        {icon && (
          <MaterialIcon
            name={icon}
            size={20}
            className="text-text-tertiary"
            aria-hidden="true"
          />
        )}
        <h2 id={headingId} className="text-type-heading-xs text-text-primary">
          {title}
        </h2>
        <div className="ml-auto flex items-center gap-spacing-8">{extra}</div>
      </div>
      {children}
    </section>
  )
}

/**
 * Borderless grey icon button, the same look as FactCheckDraftPanel's CopyButton: text-tertiary,
 * darker on hover, no fill or outline. The icon is 20px (Penpot's icon size) so it weighs the same
 * as the 16px checkbox and 14px text on the left of the row. A 28px box keeps the hit area.
 * Not in Penpot yet.
 */
const ICON_BUTTON =
  'flex size-[28px] shrink-0 items-center justify-center text-text-tertiary transition-colors hover:text-text-secondary'

/** A source as the drawer holds it: the AI's, or one the user added (`type: 'custom'`). */
interface EvidenceLine {
  id: string
  type: SourceType | 'custom'
  /** One sentence on what the source says; none for the user's own. */
  summary?: string
  /** The line as it will be submitted; the user may rewrite it. */
  text: string
}

function firstUrl(text: string) {
  return /https?:\/\/\S+/.exec(text)?.[0] ?? null
}

/**
 * One source, as one editable line of the references that will be submitted (default: the
 * title, then the link). 熟手 rewrite it in their own format. The top row holds the 已核對
 * toggle, the type, the domain, and on the right the open-link and remove buttons. The type
 * label is new (not in Penpot): official and original sources use the light-yellow pair
 * (`surface-accent-subtle` + `text-on-accent`, yellow as a background only, R2); news, blogs
 * and the user's own are plain text.
 */
function EvidenceItem({
  index,
  line,
  checked,
  onCheckedChange,
  onChange,
  onRemove,
  showError,
}: {
  index: number
  line: EvidenceLine
  checked: boolean
  /** 下一步 was pressed with this source unchecked. */
  showError: boolean
  onCheckedChange: (checked: boolean) => void
  onChange: (text: string) => void
  onRemove: () => void
}) {
  const fieldId = useId()
  const errorId = useId()
  const invalid = showError && !checked
  const url = firstUrl(line.text)
  const primary = line.type === 'official' || line.type === 'original'
  const name = `第 ${index + 1} 則佐證`
  return (
    <li className="space-y-spacing-8">
      <div className="flex items-center gap-spacing-8 text-type-ui-s">
        {/* The system Checkbox (ui/checkbox), named for its source. */}
        <Checkbox
          id={`check-${line.id}`}
          aria-label={`${name}：已核對`}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          checked={checked}
          onCheckedChange={onCheckedChange}
        />
        <span
          className={cn(
            primary
              ? 'rounded-radius-5 bg-surface-accent-subtle px-spacing-4 py-spacing-2 text-text-on-accent'
              : 'text-text-secondary',
          )}
        >
          {line.type === 'custom' ? '自行新增' : SOURCE_TYPE_LABELS[line.type]}
        </span>
        {url && (
          <span className="min-w-0 truncate text-text-tertiary">
            {domainOf(url)}
          </span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-spacing-4">
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`開啟${name}的連結`}
              title="開啟連結"
              className={ICON_BUTTON}
            >
              <MaterialIcon name="open_in_new" size={20} aria-hidden="true" />
            </a>
          )}
          <button
            type="button"
            aria-label={`刪除${name}`}
            title="刪除"
            onClick={onRemove}
            className={ICON_BUTTON}
          >
            <MaterialIcon name="delete" size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
      {line.summary && (
        <p className="text-type-caption text-text-secondary">{line.summary}</p>
      )}
      {invalid && (
        <p id={errorId} className="text-type-caption text-status-incorrect">
          尚未核對這則佐證
        </p>
      )}
      <label htmlFor={fieldId} className="sr-only">
        {name}的內容
      </label>
      <Textarea
        id={fieldId}
        value={line.text}
        onChange={(e) => onChange(e.target.value)}
        placeholder={line.type === 'custom' ? '說明\nhttps://' : undefined}
        className="min-h-[4rem] w-full bg-surface-base"
        autoFocus={line.type === 'custom' && !line.text}
      />
    </li>
  )
}

// ── The panel ────────────────────────────────────────────────────

/**
 * [提案] The draft drawer for items 1–3, in clear groups: a header line (classification, version),
 * then three cards — 查核草稿 (with the read-only 補充說明 folded inside), 佐證資料 (one
 * editable line per source, to check, rewrite, remove or add), 判讀提示 (read only) — and
 * a 下一步 button. Step 2, in the same drawer, previews only what goes to Cofacts, with the check
 * and 送出 (SubmitReplyFooter) and 返回編輯. 下一步 won't move on while a source is unchecked:
 * it shows an error and takes the user to the first unchecked one.
 */
export function ProposalDraftPanel({
  draft,
  userName = 'Jack5566',
  initialChecked = [],
  detailsOpen = false,
  initialStep = 'edit',
}: {
  draft: ProposalDraft
  userName?: string | null
  /** Evidence ids already marked as checked, for stories. */
  initialChecked?: Array<string>
  detailsOpen?: boolean
  /** Which step the drawer opens on, for stories. */
  initialStep?: 'edit' | 'preview'
}) {
  const [conclusion, setConclusion] = useState(draft.conclusion)
  const [open, setOpen] = useState(detailsOpen)
  const [checkedIds, setCheckedIds] = useState<Set<string>>(
    () => new Set(initialChecked),
  )
  const [reviewed, setReviewed] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [step, setStep] = useState<'edit' | 'preview'>(initialStep)
  const [showErrors, setShowErrors] = useState(false)
  // 12/23（暫定）：出處的排版在預覽步驟用一個大輸入框改，不在第 1 步切換模式。
  // `base` is the text made from the sources when the user started editing; if the sources
  // change after that (返回編輯), the box starts over from them.
  const [refEdit, setRefEdit] = useState<{ base: string; text: string } | null>(
    null,
  )
  const referencesId = useId()
  // Moving to step 2 moves focus to its heading, so keyboard and screen-reader users land there.
  const previewHeadingRef = useRef<HTMLHeadingElement>(null)
  const movedToPreview = useRef(false)
  useEffect(() => {
    if (step === 'preview' && movedToPreview.current)
      previewHeadingRef.current?.focus()
    movedToPreview.current = true
  }, [step])
  const draftHeadingId = useId()
  const detailsId = useId()
  const evidenceHeadingId = useId()
  const tipsHeadingId = useId()

  const [lines, setLines] = useState<Array<EvidenceLine>>(() =>
    sortEvidence(draft.evidence).map((e) => ({
      id: e.id,
      type: e.type,
      summary: e.summary,
      text: `${e.title}\n${e.url}`,
    })),
  )
  const setChecked = (id: string, checked: boolean) => {
    const next = new Set(checkedIds)
    if (checked) next.add(id)
    else next.delete(id)
    setCheckedIds(next)
  }
  const addLine = () => {
    const id = `custom-${Date.now()}`
    setLines([...lines, { id, type: 'custom', text: '' }])
    // The user's own source counts as checked: they found it themselves.
    setChecked(id, true)
  }
  const unchecked = lines.filter((l) => !checkedIds.has(l.id)).length

  if (submitted) {
    return (
      <div className="flex-1 flex flex-col bg-surface-raised p-spacing-16">
        <div
          role="status"
          className="flex items-start gap-spacing-8 rounded-radius-10 border border-border-subtle bg-surface-base p-spacing-12 text-type-body-s text-text-primary"
        >
          <MaterialIcon
            name="check_circle"
            size={24}
            className="text-status-correct shrink-0"
          />
          <div className="space-y-spacing-4">
            <p className="text-type-ui-s-bold">已用你的帳號送出到 Cofacts</p>
            <p className="text-text-secondary">（提案畫面：沒有真的送出）</p>
          </div>
        </div>
      </div>
    )
  }

  const problem = conclusion.trim() ? null : '查核草稿不能是空白'
  const references = lines.map((l) => l.text.trim()).filter(Boolean)
  const generatedReferences = references.join('\n\n')
  const referencesStale =
    refEdit !== null && refEdit.base !== generatedReferences
  const referencesText =
    refEdit && !referencesStale ? refEdit.text : generatedReferences

  // Step 2: only what goes to Cofacts, then the check and 送出. 返回編輯 goes back to step 1
  // with everything kept.
  if (step === 'preview') {
    return (
      <div className="flex-1 flex flex-col min-h-0 bg-surface-raised">
        <div className="flex-1 overflow-y-auto p-spacing-16 space-y-spacing-16">
          <div className="flex items-center gap-spacing-8">
            <h2
              ref={previewHeadingRef}
              tabIndex={-1}
              className="text-type-heading-xs text-text-primary"
            >
              預覽送出內容
            </h2>
            <Button
              variant="outline"
              size="sm"
              iconStart="arrow_back"
              className="ml-auto"
              onClick={() => setStep('edit')}
            >
              返回編輯
            </Button>
          </div>
          <p className="text-type-caption text-text-tertiary">
            以下是送到 Cofacts 後會公開的內容。補充說明和判讀提示不會送出。
          </p>

          <article className="space-y-spacing-16 rounded-radius-10 border border-border-subtle bg-surface-base p-spacing-16">
            <ClassificationPicker
              value={draft.classification}
              editable={false}
              onChange={() => {}}
            />
            <p className="text-type-body-s text-text-primary whitespace-pre-wrap">
              {conclusion}
            </p>
            <div className="space-y-spacing-8 border-t border-border-subtle pt-spacing-12">
              <label
                htmlFor={referencesId}
                className="block text-type-ui-xs-bold text-text-tertiary"
              >
                出處
              </label>
              <p className="text-type-caption text-text-tertiary">
                可以直接調整順序、分組或加小標題，送出的就是這裡的文字。
              </p>
              {referencesStale && (
                <p
                  role="status"
                  className="text-type-caption text-text-secondary"
                >
                  佐證有變動，出處已依佐證重新整理。
                </p>
              )}
              <Textarea
                id={referencesId}
                value={referencesText}
                onChange={(e) =>
                  setRefEdit({
                    base: generatedReferences,
                    text: e.target.value,
                  })
                }
                placeholder="（沒有佐證）"
                className="min-h-[12rem] w-full bg-surface-base text-type-caption"
              />
            </div>
          </article>
        </div>

        <SubmitReplyFooter
          userName={userName}
          checked={reviewed}
          onCheckedChange={setReviewed}
          problem={problem}
          onSubmit={() => setSubmitted(true)}
        />
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-surface-raised">
      <div className="flex-1 overflow-y-auto p-spacing-16 space-y-spacing-16">
        {/* Header line: what the draft says, and which version it is. */}
        <div className="flex items-center gap-spacing-8">
          <ClassificationPicker
            value={draft.classification}
            editable={false}
            onChange={() => {}}
          />
          <span className="ml-auto text-type-ui-xs text-text-tertiary">
            第 {draft.version} 版
          </span>
        </div>

        <Group
          headingId={draftHeadingId}
          title={<label htmlFor={`${draftHeadingId}-field`}>查核草稿</label>}
          extra={
            <span className="text-type-ui-xs text-text-tertiary">
              會送出的內容
            </span>
          }
        >
          <Textarea
            id={`${draftHeadingId}-field`}
            value={conclusion}
            onChange={(e) => setConclusion(e.target.value)}
            className="min-h-[5rem] w-full bg-surface-base"
          />
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen(!open)}
            className="flex items-center gap-spacing-4 text-type-ui-s text-text-link"
          >
            {open ? '收合補充說明' : '展開補充說明'}
            <MaterialIcon name={open ? 'arrow_drop_up' : 'arrow_drop_down'} />
          </button>
          {/* 補充說明 is reference only: plain text on grey, not a field, so it doesn't read as
              part of what is sent. The user copies what they need into 查核草稿. */}
          <div id={detailsId} hidden={!open} className="space-y-spacing-8">
            <p className="text-type-caption text-text-tertiary">
              參考用，不會送出。需要的內容請自行複製到查核草稿。
            </p>
            <div className="space-y-spacing-8 rounded-radius-10 bg-surface-raised p-spacing-12 text-type-body-s text-text-secondary">
              {draft.details.split(/\n{2,}/).map((para, i) => (
                <p key={i} className="whitespace-pre-wrap">
                  {para}
                </p>
              ))}
            </div>
          </div>
        </Group>

        <Group
          headingId={evidenceHeadingId}
          title="佐證資料"
          extra={
            <span
              className={cn(
                'text-type-ui-xs',
                unchecked === 0 ? 'text-status-correct' : 'text-text-tertiary',
              )}
            >
              已核對 {lines.length - unchecked}/{lines.length}
            </span>
          }
        >
          <p className="text-type-caption text-text-tertiary">
            會和查核草稿一起送出。官方與原始資料排在前面；每一則都可以改寫或刪除，核對後勾選左邊的方框。
          </p>
          <ol className="space-y-spacing-16">
            {lines.map((line, i) => (
              <EvidenceItem
                key={line.id}
                index={i}
                line={line}
                checked={checkedIds.has(line.id)}
                onCheckedChange={(checked) => setChecked(line.id, checked)}
                showError={showErrors}
                onChange={(text) =>
                  setLines(
                    lines.map((l) => (l.id === line.id ? { ...l, text } : l)),
                  )
                }
                onRemove={() => {
                  setLines(lines.filter((l) => l.id !== line.id))
                  setChecked(line.id, false)
                }}
              />
            ))}
          </ol>
          <Button variant="outline" size="sm" iconStart="add" onClick={addLine}>
            新增佐證
          </Button>
        </Group>

        {/* 判讀提示 is a note, not a group: no card, caption size, on the grey drawer. */}
        <section aria-labelledby={tipsHeadingId} className="space-y-spacing-4">
          <div className="flex items-center gap-spacing-4">
            <MaterialIcon
              name="help"
              size={16}
              className="text-text-tertiary"
              aria-hidden="true"
            />
            <h2
              id={tipsHeadingId}
              className="text-type-ui-xs-bold text-text-tertiary"
            >
              判讀提示
            </h2>
          </div>
          <p className="text-type-caption text-text-secondary whitespace-pre-wrap">
            {draft.readingTips}
          </p>
        </section>
      </div>

      {/* Step 1 ends with a plain 下一步; the check and the terms move to step 2. */}
      <div className="shrink-0 space-y-spacing-8 border-t border-border-subtle bg-surface-base p-spacing-16">
        {problem && (
          <p className="text-type-caption text-text-tertiary">{problem}</p>
        )}
        {showErrors && unchecked > 0 && (
          <p role="alert" className="text-type-caption text-status-incorrect">
            還有 {unchecked} 則佐證沒有核對，請核對後再繼續。
          </p>
        )}
        <Button
          className="w-full"
          iconEnd="arrow_forward"
          disabled={!!problem}
          onClick={() => {
            const first = lines.find((l) => !checkedIds.has(l.id))
            if (first) {
              // Don't move on: show the error and take the user to the first unchecked source.
              setShowErrors(true)
              const box = document.getElementById(`check-${first.id}`)
              box?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              box?.focus()
              return
            }
            setShowErrors(false)
            setStep('preview')
          }}
        >
          下一步：預覽送出內容
        </Button>
      </div>
    </div>
  )
}
