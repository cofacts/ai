import { expect, screen, userEvent, within } from 'storybook/test'

import { SiteFooter } from './SiteFooter'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'components/SiteFooter',
  component: SiteFooter,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The site footer under every page; `__root.tsx` renders it unless a route sets `staticData.hideGlobalFooter` (the AI screens, /impact).',
      },
    },
  },
} satisfies Meta<typeof SiteFooter>

export default meta
type Story = StoryObj<typeof meta>

export const Desktop: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const footer = canvas.getByRole('contentinfo')
    await expect(footer).toHaveAttribute('data-surface', 'dark')
    await expect(
      canvas.getByRole('heading', { name: '闢謠' }),
    ).toBeInTheDocument()
    await expect(
      canvas.getByRole('link', { name: '使用者條款' }),
    ).toHaveAttribute('href', '/terms')
    await expect(
      canvas.getByRole('link', { name: 'Powered by g0v' }),
    ).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('combobox', { name: '語言' }))
    await expect(
      await screen.findByRole('option', { name: '繁體中文' }),
    ).toHaveAttribute('aria-selected', 'true')
    await expect(screen.getAllByRole('option')).toHaveLength(3)
    await userEvent.keyboard('{Escape}')
  },
}

export const Mobile: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
}
