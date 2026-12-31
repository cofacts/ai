import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLingui } from '@lingui/react/macro'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { FeedbackPopoverContent } from './FeedbackPopoverContent'
import type { FeedbackScore } from '@/server/feedbackScores.functions'
import { useAuth } from '@/lib/auth'
import {
  getFeedbackForTrace,
  submitFeedbackForTrace,
} from '@/server/feedbackScores.functions'
import { MaterialIcon } from '@/components/icons/MaterialIcon'

interface FeedbackButtonsProps {
  traceId: string
}

export function FeedbackButtons({ traceId }: FeedbackButtonsProps) {
  const { t } = useLingui()
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [isPopoverOpen, setIsPopoverOpen] = useState(false)
  // The vote the popover asks about. Kept apart from the vote itself, so that a
  // vote that fails to send doesn't change the form under the user.
  const [formVote, setFormVote] = useState<1 | -1>(1)

  const queryKey = ['feedback', traceId, user?.id ?? null]
  const { data: feedback } = useQuery({
    queryKey,
    queryFn: () => getFeedbackForTrace({ data: traceId }),
    enabled: !!user,
    staleTime: Infinity,
  })
  const feedbackGiven = feedback?.value ?? null

  // What the server has, to go back to when sending fails: a vote and its
  // comment can both be on their way.
  const saved = useRef<FeedbackScore | undefined>(undefined)
  const sending = useRef(0)

  const submitFeedback = useMutation({
    // One at a time, so that the last one sent is the one that stays.
    scope: { id: `feedback-${traceId}` },
    mutationFn: (input: { value: 1 | -1 | 0; comment?: string }) =>
      submitFeedbackForTrace({ data: { traceId, ...input } }),
    onMutate: async ({ value, comment }) => {
      const isFirst = sending.current++ === 0
      // A slow answer must not overwrite the vote.
      await queryClient.cancelQueries({ queryKey, exact: true })
      const before = queryClient.getQueryData<FeedbackScore>(queryKey)
      if (isFirst) saved.current = before
      const next: FeedbackScore = {
        value: value === 0 ? null : value,
        comment: comment ?? before?.comment ?? null,
      }
      queryClient.setQueryData(queryKey, next)
      return next
    },
    onSuccess: (_data, _input, next) => {
      saved.current = next
    },
    onError: () => {
      // Whatever is sent after this one decides what is shown.
      if (sending.current > 1) return
      if (saved.current) queryClient.setQueryData(queryKey, saved.current)
      else void queryClient.resetQueries({ queryKey, exact: true })
    },
    onSettled: () => {
      sending.current--
    },
  })

  const handleFeedback = (value: 1 | -1) => {
    if (feedbackGiven === value) {
      setIsPopoverOpen(false)
      submitFeedback.mutate({ value: 0, comment: '' })
    } else {
      setFormVote(value)
      setIsPopoverOpen(true)
      submitFeedback.mutate({ value })
    }
  }

  const handleCommentSubmit = (comment: string) => {
    setIsPopoverOpen(false)
    submitFeedback.mutate({ value: formVote, comment })
  }

  return (
    <div className="flex items-center gap-spacing-12 pt-spacing-8 mt-spacing-16 border-t border-border-subtle w-full">
      <Popover
        open={isPopoverOpen}
        onOpenChange={(open) => {
          if (!open) setIsPopoverOpen(false)
        }}
      >
        <div className="flex gap-spacing-12">
          {/* Like Penpot's ReactionGroup and the 收藏 Toggle: outline icon, then the solid icon in
              the brand color once chosen. */}
          <PopoverTrigger
            onClick={() => handleFeedback(1)}
            aria-label="讚"
            aria-pressed={feedbackGiven === 1}
            className={`p-spacing-4 rounded-radius-5 transition-colors hover:bg-surface-raised ${
              feedbackGiven === 1
                ? 'text-icon-brand'
                : 'text-text-tertiary hover:text-text-secondary'
            }`}
          >
            <MaterialIcon
              name="thumb_up"
              filled={feedbackGiven === 1}
              size={24}
            />
          </PopoverTrigger>
          <PopoverTrigger
            onClick={() => handleFeedback(-1)}
            aria-label="倒讚"
            aria-pressed={feedbackGiven === -1}
            className={`p-spacing-4 rounded-radius-5 transition-colors hover:bg-surface-raised ${
              feedbackGiven === -1
                ? 'text-icon-brand'
                : 'text-text-tertiary hover:text-text-secondary'
            }`}
          >
            <MaterialIcon
              name="thumb_down"
              filled={feedbackGiven === -1}
              size={24}
            />
          </PopoverTrigger>
        </div>
        <PopoverContent align="start">
          <FeedbackPopoverContent
            isPositive={formVote === 1}
            onSubmit={handleCommentSubmit}
          />
        </PopoverContent>
      </Popover>
      {submitFeedback.isError && (
        <p role="alert" className="text-type-caption text-status-incorrect">
          {t`Failed to send. Please try again later.`}
        </p>
      )}
    </div>
  )
}
