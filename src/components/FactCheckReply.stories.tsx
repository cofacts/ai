import { useState } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import { viewportOptions } from '../../.storybook/viewports'
import { FactCheckReply } from './FactCheckReply'
import type { FactCheckReplyProps } from './FactCheckReply'
import type { Meta, StoryObj } from '@storybook/tanstack-react'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-11-06T12:00:00+08:00')

/** Penpot's sample copy. */
const longText =
  '假的。目前沒有研究可以證實，雨水會傳播武漢病毒的案例。病毒是很難透過長期無宿主的戶外環境下生存的，通常在戶外，空氣的傳送或是雲雨的傳送，並非單一平面的移動，還是有垂直上下的運動，以每公里高度降低5-6度來看，近期對岸遇上冷高壓，地面已經近乎個位數字或零度以下，幾公里上層的空氣溫度更低，病毒在這樣的環境下難以存活。\n\n此外，雨滴在形成與降落的過程中會經過稀釋，即使空氣中有少量病毒，落到地面的濃度也極低，不足以造成感染。防疫仍應以勤洗手、戴口罩、保持社交距離為主。'

/**
 * The parent owns the vote state in the app, so the story plays the parent: pressing a vote
 * shows it, pressing it again takes it back. `onVote` is still called for the Actions panel.
 */
function Interactive(args: FactCheckReplyProps) {
  const [ownVote, setOwnVote] = useState(args.feedback.ownVote)
  return (
    <FactCheckReply
      {...args}
      feedback={{ ...args.feedback, ownVote }}
      onVote={(vote) => {
        args.onVote?.(vote)
        setOwnVote(vote === 'NEUTRAL' ? null : vote)
      }}
    />
  )
}

const meta = {
  title: 'components/FactCheckReply',
  component: FactCheckReply,
  parameters: {
    layout: 'fullscreen',
    penpot: {
      component: 'Content/FactCheckReply',
      mobile: 'Content/ReplyCard-Mobile',
    },
    viewport: { options: viewportOptions },
  },
  decorators: [
    (Story) => (
      // A page column: 16px gutters on mobile (Penpot's 343 in 375), 1040 max on desktop.
      <div className="mx-auto max-w-[1072px] p-spacing-16">
        <Story />
      </div>
    ),
  ],
  render: (args) => <Interactive {...args} />,
  args: {
    variant: 'default',
    replyType: 'RUMOR',
    author: {
      name: 'Jack5566',
      avatarUrl: 'https://www.gravatar.com/avatar/?d=identicon&s=136',
      avatarType: 'Gravatar',
      avatarData: null,
      level: 11,
    },
    text: longText,
    // Fixed, so 「1 天前」 doesn't change with the day the story is opened.
    createdAt: new Date(NOW - DAY - 60_000).toISOString(),
    now: new Date(NOW).toISOString(),
    citationCount: 2,
    feedback: { positiveCount: 100, negativeCount: 100, ownVote: null },
    onVote: fn(),
    onShowReasons: fn(),
    onShare: fn(),
    onReport: fn(),
  },
} satisfies Meta<typeof FactCheckReply>

export default meta
type Story = StoryObj<typeof meta>

// ── Penpot Type = default ──

