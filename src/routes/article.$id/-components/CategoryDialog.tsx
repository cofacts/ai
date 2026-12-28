import { useEffect, useId, useRef, useState } from 'react'

import type { CategoryVotes } from '../-lib'

import { DialogCloseButton } from '@/components/DialogCloseButton'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { ReactionGroup } from '@/components/ReactionGroup'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

export type CategoryOptionData = CategoryVotes & {
  id: string
  title: string
  description?: string | null
  /** The category is on this message. */
  marked: boolean
  /** The current user marked it, so they may unmark it and may not vote on it. */
  canUnmark: boolean
  ownVote?: 'UPVOTE' | 'DOWNVOTE' | 'NEUTRAL' | null
}

export type Disagreement = {
  id?: string | null
  comment: string
  userName: string | null
}

export type CategoryDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** undefined while the category list loads. */
  categories: Array<CategoryOptionData> | undefined
  loadFailed?: boolean
  /** The category a write is in flight for; its buttons are disabled meanwhile. */
  busyCategoryId?: string | null
  /** Announced after a write: 感謝你的回饋, or what went wrong. */
  statusMessage?: string | null
  /** The last write failed: its message isn't shown as a success. */
  statusFailed?: boolean
  /** The category whose disagreement form is open. */
  disagreeingId?: string | null
  /** The category whose reasons (看理由) are open. */
  reasonsId?: string | null
  /** Others' reasons for disagreeing with `disagreeingId`; undefined while loading. */
  disagreements?: Array<Disagreement>
  /**
   * The same for `reasonsId`. Separate, as the form and 看理由 can be open on
   * two categories at once.
   */
  reasons?: Array<Disagreement>
  /** 看理由: opens a category's reasons, or closes them with null. */
  onShowReasons?: (categoryId: string | null) => void
  onMark: (categoryId: string) => void
  onUnmark: (categoryId: string) => void
  onAgree: (categoryId: string) => void
  onStartDisagree: (categoryId: string) => void
  onCancelDisagree: () => void
  onDisagree: (categoryId: string, reason: string) => void
}

/**
 * 為這則訊息分類 (rumors-site's AddCategoryDialog + CategoryOption + DownVoteDialog),
 * redesigned by the designer in December 2026 from existing components:
 *
 * - 目前分類: the categories on the message, one bordered card each, with the
 *   description first and the votes under it. The votes are ReactionGroup with
 *   同意 / 不同意 and their counts (counts, not shares: with a handful of votes a
 *   percentage reads as more certain than it is). The pressed vote is solid
 *   brand yellow. A category the current user marked shows 取消標記 instead.
 * - 新增分類: the other categories as rows split by lines: a ＋ button, then
 *   the name, description and 看範例. Pressing ＋ marks it.
 *
 * A disagreement asks why, showing why others disagreed, inside the card. The
 * write's result (感謝你的回饋, or what went wrong) shows next to the card it
 * came from, and is also announced from one status region.
 */
