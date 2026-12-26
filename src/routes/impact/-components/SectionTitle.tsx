import star1 from '../-images/star1.webp'
import star2 from '../-images/star2.webp'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** A section heading between two stars (rumors-site ReportPage/SectionTitle). */
export function SectionTitle({
  className,
  lang,
  as: Heading = 'h2',
  children,
}: {
  className?: string
  lang?: string
  as?: 'h2' | 'h3'
  children: ReactNode
}) {
  return (
    <div lang={lang} className={cn('relative flex justify-center', className)}>
      <img
        src={star2}
        width={64}
        height={60}
        loading="lazy"
        alt=""
        className="-mb-spacing-32 w-[64px] self-end"
      />
      <Heading className="m-0 max-w-[100vw] shrink-0 text-center text-type-heading-m min-[960px]:text-type-heading-xl min-[960px]:tracking-[5px]">
        {children}
      </Heading>
      <img
        src={star1}
        width={64}
        height={60}
        loading="lazy"
        alt=""
        className="-mt-spacing-12 w-[64px] self-start"
      />
    </div>
  )
}