/**
 * Penpot Type = default. Click 閱讀全文 to open the whole text; the button becomes 收合全文. The
 * four results (Incorrect, Correct, …) are FactCheckReply-Title's variants, shown in its stories.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // The card is named by its title, which shows the replyType's result.
    await expect(
      canvas.getByRole('article', { name: /含有不實訊息/ }),
    ).toBeVisible()
    // 「N 天前」 counts from the now prop, not from the clock.
    await expect(canvas.getByText('1 天前')).toBeVisible()
    // 資料佐證 is for with-link only.
    await expect(canvas.queryByText('資料佐證')).toBeNull()

    // The button shows once the text is measured as cut off.
    const button = await canvas.findByRole('button', { name: '閱讀全文' })
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(button)
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(button).toHaveAccessibleName('收合全文')
    // Expanded, the whole text shows.
    const text = document.getElementById(button.getAttribute('aria-controls')!)!
    await expect(text.scrollHeight).toBeLessThanOrEqual(text.clientHeight + 1)
    // Collapsing measures again, so the button stays, with the focus on it.
    await userEvent.click(button)
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: '閱讀全文' })).toHaveAttribute(
        'aria-expanded',
        'false',
      ),
    )
    await expect(canvas.getByRole('button', { name: '閱讀全文' })).toHaveFocus()
  },
}

// ── Penpot Type = with-link ──

/** Penpot Type = with-link: 資料佐證, a LinkCard, and 分享 / 檢舉 on desktop. */
export const WithLink: Story = {
  args: {
    variant: 'with-link',
    reference:
      'https://www.kaineng.com.tw/knowledge-bedridden-care/\nhttps://today.line.me/TW/article/v9qjD0?utm_source=lineshare',
    hyperlinks: [
      {
        url: 'https://today.line.me/TW/article/v9qjD0?utm_source=lineshare',
        title: '憂心防疫前線人員口罩！88歲嬤「1行為」曝光　6百萬人全落淚',
        summary:
          '新冠肺炎疫情在全球延燒，其中歐洲的義大利、西班牙淪為疫情重災區，死亡人數皆已超過中國。而在西班牙的一位年邁長者，不捨國家內的前線防疫人員將面臨口罩不足的情況，決定親手縫製口罩送給醫護人員，她的舉動感動了六百萬名網友。',
      },
    ],
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('資料佐證')).toBeVisible()
    // A URL in the reference text is a link.
    await expect(
      canvas.getByRole('link', {
        name: 'https://www.kaineng.com.tw/knowledge-bedridden-care/',
      }),
    ).toHaveAttribute(
      'href',
      'https://www.kaineng.com.tw/knowledge-bedridden-care/',
    )
    // Each hyperlink gets a HyperlinkPreview.
    await expect(
      canvas.getByRole('link', { name: /憂心防疫前線人員口罩/ }),
    ).toHaveAttribute('href', args.hyperlinks![0]!.url)
    await userEvent.click(canvas.getByRole('button', { name: '檢舉這則回應' }))
    await expect(args.onReport).toHaveBeenCalled()
  },
}

/**
 * with-link as on /article/:id: votes go through ReplyFeedback, which asks for a reason before
 * sending, and 看理由 lists everyone's.
 */
export const WithReasonForm: Story = {
  args: {
    variant: 'with-link',
    onSubmitVote: fn(() => Promise.resolve()),
    onLoadReasons: fn(),
    reasons: {
      status: 'success',
      feedbacks: [
        {
          id: 'f1',
          vote: 'UPVOTE',
          comment: '有附上氣象局的資料，很清楚。',
          createdAt: '2026-11-05T10:00:00+08:00',
          user: {
            name: '小明',
            avatarUrl: null,
            avatarType: null,
            avatarData: null,
          },
        },
      ],
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole('button', { name: '有幫助 100' }))
    // The vote waits for its reason; onVote is not used.
    const textbox = await body.findByRole('textbox', {
      name: '還有什麼想補充的嗎？',
    })
    await expect(args.onSubmitVote).not.toHaveBeenCalled()
    await userEvent.type(textbox, '說明清楚')
    await userEvent.click(body.getByRole('button', { name: '送出' }))
    await expect(args.onSubmitVote).toHaveBeenCalledWith({
      vote: 'UPVOTE',
      comment: '說明清楚',
    })
    await expect(args.onVote).not.toHaveBeenCalled()

    await userEvent.click(canvas.getByRole('button', { name: '看理由' }))
    await expect(args.onLoadReasons).toHaveBeenCalled()
    // The popover fades in.
    await waitFor(() =>
      expect(body.getByText('有附上氣象局的資料，很清楚。')).toBeVisible(),
    )
  },
}

/** One's own reply: a trash button (刪除這則回應) in the flag button's place. */
export const WithLinkOwnReply: Story = {
  args: {
    variant: 'with-link',
    onReport: undefined,
    deleteAction: { label: '刪除這則回應', onClick: fn() },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.queryByRole('button', { name: '檢舉這則回應' }),
    ).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: '刪除這則回應' }))
    await expect(args.deleteAction?.onClick).toHaveBeenCalled()
  },
}

/** with-link without onShare and onReport, e.g. a logged-out visitor: no 分享, no 檢舉. */
export const WithLinkWithoutActions: Story = {
  args: { variant: 'with-link', onShare: undefined, onReport: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('button', { name: '分享' })).toBeNull()
    await expect(
      canvas.queryByRole('button', { name: '檢舉這則回應' }),
    ).toBeNull()
  },
}

/** OPINIONATED titles its references 不同意見出處, as rumors-site does. */
export const WithLinkOpinionated: Story = {
  args: {
    ...WithLink.args,
    replyType: 'OPINIONATED',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('不同意見出處')).toBeVisible()
    await expect(canvas.queryByText('資料佐證')).toBeNull()
  },
}

