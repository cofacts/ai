// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RightDrawer } from '../RightDrawer'
import type { DraftPanelContext } from '../FactCheckDraftPanel'
import type { ToolInvocation } from '@/lib/adk'

afterEach(cleanup)

const article = {
  id: 'a1',
  articleType: 'TEXT',
  text: 'the message',
  createdAt: '2026-12-01T00:00:00Z',
  attachmentUrl: null,
  communityDemandCount: 1,
  factCheckCount: 0,
  factCheckResponses: [],
  stats: [],
  relatedArticles: {
    totalCount: 1,
    edges: [
      {
        node: {
          id: 'b2',
          articleType: 'TEXT',
          text: 'a similar message',
          factCheckCount: 0,
        },
      },
    ],
  },
}

test('links the message and similar ones to their pages on this site', () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RightDrawer
        isOpen
        onClose={vi.fn()}
        invocation={
          {
            id: 'call-1',
            name: 'get_single_cofacts_article',
            args: { article_id: 'a1' },
            resp: { article_id: 'a1', article },
          } as unknown as ToolInvocation
        }
        // Only the draft panel reads it, and this isn't a draft.
        draftContext={{} as DraftPanelContext}
      />
    </QueryClientProvider>,
  )

  // The desktop drawer and the mobile sheet both render; CSS shows one.
  const hrefs = (name: RegExp) =>
    screen
      .getAllByRole('link', { name, hidden: true })
      .map((link) => link.getAttribute('href'))
  expect(new Set(hrefs(/在 Cofacts 查看/))).toEqual(new Set(['/article/a1']))
  expect(new Set(hrefs(/a similar message/))).toEqual(new Set(['/article/b2']))
})
