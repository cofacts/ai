import { expect, within } from 'storybook/test'

import { viewportOptions } from '../../../../.storybook/viewports'
import { SimilarReplies } from './SimilarReplies'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const meta = {
  title: 'reply/SimilarReplies',
  component: SimilarReplies,
  parameters: {
    layout: 'fullscreen',
    viewport: { options: viewportOptions },
    docs: {
      description: {
        component:
          '相似回應 on /reply/:id: the right column on desktop, under the page on mobile. Each item opens that reply’s page.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[360px] p-spacing-16">
        <Story />
      </div>
    ),
  ],
  args: {
    replies: [
      {
        id: 'reply-1',
        text: '假的。目前沒有研究可以證實，雨水會傳播武漢病毒的案例。病毒是很難透過長期無宿主的戶外環境下生存的，通常在戶外，空氣的傳送或是雲雨的傳送，並非單一平面的移動，還是有垂直上下的運動。',
        citationCount: 3,
        citationCountCapped: false,
      },
      {
        id: 'reply-2',
        text: '雨水不會傳播病毒，請不要散播恐慌。',
        citationCount: 1,
        citationCountCapped: false,
      },
      {
        id: 'reply-3',
        text: '此訊息為舊聞，2020 年已有多家媒體查證為錯誤訊息。',
        citationCount: 10,
        citationCountCapped: true,
      },
    ],
  },
} satisfies Meta<typeof SimilarReplies>

export default meta
type Story = StoryObj<typeof meta>

/** Each reply links to its page; how many messages use it describes the link. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('heading', { name: '相似回應' }),
    ).toBeVisible()
    const link = canvas.getByRole('link', { name: /雨水不會傳播病毒/ })
    await expect(link).toHaveAttribute('href', '/reply/reply-2')
    await expect(link).toHaveAccessibleDescription('被引用 1 次')
    await expect(
      canvas.getByRole('link', { name: /此訊息為舊聞/ }),
    ).toHaveAccessibleDescription('被引用 10 次以上')
  },
}

/** No similar reply: a line says so (rumors-site). */
export const Empty: Story = {
  args: { replies: [] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('沒有相似的回應'),
    ).toBeVisible()
  },
}
