import { expect } from 'storybook/test'

import { LicenseNotice } from './LicenseNotice'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'components/LicenseNotice',
  component: LicenseNotice,
  parameters: {
    docs: {
      description: {
        component:
          'The CC BY-SA 4.0 notice under fact-check replies, on /article/:id (查核回應) and /reply/:id. Worded as rumors-site `getTermsString`.',
      },
    },
  },
} satisfies Meta<typeof LicenseNotice>

export default meta
type Story = StoryObj<typeof meta>

/** Links to the community and to the license. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('link', {
        name: '「Cofacts 真的假的」訊息回報機器人與查證協作社群',
      }),
    ).toHaveAttribute(
      'href',
      'https://www.facebook.com/groups/cofacts/permalink/1959641497601003/',
    )
    await expect(
      canvas.getByRole('link', {
        name: 'CC授權 姓名標示-相同方式分享 4.0 (CC BY-SA 4.0)',
      }),
    ).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-sa/4.0/')
  },
}
