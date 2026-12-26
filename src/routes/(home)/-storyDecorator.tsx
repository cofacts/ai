import type { Decorator } from '@storybook/tanstack-react'

/** The page around a component in its stories. */
export const withHomePage: Decorator = (Story) => (
  // The page stays light: its pictures are line art drawn for light backgrounds.
  <div data-theme="light" className="min-h-screen bg-surface-base">
    <Story />
  </div>
)
