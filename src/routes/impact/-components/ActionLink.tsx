import { Link } from '@tanstack/react-router'
import type { ComponentProps, ReactNode } from 'react'

import { cn } from '@/lib/utils'

/**
 * rumors-site's ActionButton: an outlined pill with an arrow, in the colour of the text around it
 * (set it with a text colour class). Every one of them goes somewhere, so it is a link.
 */
export function ActionLink({
  href,
  className,
  children,
  ...props
}: Omit<ComponentProps<'a'>, 'href'> & { href: string; children: ReactNode }) {
  const classes = cn(
    'inline-flex items-center gap-spacing-8 rounded-full border-[3px] border-current py-spacing-8 pr-spacing-16 pl-spacing-20 text-type-heading-s no-underline hover:underline min-[960px]:gap-spacing-16 min-[960px]:py-spacing-20 min-[960px]:pr-spacing-20 min-[960px]:pl-[25px] min-[960px]:text-type-heading-m',
    className,
  )
  const arrow = (
    <svg
      viewBox="0 0 14 27"
      aria-hidden="true"
      className="h-[17px] w-auto shrink-0 min-[960px]:h-[24px]"
    >
      <path
        d="M2 1L10.6746 10.8575C12.0041 12.3683 12.0041 14.6317 10.6746 16.1425L2 26"
        stroke="currentColor"
        strokeWidth="3"
        fill="none"
      />
    </svg>
  )
  if (href.startsWith('/')) {
    return (
      <Link to={href} className={classes} {...props}>
        {children}
        {arrow}
      </Link>
    )
  }
  return (
    <a href={href} className={classes} {...props}>
      {children}
      {arrow}
    </a>
  )
}
