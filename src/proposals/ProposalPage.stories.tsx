import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fn } from 'storybook/test'
import { viewportOptions } from '../../.storybook/viewports'
import { ProposalDraftPanel } from './ProposalDraftPanel'
import { draft } from './fixtures'
import type { Meta, StoryObj } from '@storybook/tanstack-react'
import type { ChatMessage, ToolInvocation } from '@/lib/adk'
import { SiteNav } from '@/components/SiteNav'
import { ChatArea } from '@/components/ChatArea'
import { MaterialIcon } from '@/components/icons/MaterialIcon'

/** 假對話：貼上訊息網址 → AI 查核 → 產出草稿。 */
const DRAFT_ID = 'proposal-draft-3'
const messages = [
  {
    id: 'u1',
    author: 'user',
    role: 'user',
    parts: [{ text: 'https://cofacts.tw/article/nhi-example' }],
  },
  {
    id: 'a1',
    author: 'writer',
    role: 'model',
    parts: [
      {
        text: '這則訊息說「健保明年起停辦」。我查了衛福部、健保署的公開資料，也比對了訊息附的截圖來源，整理成下面這份查核草稿。',
      },
      {
        functionCall: {
          id: DRAFT_ID,
          name: 'draft_factcheck_response',
          args: {},
        },
      },
    ],
  },
  {
    id: 'a2',
    author: 'writer',
    role: 'model',
    parts: [
      {
        text: '草稿完成了。請點「查核回應草稿」，核對每一則佐證後預覽並送出。',
      },
    ],
  },
] as unknown as Array<ChatMessage>

const toolInvocations = {
  [DRAFT_ID]: {
    id: DRAFT_ID,
    name: 'draft_factcheck_response',
    args: {},
    resp: { success: true },
  },
} as unknown as Record<string, ToolInvocation>

const user = {
  name: 'Jack5566',
  avatarUrl: 'https://www.gravatar.com/avatar/?d=identicon',
  avatarType: 'Gravatar',
  avatarData: null,
} as const

/**
 * [提案] The chat page with the draft drawer open, to see the proposal in context. Fake data
 * only; the session sidebar is left out (it loads data). The drawer copies RightDrawer's frame:
 * desktop beside the chat, phone as a full-screen sheet.
 */
function ProposalPage({ drawerOpen = true }: { drawerOpen?: boolean }) {
  const [open, setOpen] = useState(drawerOpen)
  return (
    <QueryClientProvider client={new QueryClient()}>
      <div className="flex h-screen flex-col bg-surface-base">
        <SiteNav user={user} current="ai" onLogin={fn()} onLogout={fn()} />
        <main className="flex min-h-0 flex-1 overflow-hidden">
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <ChatArea
              messages={messages}
              isStreaming={false}
              onSendMessage={() => {}}
              sessionId="proposal-session"
              toolInvocations={toolInvocations}
              latestDraftId={DRAFT_ID}
              onOpenDraft={() => setOpen(true)}
            />
          </div>
          {open && (
            <aside className="fixed inset-0 z-20 flex min-w-0 flex-col overflow-hidden border-l border-border-subtle bg-surface-base shadow-btn-shadow md:static md:z-10 md:flex-1">
              <div className="flex shrink-0 items-center gap-spacing-8 border-b border-border-subtle bg-surface-base px-spacing-16 py-spacing-12">
                <h2 className="min-w-0 flex-1 truncate text-type-ui-s-bold text-text-primary">
                  查核回應草稿
                </h2>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="關閉"
                  className="text-text-tertiary transition-colors hover:text-text-secondary"
                >
                  <MaterialIcon name="close" size={24} />
                </button>
              </div>
              <ProposalDraftPanel draft={draft} />
            </aside>
          )}
        </main>
      </div>
    </QueryClientProvider>
  )
}

const meta = {
  title: '提案/頁面預覽：草稿與送出',
  component: ProposalPage,
  tags: ['not-in-penpot'],
  parameters: {
    layout: 'fullscreen',
    viewport: { options: viewportOptions },
    docs: {
      description: {
        component:
          '**提案，全部是假資料。** 把「1–3 草稿與送出」放回對話頁裡看：左邊是對話，右邊是草稿抽屜。左側對話列表需要讀資料，這裡先省略。',
      },
    },
  },
} satisfies Meta<typeof ProposalPage>

export default meta
type Story = StoryObj<typeof meta>

/** 桌機（1440）：對話與草稿抽屜並排。 */
export const Desktop: Story = {
  globals: { viewport: { value: 'penpotDesktop', isRotated: false } },
}

/** 抽屜關閉：點對話裡的「查核回應草稿」打開。 */
export const DrawerClosed: Story = {
  args: { drawerOpen: false },
  globals: { viewport: { value: 'penpotDesktop', isRotated: false } },
}

/** 手機（375）：草稿抽屜蓋滿整個畫面。 */
export const Mobile: Story = {
  globals: { viewport: { value: 'penpotMobile', isRotated: false } },
}