/** NOT_ARTICLE shows no references, even when it has some (rumors-site). */
export const WithLinkNotArticle: Story = {
  args: {
    ...WithLink.args,
    replyType: 'NOT_ARTICLE',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByText('資料佐證')).toBeNull()
    await expect(
      canvas.queryByRole('link', { name: /憂心防疫前線人員口罩/ }),
    ).toBeNull()
  },
}

// ── Not in Penpot ──

/** A reply many screens long, as some on cofacts.tw are. */
const veryLongText = Array.from(
  { length: 12 },
  () => longText.split('\n\n')[0],
).join('\n\n')

/**
 * Not in Penpot: a long reply in a list, as on /replies. Open it, read to the end and press
 * 收合全文: the page would stay scrolled past the shorter card, showing the next one, so the
 * card is scrolled back to the top of the viewport.
 */
export const LongTextInList: Story = {
  tags: ['not-in-penpot'],
  args: { text: veryLongText },
  render: (args) => (
    <div className="flex flex-col gap-spacing-16">
      <Interactive {...args} />
      {/* Enough cards after it that the page can stay scrolled where it was. */}
      {Array.from({ length: 8 }, (_, i) => (
        <Interactive key={i} {...args} text={longText} />
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const view = canvasElement.ownerDocument.defaultView!
    const [first] = await canvas.findAllByRole('button', { name: '閱讀全文' })
    if (!first) throw new Error('no 閱讀全文')
    await userEvent.click(first)
    await expect(first).toHaveAccessibleName('收合全文')

    // Read to the end of the reply, then collapse it.
    first.scrollIntoView({ block: 'end' })
    await userEvent.click(first)
    await expect(first).toHaveAccessibleName('閱讀全文')
    await expect(first).toHaveFocus()

    // The card's top is at the top of the viewport, and its button shows too.
    const [card] = canvas.getAllByRole('article')
    const cardTop = card!.getBoundingClientRect().top
    await expect(cardTop).toBeGreaterThanOrEqual(0)
    await expect(cardTop).toBeLessThan(1)
    await expect(first.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      view.innerHeight,
    )

    // Collapsing while the card's top is in view moves nothing.
    await userEvent.click(first)
    const scrolled = view.scrollY
    await userEvent.click(first)
    await expect(view.scrollY).toBe(scrolled)
  },
}

/** A text that fits needs no 閱讀全文. */
export const ShortText: Story = {
  args: { text: '假的。目前沒有研究可以證實雨水會傳播病毒。' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // Wait for the reply to render, then for the measurement that would add the button.
    await canvas.findByText(/目前沒有研究/)
    await new Promise((resolve) => requestAnimationFrame(resolve))
    await expect(
      canvas.queryByRole('button', { name: /閱讀全文|收合全文/ }),
    ).toBeNull()
  },
}

/** Not in Penpot: a createdAt that does not parse drops the date, not the card. */
export const UnparseableDate: Story = {
  tags: ['not-in-penpot'],
  args: { createdAt: 'not a date' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('被引用 2 次')).toBeVisible()
    await expect(canvas.queryByText(/回應於/)).toBeNull()
    await expect(canvasElement.querySelector('time')).toBeNull()
  },
}

/**
 * Not in Penpot: a reply older than 48 hours shows its date, with the full date and time in the
 * title.
 */
export const OlderReply: Story = {
  tags: ['not-in-penpot'],
  args: { createdAt: '2026-11-04T09:05:00+08:00' },
  play: async ({ canvasElement }) => {
    const time = within(canvasElement).getByText('11月4日')
    await expect(time.tagName).toBe('TIME')
    await expect(time).toHaveAttribute('title', '2026年11月4日 上午9:05')
  },
}

/**
 * Not in Penpot: rumors-api returns at most 10 of the messages that use a reply, so the count
 * may be short; 以上 says so (see `countCitations`).
 */
export const CitationCountCapped: Story = {
  tags: ['not-in-penpot'],
  args: { citationCount: 10, citationCountCapped: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/被引用 10 次以上/),
    ).toBeVisible()
  },
}

/**
 * With `replyHref`, 「回應於 …」 links to the reply's own page, as rumors-site's
 * ReplyInfo does. /article/:id passes it; /reply/:id, the page itself, does not.
 */
export const WithReplyHref: Story = {
  args: { ...WithLink.args, replyHref: '/reply/reply-1' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', { name: '回應於 1 天前' }),
    ).toHaveAttribute('href', '/reply/reply-1')
  },
}
