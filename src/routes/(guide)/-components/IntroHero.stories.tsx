import { expect } from 'storybook/test'

import { IntroHero } from './IntroHero'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'guide/IntroHero',
  component: IntroHero,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The dark band at the top of /about and /tutorial, with the switch between them.',
      },
    },
  },
  args: { current: '/about' },
} satisfies Meta<typeof IntroHero>

export default meta
type Story = StoryObj<typeof meta>

export const About: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: '是什麼' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(
      canvas.getByRole('link', { name: '怎麼用' }),
    ).not.toHaveAttribute('aria-current')
  },
}

/** /tutorial puts its picture tabs under the switch. */
export const TutorialWithChildren: Story = {
  args: {
    current: '/tutorial',
    children: <p className="text-text-on-dark">tabs</p>,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: '怎麼用' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(canvas.getByText('tabs')).toBeVisible()
  },
}
