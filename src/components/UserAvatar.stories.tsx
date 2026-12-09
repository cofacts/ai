import { expect, within } from 'storybook/test'

import { UserAvatar } from './UserAvatar'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'components/UserAvatar',
  component: UserAvatar,
  parameters: { penpot: { component: 'Base/Avatar' } },
} satisfies Meta<typeof UserAvatar>

export default meta
type Story = StoryObj<typeof meta>

export const Gravatar: Story = {
  args: {
    user: {
      name: '苗',
      avatarUrl: 'https://www.gravatar.com/avatar/?d=identicon',
      avatarType: 'Gravatar',
      avatarData: null,
    },
  },
}

export const OpenPeeps: Story = {
  args: {
    user: {
      name: 'Cofacts Peep',
      avatarUrl: null,
      avatarType: 'OpenPeeps',
      avatarData: JSON.stringify({
        accessory: 'None',
        body: 'Shirt',
        face: 'Smile',
        hair: 'ShortCurly',
        facialHair: 'None',
        backgroundColorIndex: 0.3,
        flip: false,
      }),
    },
  },
}

/** Not in Penpot. A user with no name: the picture is decorative, so it has no role or name. */
export const OpenPeepsNoName: Story = {
  tags: ['not-in-penpot'],
  args: { user: { ...OpenPeeps.args.user, name: null } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('img')).not.toBeInTheDocument()
  },
}

export const Large: Story = {
  args: {
    ...Gravatar.args,
    size: 96,
  },
}

/** Penpot Type = default (with level) and Certification-level. */
export const WithLevel: Story = {
  args: { ...Gravatar.args, size: 68, level: 99 },
}

export const Certified: Story = {
  args: { ...Gravatar.args, size: 68, level: 11, certified: true },
}
