import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fn } from 'storybook/test'
import { viewportOptions } from '../../.storybook/viewports'
import { ProposalDraftPanel } from './ProposalDraftPanel'
import { ProposalProcess } from './ProposalProcess'
import { ProposalArticleContext, ProposalWelcome } from './ProposalEntry'
import { ProposalSessionList } from './ProposalSessionList'
import {
  ProposalVisibility,
  ProposalVisibilityNote,
} from './ProposalVisibility'
import { article, draft, sessions, stagesDone } from './fixtures'
import type { Visibility } from './ProposalVisibility'
import type { Meta, StoryObj } from '@storybook/tanstack-react'
import type { ChatMessage } from '@/lib/adk'
import { SiteNav } from '@/components/SiteNav'
import { UserMessage } from '@/components/UserMessage'
import { AgentMessage } from '@/components/AgentMessage'
import { ChatInput } from '@/components/ChatInput'
import { MaterialIcon } from '@/components/icons/MaterialIcon'

/** 假對話：貼上訊息網址 → AI 查核（過程收合）→ 產出草稿。 */
const DRAFT_ID = 'proposal-draft-3'
const userMessage = {
  id: 'u1',
  author: 'user',
  role: 'user',
  parts: [{ text: 'https://cofacts.tw/article/nhi-example' }],
} as unknown as ChatMessage
const closingMessage = {
  id: 'a2',
  author: 'writer',
  role: 'model',
  parts: [
    {
      text: '查核完成。這則訊息含有不實訊息：健保沒有要停辦。請點「查核回應草稿」，核對每一則佐證後預覽並送出。',
    },
  ],
} as unknown as ChatMessage

const user = {
  name: 'Jack5566',
  avatarUrl: 'https://www.gravatar.com/avatar/?d=identicon',
  avatarType: 'Gravatar',
  avatarData: null,
} as const

/**
 * [提案] The chat page with the draft drawer open, to see the proposal in context. Fake data
 * only; the session sidebar is the proposal's list (item 7). The drawer copies RightDrawer's frame:
 * desktop beside the chat, phone as a full-screen sheet.
 */
function ProposalPage({
  drawerOpen = true,
  startEmpty = false,
}: {
  drawerOpen?: boolean
  /** Start on the welcome screen; sending anything shows the checked chat. */
  startEmpty?: boolean
}) {
  const [open, setOpen] = useState(drawerOpen)
  const [empty, setEmpty] = useState(startEmpty)
  const [visibility, setVisibility] = useState<Visibility>('anonymous')
  const [visibilityOpen, setVisibilityOpen] = useState(false)
  const visibilitySetting = (
    <ProposalVisibility
      value={visibility}
      onChange={setVisibility}
      open={visibilityOpen}
      onOpenChange={setVisibilityOpen}
    />
  )
  return (
    <QueryClientProvider client={new QueryClient()}>
      <div className="flex h-screen flex-col bg-surface-base">
        <SiteNav user={user} current="ai" onLogin={fn()} onLogout={fn()} />
        <main className="flex min-h-0 flex-1 overflow-hidden">
          {/* Item 7: the check list, desktop only as in the app (phones open it from a button). */}
          <div className="hidden md:flex">
            <ProposalSessionList
              sessions={sessions}
              activeId="s1"
              footer={visibilitySetting}
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {empty ? (
              <ProposalWelcome
                article={article}
                onSend={() => setEmpty(false)}
                note={
                  <ProposalVisibilityNote
                    value={visibility}
                    onOpen={() => setVisibilityOpen(true)}
                  />
                }
              />
            ) : (
              <>
                {/* The chat, built from proposal pieces: the process block (item 4) replaces the
                agent's running text and English tool badges. */}
                <div className="flex-1 space-y-spacing-16 overflow-y-auto p-spacing-16 md:p-spacing-24">
                  <UserMessage message={userMessage} />
                  {/* Item 5: the message being checked comes first. */}
                  <ProposalArticleContext message={article} />
                  <ProposalProcess
                    stages={stagesDone}
                    onOpenTool={(id) => id === DRAFT_ID && setOpen(true)}
                  />
                  <AgentMessage
                    message={closingMessage}
                    showAvatar={false}
                    draftId={DRAFT_ID}
                    isLatestDraft
                    onOpenDraft={() => setOpen(true)}
                  />
                </div>
                <ChatInput
                  onSend={() => {}}
                  sessionId="proposal-session"
                  hideDisclaimer
                />
              </>
            )}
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
  title: '提案/頁面預覽',
  component: ProposalPage,
  tags: ['not-in-penpot'],
  parameters: {
    layout: 'fullscreen',
    viewport: { options: viewportOptions },
    docs: {
      description: {
        component:
          '**提案，全部是假資料。** 把提案放回對話頁裡看：左邊是對話（第 5 項原始訊息卡、第 4 項 AI 過程），右邊是草稿抽屜（第 1–3 項）。FromEntry 從入口開始（第 5 項）。左側是查核紀錄（第 7 項），底部是公開範圍設定（第 8 項）。',
      },
    },
  },
} satisfies Meta<typeof ProposalPage>

export default meta
type Story = StoryObj<typeof meta>

/** 從入口開始：貼上 Cofacts 訊息網址（例如 https://cofacts.tw/article/2zn1u8mdq7dp6）會立刻出現訊息卡，送出後看到查核後的對話。 */
export const FromEntry: Story = {
  args: { drawerOpen: false, startEmpty: true },
  globals: { viewport: { value: 'penpotDesktop', isRotated: false } },
}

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
