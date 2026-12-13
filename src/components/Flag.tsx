import { cn } from '@/lib/utils'

/**
 * Penpot draws Base/Flag in yellow only. The tutorial's Content/QACard overrides it to the info
 * colors, so `tone` covers both.
 */
const TONES = {
  accent: {
    bg: 'bg-surface-accent',
    fold: 'bg-surface-accent-fold',
    text: 'text-text-on-accent',
  },
  info: {
    bg: 'bg-surface-info',
    fold: 'bg-surface-info-strong',
    text: 'text-text-on-info',
  },
} as const

/**
 * Penpot Base/Flag: the ribbon over a card, e.g.「有 999k 人想知道以下訊息的真實性」.
 * It hangs 8px out to the left of its container, with a darker fold under that edge
 * (pure decoration) and a notched tail on the right. The pieces overlap by
 * 1px: side by side, sub-pixel rounding can leave a hairline gap between them.
 */
export function Flag({
  children,
  tone = 'accent',
  className,
}: {
  children: React.ReactNode
  tone?: keyof typeof TONES
  className?: string
}) {
  const t = TONES[tone]
  return (
    <div className={cn('-ml-spacing-8 flex w-fit items-start', className)}>
      <span aria-hidden="true" className="-mr-px flex w-spacing-8 flex-col">
        <span className={cn('h-[36px]', t.bg)} />
        <span
          className={cn(
            'size-spacing-8 [clip-path:polygon(0_0,100%_0,100%_100%)]',
            t.fold,
          )}
        />
      </span>
      <p
        className={cn(
          'flex min-h-[36px] items-center px-spacing-4 py-spacing-8 text-type-ui-m-bold',
          t.bg,
          t.text,
        )}
      >
        {children}
      </p>
      <span
        aria-hidden="true"
        className={cn(
          '-ml-px h-[36px] w-[26px] shrink-0 [clip-path:polygon(0_0,100%_0,62%_50%,100%_100%,0_100%)]',
          t.bg,
        )}
      />
    </div>
  )
}
