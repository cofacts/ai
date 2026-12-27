import { useEffect, useId, useRef, useState } from 'react'
import { msg } from '@lingui/core/macro'
import { Trans, useLingui } from '@lingui/react/macro'

import {
  EMPTY_REPLY,
  REPLY_TYPES,
  clearReplyDraft,
  loadReplyDraft,
  saveReplyDraft,
} from '../-replyDraft'
import { continueList, listStyleAt, toggleList } from '../-replyText'
import { EmojiButton } from './EmojiButton'
import type { MessageDescriptor } from '@lingui/core'
import type { ReactNode } from 'react'
import type { ReplyInput } from '../-replyDraft'
import type { ListStyle, TextEdit } from '../-replyText'
import type { MaterialSymbol } from '@/components/icons/material-symbols'
import type { CofactsUser } from '@/lib/auth'
import type { ReplyType } from '@/components/FactCheckReplyTitle'
import { isInputMethodKey } from '@/lib/inputMethod'

import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { UserAvatar } from '@/components/UserAvatar'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { textFieldFocusClassName } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

// rumors-site's constants/urls.js.
const EDITOR_RULES_URL =
  'https://beta.hackfoldr.org/cofacts/https%253A%252F%252Fhackmd.io%252Fs%252FSJPAscuP-'
const EDITOR_FACEBOOK_GROUP_URL =
  'https://www.facebook.com/groups/cofacts/permalink/1959641497601003/'

const TYPE_LABEL: Record<ReplyType, MessageDescriptor> = {
  NOT_ARTICLE: msg`I think it is outside the scope of fact-checking`,
  OPINIONATED: msg`I think it contains personal perspective`,
  NOT_RUMOR: msg`I think it contains true information`,
  RUMOR: msg`I think it contains misinformation`,
}

const TYPE_DESCRIPTION: Record<ReplyType, MessageDescriptor> = {
  NOT_ARTICLE: msg`This message cannot or should not be processed by Cofacts editors.`,
  OPINIONATED: msg`The message contains personal opinion, unproven hypotheses, conspiracy theories, studies that has not reached concensus, inferences of political policies, etc.`,
  NOT_RUMOR: msg`The message has some of its content proved to be true.`,
  RUMOR: msg`This message has some of its content proved to be false.`,
}

const TEXT_HINT: Record<ReplyType, MessageDescriptor> = {
  NOT_ARTICLE: msg`Please briefly explain why this message should not be processed in Cofacts.`,
  OPINIONATED: msg`Please briefly\n1. explain which part of the message contains personal opinion\n2. remind the audience that this is not factual`,
  NOT_RUMOR: msg`As a brief intro for the references, please point out which part of the message is correct.`,
  RUMOR: msg`As a brief intro for the references, please point out which part of the message is incorrect.`,
}

/** 不在查證範圍 needs no reference, so it has no title and no field. */
const REFERENCE_TITLE: Record<ReplyType, MessageDescriptor | null> = {
  NOT_ARTICLE: null,
  OPINIONATED: msg`Opinion Sources`,
  NOT_RUMOR: msg`References`,
  RUMOR: msg`References`,
}

type Template = { label: MessageDescriptor; text: MessageDescriptor }

/** 常用模板 (rumors-site's TYPE_SUGGESTION_OPTIONS). */
const TEMPLATES: Partial<Record<ReplyType, ReadonlyArray<Template>>> = {
  OPINIONATED: [
    {
      label: msg`Conspiracy theory`,
      text: msg`The part about … contains a conspiracy theory that cannot be verified, because …`,
    },
    {
      label: msg`Slippery slope`,
      text: msg`The part about … is a slippery slope argument, because …`,
    },
    {
      label: msg`No consensus yet`,
      text: msg`Society has not reached a consensus on the part about ….`,
    },
    {
      label: msg`Personal values`,
      text: msg`The part about … is purely a matter of personal values, not an objective fact.`,
    },
  ],
  NOT_ARTICLE: [
    {
      label: msg`Too short`,
      text: msg`The text is too short. It looks like a query typed in by a user, not a forwarded message.`,
    },
    {
      label: msg`Commercial promotion`,
      text: msg`This is an advertisement for a commercial promotion, which runs until …`,
    },
    {
      label: msg`Nothing to verify`,
      text: msg`This message has nothing to do with fact-checking rumors.`,
    },
    {
      label: msg`Chat`,
      text: msg`The person who sent this message was trying to chat with the bot.`,
    },
    {
      label: msg`Feedback`,
      text: msg`This is a suggestion for Cofacts.`,
    },
    {
      label: msg`Meaningless test`,
      text: msg`This is a meaningless message sent as a test.`,
    },
    { label: msg`Broken link`, text: msg`The link is broken.` },
  ],
}

