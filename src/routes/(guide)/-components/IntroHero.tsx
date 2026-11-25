import { Link } from '@tanstack/react-router'

import { Logo } from '@/components/Logo'
import { cn } from '@/lib/utils'

const PAGES = [
  { to: '/about', label: '是什麼' },
  { to: '/tutorial', label: '怎麼用' },
] as const

/**
 * Penpot IntroHero (Guide what-1440 / Guide how-1440): the fixed-dark band at the top of /about
 * and /tutorial, with the logo and the 是什麼 / 怎麼用 switch. The current page is the filled
 * button. /tutorial puts its two picture tabs in `children`.
 */
export function IntroHero({
  current,
  children,
}: {
  current: (typeof PAGES)[number]['to']
  children?: React.ReactNode
}) {
  return (
    <div
      data-surface="dark"
      className="flex flex-col items-center gap-spacing-32 bg-surface-dark-raised px-spacing-16 py-spacing-48"
    >
      <h1>
        <Logo variant="wordmark" onDark className="h-[28px] md:h-[36px]" />
        <span className="sr-only">Cofacts 真的假的</span>
      </h1>
      <nav aria-label="使用說明" className="flex gap-spacing-16">
        {PAGES.map(({ to, label }) => (
          <Link
            key={to}
            to={to}
            aria-current={to === current ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-[44px] items-center rounded-radius-5 px-spacing-20 py-spacing-12 text-type-ui-l',
              // Penpot pairs surface-on-dark with text-on-accent; there is no text-on-on-dark token.
              to === current
                ? 'bg-surface-on-dark text-text-on-accent'
                : 'border border-border-on-dark-strong text-text-on-dark hover:bg-surface-dark',
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  )
}
