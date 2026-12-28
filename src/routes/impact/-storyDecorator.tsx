import styles from './-impact.module.css'
import type { Decorator } from '@storybook/tanstack-react'
import { cn } from '@/lib/utils'

/** The page around a component in its stories: the report's palette on the page's grey. */
export const withImpactPage: Decorator = (Story) => (
  // The page stays light, as the pictures have no dark version.
  <div
    data-theme="light"
    className={cn(
      styles.palette,
      'min-h-screen overflow-x-hidden bg-(--impact-grey)',
    )}
  >
    <Story />
  </div>
)