const TOOL_CLASS =
  'flex size-[36px] shrink-0 cursor-pointer items-center justify-center rounded-radius-5 border border-transparent text-icon-default hover:bg-surface-raised aria-pressed:border-border-strong'

/** The text fields sit in a white card that already has an outline of its own. */
const TEXTAREA_CLASS = cn(
  'block w-full resize-y bg-surface-base px-spacing-20 py-spacing-16 text-type-body-s text-text-primary placeholder:text-text-tertiary aria-invalid:outline aria-invalid:-outline-offset-1 aria-invalid:outline-status-incorrect',
  textFieldFocusClassName,
)

/** Errors stay on the white card: status-incorrect on the page's grey is below 4.5:1. */
const ERROR_CLASS = 'bg-surface-base px-spacing-20 py-spacing-8'

export type ReplyFormProps = {
  /** The draft is kept in this browser per message. */
  articleId: string
  user: Pick<CofactsUser, 'name' | 'avatarUrl' | 'avatarType' | 'avatarData'>
  /** Whether the message has replies already: the hint then says this is not a comment section. */
  hasReplies: boolean
  /** Creates the reply. Rejecting keeps the form and says it failed. */
  onSubmit: (input: ReplyInput) => Promise<void>
  /** 取消編輯. The draft stays. */
  onCancel: () => void
  /** One of the two text fields got the focus. */
  onEditorFocus?: () => void
}

type Errors = { text?: string; reference?: string; submit?: string }

/**
 * Applies an edit as if it were typed, so Ctrl+Z can undo it and React gets its change event.
 * execCommand is the only way that keeps the undo history; setRangeText is the fallback.
 */
