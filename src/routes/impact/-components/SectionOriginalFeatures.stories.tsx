import { expect, userEvent } from 'storybook/test'

import { withImpactPage } from '../-storyDecorator'
import { viewportOptions } from '../../../../.storybook/viewports'
import { SectionOriginalFeatures } from './SectionOriginalFeatures'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'impact/SectionOriginalFeatures',
  component: SectionOriginalFeatures,
  parameters: {
    layout: 'fullscreen',
    viewport: { options: viewportOptions },
    docs: {
      description: {
        component:
          'Cofacts’ own features: a grid at 960px and wider, one card at a time with arrows below.',
      },
    },
  },
  decorators: [withImpactPage],
} satisfies Meta<typeof SectionOriginalFeatures>

export default meta
type Story = StoryObj<typeof meta>

export const Desktop: Story = {
  globals: { viewport: { value: 'penpotDesktop', isRotated: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('list')).toBeVisible()
    await expect(canvas.queryByRole('button', { name: '下一個' })).toBeNull()
  },
}

/** The arrows stay focusable at either end. */
export const Mobile: Story = {
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
  play: async ({ canvas }) => {
    const previous = canvas.getByRole('button', { name: '上一個' })
    const next = canvas.getByRole('button', { name: '下一個' })
    await expect(previous).toHaveAttribute('aria-disabled', 'true')
    const first = canvas.getByRole('heading', { level: 3 }).textContent
    await userEvent.click(next)
    await expect(
      canvas.getByRole('heading', { level: 3 }).textContent,
    ).not.toBe(first)
    await expect(previous).toHaveAttribute('aria-disabled', 'false')
  },
}
