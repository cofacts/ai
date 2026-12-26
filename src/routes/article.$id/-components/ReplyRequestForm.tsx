import { useEffect, useId, useState } from 'react'

import { MIN_REPLY_REQUEST_REASON_LENGTH } from '../-lib'
import type { CofactsUser } from '@/lib/auth'

import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { UserAvatar } from '@/components/UserAvatar'
import { Button } from '@/components/ui/button'
import { Field, FieldError } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

export type ReplyRequestFormProps = {
  /** The logged-in user; null shows 登入後補充 instead of the form. */
  user: Pick<
    CofactsUser,
    'name' | 'avatarUrl' | 'avatarType' | 'avatarData'
  > | null
  /** The user's own 補充, if any: the form starts with it and 送出 updates it. */
  ownReason?: string | null
  /** Text that is not saved yet, e.g. kept while logging in again. Shown instead of `ownReason`. */
  draft?: string | null
  /** Saves the reason. Rejecting shows 送出失敗. */
  onSubmit: (reason: string) => Promise<void>
  onLogin: () => void
  className?: string
}

/** Characters as people count them: an emoji or a CJK character is one. */
function countCharacters(text: string) {
  return Array.from(text.trim()).length
}

/**
 * 補充想法 under the 網友補充 (Penpot MessagePage-1440 / MessagePage-原始訊息; rumors-site
 * CreateReplyRequestForm): the user's avatar, the field and 送出, then the hint. rumors-api keeps
 * one 補充 per user, so a user who has one edits it here.
 *
 * Deviations from Penpot, until the designer decides (cofacts/ai#209): a Textarea instead of the
 * single-line Input, since a 補充 needs at least 80 characters; a character count; and, for a
 * logged-out visitor, a login button instead of the field.
 */
export function ReplyRequestForm({
  user,
  ownReason,
  draft,
  onSubmit,
  onLogin,
  className,
}: ReplyRequestFormProps) {
  const id = useId()
  const fieldId = `${id}-reason`
  const hintId = `${id}-hint`
  const countId = `${id}-count`
  const errorId = `${id}-error`

  const [reason, setReason] = useState(draft ?? ownReason ?? '')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  // The own 補充 arrives with GetArticle, e.g. after login or after saving: show it.
  useEffect(() => {
    const text = draft ?? ownReason
    if (text) setReason(text)
  }, [draft, ownReason])

  const hint = (
    <p
      id={hintId}
      className="flex items-start gap-spacing-4 text-type-body-s text-text-secondary"
    >
      <MaterialIcon name="info" className="shrink-0 text-icon-muted" />
      搜尋臉書或 Google 後，你發現了什麼可疑的地方，想給其他編輯參考呢？
    </p>
  )

  if (!user) {
    return (
      <div className={cn('flex flex-col gap-spacing-12', className)}>
        {hint}
        <Button variant="outline" className="self-start" onClick={onLogin}>
          登入後補充
        </Button>
      </div>
    )
  }

  const count = countCharacters(reason)
  const missing = MIN_REPLY_REQUEST_REASON_LENGTH - count
  const unchanged = !!ownReason && reason.trim() === ownReason.trim()

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setDone(null)
    if (missing > 0) {
      setError(
        `請再多寫一點：至少要 ${MIN_REPLY_REQUEST_REASON_LENGTH} 字，還差 ${missing} 字。`,
      )
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      await onSubmit(reason.trim())
      setDone(ownReason ? '已更新你的補充。' : '已送出你的補充，謝謝！')
    } catch {
      setError('送出失敗，請稍後再試。')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className={cn('flex flex-col gap-spacing-12', className)}
    >
      <div className="flex items-start gap-spacing-16">
        <UserAvatar user={user} size={40} />
        <Field className="min-w-0 flex-1">
          <Label htmlFor={fieldId}>
            {ownReason ? '修改你的補充' : '補充想法'}
          </Label>
          <Textarea
            id={fieldId}
            name="reason"
            value={reason}
            onChange={(event) => {
              setReason(event.target.value)
              setDone(null)
              if (error) setError(null)
            }}
            placeholder="可疑的段落、相關新聞或你找到的圖片影片資料"
            aria-invalid={error ? true : undefined}
            aria-describedby={[hintId, countId, error ? errorId : null]
              .filter(Boolean)
              .join(' ')}
            className="min-h-[62px]"
          />
          <p id={countId} className="text-type-caption text-text-secondary">
            {missing > 0
              ? `${count} 字，至少 ${MIN_REPLY_REQUEST_REASON_LENGTH} 字`
              : `${count} 字`}
          </p>
          <FieldError id={errorId}>{error}</FieldError>
        </Field>
        <Button
          type="submit"
          variant="secondary"
          // Lines up with the field, under its label.
          className="mt-[28px]"
          disabled={submitting || unchanged}
        >
          {ownReason ? '更新' : '送出'}
        </Button>
      </div>
      {hint}
      {/* Always in the page, so a screen reader announces the text when it appears. */}
      <p
        role="status"
        className={cn(
          'text-type-body-s text-text-secondary',
          !done && 'sr-only',
        )}
      >
        {done}
      </p>
    </form>
  )
}