function applyEdit(
  field: HTMLTextAreaElement,
  { start, end, text, cursor }: TextEdit,
) {
  field.focus()
  field.setSelectionRange(start, end)
  const done = text
    ? document.execCommand('insertText', false, text)
    : start === end || document.execCommand('delete')
  if (!done) {
    field.setRangeText(text, start, end, 'end')
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  if (cursor !== undefined) field.setSelectionRange(cursor, cursor)
}

/**
 * The 撰寫新回應 form (Penpot Message-editor-Write Response…; rumors-site NewReplySection): the
 * reply type, the text with its tools, the sources, then 取消編輯 and 送出查核闢謠.
 */
export function ReplyForm({
  articleId,
  user,
  hasReplies,
  onSubmit,
  onCancel,
  onEditorFocus,
}: ReplyFormProps) {
  const { t } = useLingui()
  const id = useId()
  const textRef = useRef<HTMLTextAreaElement>(null)
  const referenceRef = useRef<HTMLTextAreaElement>(null)

  const [fields, setFields] = useState(EMPTY_REPLY)
  const [errors, setErrors] = useState<Errors>({})
  const [submitting, setSubmitting] = useState(false)
  const [listStyle, setListStyle] = useState<ListStyle | null>(null)
  const [showHelp, setShowHelp] = useState(true)

  // After the first render, so the server's HTML and the browser's match.
  useEffect(() => {
    setFields(loadReplyDraft(articleId) ?? EMPTY_REPLY)
  }, [articleId])

  const update = (patch: Partial<ReplyInput>) => {
    const next = { ...fields, ...patch }
    setFields(next)
    saveReplyDraft(articleId, next)
  }

  const { type, text, reference } = fields
  const referenceTitle = REFERENCE_TITLE[type]
  const templates = TEMPLATES[type]
  const textHint = hasReplies
    ? `${t(TEXT_HINT[type])}\n\n${t`Note: This is not a comment section! Please write your reply in response to the reported message above, NOT to other editors' replies below. Please use the thumb-down button below each reply if you find it not good enough.`}`
    : t(TEXT_HINT[type])

  const edit = (getEdit: (field: HTMLTextAreaElement) => TextEdit) => {
    if (textRef.current) applyEdit(textRef.current, getEdit(textRef.current))
  }
  const syncListStyle = () => {
    const field = textRef.current
    if (field) setListStyle(listStyleAt(field.value, field.selectionStart))
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    const found: Errors = {}
    if (!text.trim()) found.text = t`Please provide reply text.`
    if (referenceTitle && !reference.trim()) {
      found.reference = t`Please provide your sources.`
    }
    setErrors(found)
    if (found.text) return textRef.current?.focus()
    if (found.reference) return referenceRef.current?.focus()

    setSubmitting(true)
    try {
      await onSubmit({
        type,
        text: text.trim(),
        // Sources typed before switching to 不在查證範圍 are out of sight, so they aren't sent.
        reference: referenceTitle ? reference.trim() : '',
      })
    } catch {
      setErrors({
        submit: t`Your reply was not submitted. Please try again later.`,
      })
      setSubmitting(false)
      return
    }
    clearReplyDraft(articleId)
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="flex flex-col gap-spacing-12 md:gap-spacing-20"
    >
      <div className="flex flex-col">
        <div className="flex items-center gap-spacing-12 rounded-t-radius-10 bg-surface-base px-spacing-20 py-spacing-16 md:border-b md:border-border-strong">
          <UserAvatar user={user} size={40} />
          <Select
            value={type}
            items={REPLY_TYPES.map((value) => ({
              value,
              label: t(TYPE_LABEL[value]),
            }))}
            onValueChange={(value) => {
              if (!value) return
              setErrors({})
              update({ type: value })
            }}
          >
            <SelectTrigger
              aria-label={t`Reply type`}
              aria-describedby={`${id}-type`}
              className="min-w-0 flex-1 data-[size=default]:h-[40px] md:min-w-[180px] md:flex-none"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="w-max min-w-(--anchor-width)">
              {REPLY_TYPES.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(TYPE_LABEL[value])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {/* Off screen on mobile, as in Penpot, but still the Select's description. */}
          <Hint id={`${id}-type`} className="max-md:sr-only">
            {t(TYPE_DESCRIPTION[type])}
          </Hint>
        </div>

        <div className="flex flex-col bg-surface-base md:flex-row md:items-center md:gap-spacing-24 md:border-b md:border-border-strong md:px-spacing-20 md:py-spacing-12">
          <div
            role="group"
            aria-label={t`Text tools`}
            className="flex shrink-0 items-center gap-spacing-12 border-b border-border-strong px-spacing-12 py-spacing-4 md:-ml-spacing-8 md:border-0 md:p-0"
          >
            <ListButton
              icon="format_list_numbered"
              label={t`Numbered list`}
              pressed={listStyle === 'NUMBERED'}
              onClick={() =>
                edit((field) =>
                  toggleList(field.value, field.selectionStart, 'NUMBERED'),
                )
              }
            />
            <ToolDivider />
            <ListButton
              icon="format_list_bulleted"
              label={t`Bulleted list`}
              pressed={listStyle === 'BULLETED'}
              onClick={() =>
                edit((field) =>
                  toggleList(field.value, field.selectionStart, 'BULLETED'),
                )
              }
            />
            <ToolDivider />
            <EmojiButton
              className={TOOL_CLASS}
              onPick={(emoji) =>
                edit((field) => ({
                  start: field.selectionStart,
                  end: field.selectionEnd,
                  text: emoji,
                }))
              }
            />
            {templates && (
              <span className="hidden md:block">
                <ToolDivider />
              </span>
            )}
          </div>
          {templates && (
            <div
              role="group"
              aria-labelledby={`${id}-templates`}
              // The negative margins leave room for the focus ring, which the scroll box would clip.
              className="flex min-w-0 items-center gap-spacing-8 overflow-x-auto px-spacing-20 py-spacing-12 md:-my-spacing-12 md:pl-0"
            >
              <span
                id={`${id}-templates`}
                className="shrink-0 text-type-ui-m text-text-primary"
              >
                {t`Templates`}
              </span>
              {templates.map((template) => (
                <Button
                  key={template.label.id}
                  variant="outline"
                  className="px-spacing-12"
                  // Goes before what is already written, as on rumors-site.
                  onClick={() =>
                    edit((field) => ({
                      start: 0,
                      end: 0,
                      text: t(template.text) + (field.value ? '\n' : ''),
                    }))
                  }
                >
                  {t(template.label)}
                </Button>
              ))}
            </div>
          )}
        </div>

        <label htmlFor={`${id}-text`} className="sr-only">
          {t`Reply text`}
        </label>
        <textarea
          ref={textRef}
          id={`${id}-text`}
          required
          value={text}
          placeholder={textHint}
          aria-invalid={errors.text ? true : undefined}
          aria-describedby={errors.text ? `${id}-text-error` : undefined}
          onFocus={onEditorFocus}
          onSelect={syncListStyle}
          onChange={(event) => {
            update({ text: event.target.value })
            syncListStyle()
            if (errors.text) setErrors({ ...errors, text: undefined })
          }}
          onKeyDown={(event) => {
            // Enter also confirms a word in a Chinese or Japanese input method.
            if (event.key !== 'Enter' || isInputMethodKey(event.nativeEvent))
              return
            if (event.shiftKey || event.ctrlKey || event.metaKey) return
            const field = event.currentTarget
            if (field.selectionStart !== field.selectionEnd) return
            const next = continueList(field.value, field.selectionStart)
            if (!next) return
            event.preventDefault()
            applyEdit(field, next)
          }}
          className={cn(
            TEXTAREA_CLASS,
            'min-h-[314px]',
            !showHelp && !errors.text && 'rounded-b-radius-10',
          )}
        />
        <FieldError
          id={`${id}-text-error`}
          className={cn(ERROR_CLASS, !showHelp && 'rounded-b-radius-10')}
        >
          {errors.text}
        </FieldError>

        {showHelp && (
          <div
            data-surface="dark"
            className="flex items-center gap-spacing-4 rounded-b-radius-10 border border-border-on-dark bg-surface-dark-raised px-spacing-20 py-spacing-8 text-type-body-s text-text-on-dark"
          >
            <MaterialIcon name="error" className="shrink-0 text-icon-on-dark" />
            <p className="min-w-0 flex-1">
              <Trans>
                Not sure where to start? The{' '}
                <ExternalLink href={EDITOR_RULES_URL} className="underline">
                  Cofacts editing rules
                </ExternalLink>{' '}
                and the{' '}
                <ExternalLink
                  href={EDITOR_FACEBOOK_GROUP_URL}
                  className="underline"
                >
                  Facebook editors' help group
                </ExternalLink>{' '}
                are here for you :)
              </Trans>
            </p>
            <button
              type="button"
              aria-label={t`Close this hint`}
              onClick={() => setShowHelp(false)}
              className="relative flex shrink-0 cursor-pointer rounded-radius-5 text-icon-on-dark after:absolute after:-inset-spacing-12"
            >
              <MaterialIcon name="close" />
            </button>
          </div>
        )}
      </div>

      {referenceTitle && (
        <div className="flex flex-col">
          <label
            htmlFor={`${id}-reference`}
            className="pb-spacing-12 text-type-ui-m text-text-primary md:pb-spacing-20"
          >
            {t(referenceTitle)}
          </label>
          <textarea
            ref={referenceRef}
            id={`${id}-reference`}
            required
            value={reference}
            placeholder={t`One line summary\n» Source URL`}
            aria-invalid={errors.reference ? true : undefined}
            aria-describedby={cn(
              `${id}-reference-hint`,
              errors.reference && `${id}-reference-error`,
            )}
            onFocus={onEditorFocus}
            onChange={(event) => {
              update({ reference: event.target.value })
              if (errors.reference) {
                setErrors({ ...errors, reference: undefined })
              }
            }}
            className={cn(TEXTAREA_CLASS, 'min-h-[129px] rounded-t-radius-10')}
          />
          <FieldError id={`${id}-reference-error`} className={ERROR_CLASS}>
            {errors.reference}
          </FieldError>
          <div className="rounded-b-radius-10 border-t border-border-control bg-surface-base p-spacing-20">
            <Hint id={`${id}-reference-hint`}>
              {t`Inserting blank lines between reference items can improve readability in LINE.`}
            </Hint>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-spacing-12 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-spacing-4">
          <p className="text-type-body-m text-text-primary">
            <Trans>
              For the scope of fact-checking, please see the{' '}
              <ExternalLink href={EDITOR_RULES_URL} className="underline">
                Cofacts editing rules
              </ExternalLink>
              .
            </Trans>
          </p>
          <p className="text-type-caption text-text-secondary">
            {t`You will gain 1 point by submitting the reply`}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-spacing-12 *:flex-1 md:*:min-w-[134px] md:*:flex-none">
          <Button size="lg" variant="secondary" onClick={onCancel}>
            {t`Cancel editing`}
          </Button>
          <Button size="lg" type="submit" disabled={submitting}>
            {t`Submit the fact-check`}
          </Button>
        </div>
      </div>
      <FieldError className="rounded-radius-5 bg-surface-base p-spacing-16">
        {errors.submit}
      </FieldError>
    </form>
  )
}

function Hint({
  id,
  className,
  children,
}: {
  id: string
  className?: string
  children: string
}) {
  return (
    <p
      id={id}
      className={cn(
        'flex min-w-0 items-start gap-spacing-4 text-type-body-s text-text-secondary',
        className,
      )}
    >
      <MaterialIcon
        name="error"
        className="mt-spacing-2 shrink-0 text-icon-muted"
      />
      {children}
    </p>
  )
}

function ToolDivider() {
  return (
    <span aria-hidden="true" className="block h-[21px] w-px bg-border-strong" />
  )
}

function ListButton({
  icon,
  label,
  pressed,
  onClick,
}: {
  icon: MaterialSymbol
  label: string
  pressed: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={TOOL_CLASS}
    >
      <MaterialIcon name={icon} />
    </button>
  )
}

function ExternalLink({
  href,
  className,
  children,
}: {
  href: string
  className: string
  children?: ReactNode
}) {
  const { t } = useLingui()
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      {children}
      <span className="sr-only">{t` (opens in a new tab)`}</span>
    </a>
  )
}
