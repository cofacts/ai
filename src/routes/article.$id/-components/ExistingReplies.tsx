import { useId, useRef, useState } from 'react'
import { msg } from '@lingui/core/macro'
import { Plural, useLingui } from '@lingui/react/macro'

import { REPLY_SOURCES } from '../-existingReplies'
import { ExistingReplyCard } from './ExistingReplyCard'
import type { MessageDescriptor } from '@lingui/core'
import type { ExistingReply, ReplySource } from '../-existingReplies'

import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { MAX_KEYWORD_LENGTH } from '@/lib/search-params/values'
import { cn } from '@/lib/utils'

const SOURCE_LABEL: Record<ReplySource, MessageDescriptor> = {
  messages: msg`All messages`,
  replies: msg`All replies`,
}

type Search = { q: string; source: ReplySource }

/**
 * The 使用既有回應 editor: the search, then the replies to reuse. 直接用此回應 asks once more, since
 * the reply is public right away.
 */
export function ExistingReplies({
  replies,
  failed,
  onRetry,
  search,
  onSearch,
  onUse,
  usingReplyId,
  failedReplyId,
}: {
  /** Undefined while loading. */
  replies: ReadonlyArray<ExistingReply> | undefined
  /** Loading them failed. */
  failed: boolean
  onRetry: () => void
  /** What `replies` are for; an empty `q` means the suggestions. */
  search: Search
  onSearch: (search: Search) => void
  onUse: (replyId: string) => void
  /** The reply being added. */
  usingReplyId?: string
  /** The reply that could not be added. */
  failedReplyId?: string
}) {
  const { t } = useLingui()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [chosenId, setChosenId] = useState<string>()
  const count = replies?.length ?? 0

  return (
    <div className="flex flex-col gap-spacing-12 md:gap-spacing-32">
      <div className="flex flex-col gap-spacing-12 md:flex-row md:items-center">
        <h2 className="text-type-ui-m text-text-primary">
          {t`Related messages and replies`}
        </h2>
        <SearchBar search={search} onSearch={onSearch} />
      </div>

      {failed ? (
        <div className="flex flex-col items-center gap-spacing-16 rounded-radius-10 bg-surface-base px-spacing-20 py-spacing-48">
          <p role="alert" className="text-type-body-m text-text-primary">
            {t`Failed to load.`}
          </p>
          <Button variant="outline" onClick={onRetry}>
            {t`Retry`}
          </Button>
        </div>
      ) : (
        // Always in the page, so a screen reader hears when a search is done.
        <p
          role="status"
          className={cn(
            count
              ? 'sr-only'
              : 'rounded-radius-10 bg-surface-base px-spacing-20 py-spacing-48 text-center text-type-body-m text-text-secondary',
          )}
        >
          {!replies ? (
            t`Loading…`
          ) : count ? (
            <Plural value={count} one="# reply" other="# replies" />
          ) : search.q ? (
            t`No replies found. Try other words.`
          ) : (
            t`No related replies yet. Try searching for one.`
          )}
        </p>
      )}

      {!failed && replies && count > 0 && (
        <ul className="flex flex-col gap-spacing-12 md:gap-spacing-32">
          {replies.map((reply) => (
            <li key={reply.id}>
              <ExistingReplyCard
                reply={reply}
                onUse={() => {
                  setChosenId(reply.id)
                  setConfirmOpen(true)
                }}
                disabled={usingReplyId !== undefined}
                failed={failedReplyId === reply.id}
              />
            </li>
          ))}
        </ul>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogTitle>{t`Use this reply on this message?`}</DialogTitle>
          <DialogDescription>
            {t`The reply will be public under this message right away, added in your name.`}
          </DialogDescription>
          <div className="flex gap-spacing-12 *:flex-1">
            <DialogClose
              render={<Button variant="outline">{t`Cancel`}</Button>}
            />
            <Button
              onClick={() => {
                setConfirmOpen(false)
                if (chosenId) onUse(chosenId)
              }}
            >
              {t`Use this reply`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** What to search in, and the keyword, which searches on Enter or the 🔍 button. */
function SearchBar({
  search,
  onSearch,
}: {
  search: Search
  onSearch: (search: Search) => void
}) {
  const { t } = useLingui()
  const id = useId()
  const ref = useRef<HTMLInputElement>(null)
  const [initialQ] = useState(search.q)
  const [hasValue, setHasValue] = useState(search.q !== '')
  const keyword = () => ref.current?.value.trim() ?? ''
  return (
    <form
      role="search"
      className="flex gap-spacing-12 md:w-[390px]"
      onSubmit={(event) => {
        event.preventDefault()
        onSearch({ ...search, q: keyword() })
      }}
    >
      <Select
        value={search.source}
        items={REPLY_SOURCES.map((value) => ({
          value,
          label: t(SOURCE_LABEL[value]),
        }))}
        onValueChange={(source) => source && onSearch({ q: keyword(), source })}
      >
        <SelectTrigger aria-label={t`Search in`} className="shrink-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="w-max min-w-(--anchor-width)">
          {REPLY_SOURCES.map((value) => (
            <SelectItem key={value} value={value}>
              {t(SOURCE_LABEL[value])}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="relative min-w-0 flex-1">
        <label htmlFor={id} className="sr-only">
          {t`Message or words to search for`}
        </label>
        <Input
          ref={ref}
          id={id}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={MAX_KEYWORD_LENGTH}
          defaultValue={initialQ}
          onChange={(event) => setHasValue(event.currentTarget.value !== '')}
          placeholder={t`Look up past replies`}
          className="min-h-[36px] py-spacing-8 pr-[40px] pl-[40px] [&::-webkit-search-cancel-button]:hidden"
        />
        {/* Also what makes Enter search: the Select's hidden input stops a form without one. */}
        <button
          type="submit"
          aria-label={t`Search`}
          className="absolute top-1/2 left-spacing-4 flex size-spacing-32 -translate-y-1/2 items-center justify-center rounded-radius-5 text-icon-default hover:text-text-primary"
        >
          <MaterialIcon name="search" />
        </button>
        {hasValue && (
          <button
            type="button"
            aria-label={t`Clear`}
            className="absolute top-1/2 right-spacing-4 flex size-spacing-32 -translate-y-1/2 items-center justify-center rounded-radius-5 text-icon-muted hover:text-text-primary"
            onClick={() => {
              if (ref.current) ref.current.value = ''
              setHasValue(false)
              ref.current?.focus()
              // Back to the suggestions.
              onSearch({ ...search, q: '' })
            }}
          >
            <MaterialIcon name="close" />
          </button>
        )}
      </div>
    </form>
  )
}