export function CategoryDialog({
  open,
  onOpenChange,
  categories,
  loadFailed,
  busyCategoryId,
  statusMessage,
  statusFailed = false,
  disagreeingId,
  reasonsId,
  disagreements,
  reasons,
  onShowReasons,
  onMark,
  onUnmark,
  onAgree,
  onStartDisagree,
  onCancelDisagree,
  onDisagree,
}: CategoryDialogProps) {
  // Which category the last write came from, so its result shows next to its card.
  const [lastCategoryId, setLastCategoryId] = useState<string | null>(null)
  const marked = categories?.filter((category) => category.marked)
  const unmarked = categories?.filter((category) => !category.marked)
  const currentId = useId()
  const addId = useId()
  // A failed mark, or an unmark, leaves no card to show the result next to: it
  // shows above the list instead.
  const resultOnCard =
    marked?.some((category) => category.id === lastCategoryId) ?? false

  // Marking moves a category from its row to a card, and unmarking moves it
  // back, so the pressed control is gone: move focus to where the category went.
  const listRef = useRef<HTMLDivElement>(null)
  const pendingFocusId = useRef<string | null>(null)
  useEffect(() => {
    const categoryId = pendingFocusId.current
    if (categoryId === null || busyCategoryId) return
    pendingFocusId.current = null
    // Two frames later: when the focused control is removed, Base UI's dialog
    // moves focus to the popup on the next frame (restoreFocus="popup").
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        listRef.current
          ?.querySelector<HTMLElement>(
            `[data-category-focus="${CSS.escape(categoryId)}"]`,
          )
          ?.focus(),
      ),
    )
  }, [busyCategoryId, categories])

  const write = (categoryId: string, moves = false) => {
    setLastCategoryId(categoryId)
    if (moves) pendingFocusId.current = categoryId
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] max-w-2xl flex-col gap-spacing-16 overflow-hidden">
        <div className="flex flex-col gap-spacing-8">
          <div className="flex items-start justify-between gap-spacing-12">
            <DialogTitle>為這則訊息分類</DialogTitle>
            <DialogCloseButton className="shrink-0" />
          </div>
          <DialogDescription>
            訊息大多由 AI
            依現有資料自動分類，你可以提供自己的看法，讓分類更準確。
          </DialogDescription>
        </div>

        <p
          role="status"
          className={cn(
            'text-type-body-s text-text-primary',
            (resultOnCard || !statusMessage) && 'sr-only',
          )}
        >
          {statusMessage}
        </p>

        <div
          ref={listRef}
          className="-mx-spacing-24 flex flex-col gap-spacing-24 overflow-y-auto overscroll-contain px-spacing-24"
        >
          {loadFailed ? (
            <p className="text-type-body-m text-text-secondary">
              分類清單載入失敗，請稍後再試。
            </p>
          ) : !marked || !unmarked ? (
            <p
              className="text-type-body-m text-text-secondary"
              aria-busy="true"
            >
              載入分類中…
            </p>
          ) : (
            <>
              {marked.length > 0 && (
                <section
                  aria-labelledby={currentId}
                  className="flex flex-col gap-spacing-12"
                >
                  <h3
                    id={currentId}
                    className="text-type-ui-m-bold text-text-primary"
                  >
                    目前分類{' '}
                    <span className="text-type-ui-m text-text-tertiary">
                      {marked.length}
                    </span>
                  </h3>
                  <ul className="flex flex-col gap-spacing-8">
                    {marked.map((category) => (
                      <CategoryCard
                        key={category.id}
                        category={category}
                        busy={busyCategoryId === category.id}
                        statusMessage={
                          lastCategoryId === category.id ? statusMessage : null
                        }
                        statusFailed={statusFailed}
                        disagreeing={disagreeingId === category.id}
                        showingReasons={reasonsId === category.id}
                        onShowReasons={
                          onShowReasons &&
                          (() =>
                            onShowReasons(
                              reasonsId === category.id ? null : category.id,
                            ))
                        }
                        disagreements={
                          disagreeingId === category.id
                            ? disagreements
                            : reasonsId === category.id
                              ? reasons
                              : undefined
                        }
                        onUnmark={() => {
                          write(category.id, true)
                          onUnmark(category.id)
                        }}
                        onAgree={() => {
                          write(category.id)
                          onAgree(category.id)
                        }}
                        onStartDisagree={() => onStartDisagree(category.id)}
                        onCancelDisagree={onCancelDisagree}
                        onDisagree={(reason) => {
                          write(category.id)
                          onDisagree(category.id, reason)
                        }}
                      />
                    ))}
                  </ul>
                </section>
              )}
              {unmarked.length > 0 && (
                <section
                  aria-labelledby={addId}
                  className="flex flex-col gap-spacing-16"
                >
                  <h3
                    id={addId}
                    className="text-type-ui-m-bold text-text-primary"
                  >
                    新增分類
                  </h3>
                  <ul className="flex flex-col divide-y divide-border-subtle border-b border-border-subtle">
                    {unmarked.map((category) => (
                      <li
                        key={category.id}
                        className="flex items-start gap-spacing-12 py-spacing-12 first:pt-0"
                      >
                        <Button
                          variant="outline"
                          size="sm"
                          iconStart="add"
                          disabled={busyCategoryId === category.id}
                          onClick={() => {
                            write(category.id, true)
                            onMark(category.id)
                          }}
                          data-category-focus={category.id}
                          aria-label={`標記「${category.title}」`}
                          aria-describedby={
                            category.description
                              ? `${addId}-${category.id}`
                              : undefined
                          }
                        />
                        <div className="flex min-w-0 flex-col gap-spacing-4">
                          <p className="text-type-ui-m-bold text-text-primary">
                            {category.title}
                          </p>
                          <p className="text-type-body-s text-text-secondary">
                            {category.description && (
                              <span
                                id={`${addId}-${category.id}`}
                                className="whitespace-pre-wrap"
                              >
                                {category.description}{' '}
                              </span>
                            )}
                            <a
                              href={`/articles?categoryIds=${encodeURIComponent(category.id)}`}
                              className="text-text-link underline"
                            >
                              看範例
                              <span className="sr-only">
                                ：{category.title}
                              </span>
                            </a>
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function CategoryCard({
  category,
  busy,
  statusMessage,
  statusFailed,
  disagreeing,
  showingReasons,
  onShowReasons,
  disagreements,
  onUnmark,
  onAgree,
  onStartDisagree,
  onCancelDisagree,
  onDisagree,
}: {
  category: CategoryOptionData
  busy: boolean
  statusMessage: string | null | undefined
  statusFailed: boolean
  disagreeing: boolean
  showingReasons: boolean
  onShowReasons?: () => void
  disagreements: Array<Disagreement> | undefined
  onUnmark: () => void
  onAgree: () => void
  onStartDisagree: () => void
  onCancelDisagree: () => void
  onDisagree: (reason: string) => void
}) {
  const titleId = useId()
  const ownVote =
    category.ownVote === 'UPVOTE' || category.ownVote === 'DOWNVOTE'
      ? category.ownVote
      : null

  return (
    <li
      aria-labelledby={titleId}
      className="flex flex-col gap-spacing-12 rounded-radius-10 border border-border-subtle p-spacing-16"
    >
      <div className="flex flex-col gap-spacing-4">
        <h4
          id={titleId}
          // Focused after marking (see CategoryDialog).
          tabIndex={-1}
          data-category-focus={category.id}
          className="text-type-ui-m-bold text-text-primary"
        >
          <span aria-hidden="true"># </span>
          {category.title}
        </h4>
        <p className="text-type-body-s text-text-secondary">
          {category.description && (
            <span className="whitespace-pre-wrap">{category.description} </span>
          )}
          <a
            href={`/articles?categoryIds=${encodeURIComponent(category.id)}`}
            className="text-text-link underline"
          >
            看範例
            <span className="sr-only">：{category.title}</span>
          </a>
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-spacing-12">
        {/* As on rumors-site, the person who marked a category doesn't vote on it. */}
        {category.canUnmark ? (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={onUnmark}
            >
              取消標記
            </Button>
            <span className="text-type-ui-s text-text-secondary">
              你標記的，所以不能投票
            </span>
          </>
        ) : (
          <ReactionGroup
            type={onShowReasons ? 'reason' : 'none'}
            showLabels
            onShowReasons={onShowReasons}
            labels={{
              group: `你是否同意「${category.title}」`,
              positive: '同意',
              negative: '不同意',
            }}
            positiveCount={category.positiveFeedbackCount ?? 0}
            negativeCount={category.negativeFeedbackCount ?? 0}
            // While the disagreement form is open, 不同意 shows as pressed.
            ownVote={disagreeing ? 'DOWNVOTE' : ownVote}
            voteDisabled={busy}
            // Voting the same way again changes nothing, as on rumors-site.
            onVote={(vote) => {
              if (vote === 'UPVOTE') onAgree()
              else if (vote === 'DOWNVOTE') onStartDisagree()
            }}
          />
        )}
        {statusMessage &&
          (statusFailed ? (
            <p
              aria-hidden="true"
              className="text-type-ui-s text-text-secondary"
            >
              {statusMessage}
            </p>
          ) : (
            <p
              aria-hidden="true"
              className="flex items-center gap-spacing-4 text-type-ui-s text-status-correct"
            >
              <MaterialIcon name="check" size={16} />
              <span>{statusMessage.replace(/。$/, '')}</span>
            </p>
          ))}
      </div>

      {showingReasons && !disagreeing && (
        <div className="rounded-radius-5 bg-surface-raised p-spacing-16">
          <Reasons disagreements={disagreements} />
        </div>
      )}

      {disagreeing && (
        <DisagreeForm
          categoryTitle={category.title}
          disagreements={disagreements}
          busy={busy}
          onCancel={onCancelDisagree}
          onSubmit={onDisagree}
        />
      )}
    </li>
  )
}

function DisagreeForm({
  categoryTitle,
  disagreements,
  busy,
  onCancel,
  onSubmit,
}: {
  categoryTitle: string
  disagreements: Array<Disagreement> | undefined
  busy: boolean
  onCancel: () => void
  onSubmit: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  const fieldId = useId()

  return (
    <form
      className="flex flex-col gap-spacing-12 rounded-radius-5 bg-surface-raised p-spacing-16"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(reason)
      }}
    >
      {disagreements === undefined || disagreements.length > 0 ? (
        <Reasons disagreements={disagreements} />
      ) : null}

      <div className="flex flex-col gap-spacing-4">
        <Label
          htmlFor={fieldId}
          className="text-type-ui-s-bold text-text-primary"
        >
          為什麼這則訊息不屬於「{categoryTitle}」？
        </Label>
        <Textarea
          id={fieldId}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={500}
          autoFocus
        />
      </div>
      <div className="flex justify-end gap-spacing-8">
        <Button type="button" variant="outline" size="md" onClick={onCancel}>
          取消
        </Button>
        <Button type="submit" size="md" disabled={busy}>
          送出不同意
        </Button>
      </div>
    </form>
  )
}

/** 其他人不同意的理由: the reasons others gave, for 看理由 and the disagreement form. */
function Reasons({
  disagreements,
}: {
  disagreements: Array<Disagreement> | undefined
}) {
  if (disagreements === undefined) {
    return (
      <p className="text-type-body-s text-text-secondary" aria-busy="true">
        載入其他人的理由…
      </p>
    )
  }
  if (disagreements.length === 0) {
    return (
      <p className="text-type-body-s text-text-secondary">
        還沒有人留下不同意的理由。
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-spacing-8">
      <p className="text-type-ui-s-bold text-text-primary">
        其他人不同意的理由
      </p>
      <ul className="flex flex-col gap-spacing-8">
        {disagreements.map((item, index) => (
          <li
            key={item.id ?? index}
            className="text-type-body-s text-text-primary"
          >
            <span className="text-text-secondary">
              {item.userName || '有人'}：
            </span>
            <span className="whitespace-pre-wrap">{item.comment}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
